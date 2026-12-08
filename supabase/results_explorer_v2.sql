-- =====================================================================
-- Results explorer v2: sorting, Attempt number / Score index filters,
-- and paged CSV export. ALREADY APPLIED to the Supabase project
-- (migration "results_explorer_v2"). Supersedes the versions of
-- er_build_result_where, er_search and er_facet_options in
-- results_explorer.sql. Run results_explorer.sql first on a fresh project.
--
-- Limits (change here if needed):
--   on-screen results : 200 rows   (er_search)
--   CSV export        : 50,000 rows total, 5,000 per request (er_export)
-- =====================================================================

-- Result-level filters now include attempt_index and score_index
create or replace function public.er_build_result_where(p_filters jsonb)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  w text := public.er_build_where(
    p_filters,
    array['result','type','attempt_index','score_index'],
    array['r.result','r.type','r.attempt_index::text','r.score_index::text']);
begin
  begin
    perform (p_filters ->> 'date_from')::date;
    if (p_filters ->> 'date_from') <> '' then
      w := w || ' and r.date >= ($1 ->> ''date_from'')::date';
    end if;
  exception when others then null;
  end;
  begin
    perform (p_filters ->> 'date_to')::date;
    if (p_filters ->> 'date_to') <> '' then
      w := w || ' and r.date <= ($1 ->> ''date_to'')::date';
    end if;
  exception when others then null;
  end;
  if (p_filters ->> 'score_min') ~ '^\d+(\.\d+)?$' then
    w := w || ' and r.score >= ($1 ->> ''score_min'')::numeric';
  end if;
  if (p_filters ->> 'score_max') ~ '^\d+(\.\d+)?$' then
    w := w || ' and r.score <= ($1 ->> ''score_max'')::numeric';
  end if;
  return w;
end;
$$;

-- ORDER BY built from a fixed list of sortable columns (never from raw input)
create or replace function public.er_order_by(p_sort text, p_dir text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  keys  text[] := array['date','session','student','iatc_id','nat_id','class','exam','exam_title',
                        'module','type','attempt','score_index','score','capped','result','comments'];
  exprs text[] := array['r.date','r.session','s.name','s.iatc_id','r.nat_id','s.class','r.exam','e.exam_long',
                        'e.module','r.type','r.attempt_index','r.score_index','r.score','r.capped_score','r.result','r.comments'];
  i int := array_position(keys, p_sort);
  d text := case when lower(coalesce(p_dir, '')) = 'asc' then 'asc' else 'desc' end;
begin
  if i is null then
    return ' order by r.date desc nulls last, r.session desc nulls last, r.id';
  end if;
  if p_sort = 'date' then
    return format(' order by r.date %1$s nulls last, r.session %1$s nulls last, r.id', d);
  end if;
  return format(
    ' order by %s %s nulls last, r.date desc nulls last, r.session desc nulls last, r.id',
    exprs[i], d);
end;
$$;

-- The SELECT shared by the on-screen results and the export
create or replace function public.er_rows_sql(
  p_filters jsonb, p_sort text, p_dir text, p_limit int, p_offset int)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select
    'select r.id, r.date, r.session, r.nat_id, s.name as student_name, s.iatc_id,'
    || ' s.class as class, r.exam, e.exam_long, e.module, e.curriculum as exam_curriculum,'
    || ' r.type, r.attempt_index, r.score_index, r.score, r.capped_score, r.result, r.comments'
    || public.er_from_where(p_filters)
    || public.er_order_by(p_sort, p_dir)
    || ' limit ' || p_limit || ' offset ' || p_offset
$$;

-- On-screen results: HARD CAP 200 rows, sorted across ALL matches
drop function if exists public.er_search(jsonb, int);
create or replace function public.er_search(
  p_filters jsonb default '{}'::jsonb,
  p_limit int default 200,
  p_sort text default null,
  p_dir text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  lim int := least(greatest(coalesce(p_limit, 200), 1), 200);
  rows_json jsonb;
  n bigint;
begin
  execute
    'select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from ('
    || public.er_rows_sql(p_filters, p_sort, p_dir, lim, 0)
    || ') t'
  into rows_json using p_filters;

  n := jsonb_array_length(rows_json);
  if n >= lim then
    n := public.er_count(p_filters);
  end if;

  return jsonb_build_object('total', n, 'limit', lim, 'rows', rows_json);
end;
$$;

-- CSV export: one page of rows per call (the app loops until done).
-- Never more than 5,000 rows per call and 50,000 rows in total.
create or replace function public.er_export(
  p_filters jsonb default '{}'::jsonb,
  p_sort text default null,
  p_dir text default null,
  p_offset int default 0,
  p_limit int default 5000)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  max_rows constant int := 50000;
  off int := greatest(coalesce(p_offset, 0), 0);
  lim int := least(greatest(coalesce(p_limit, 5000), 1), 5000);
  rows_json jsonb;
begin
  if off >= max_rows then
    return '[]'::jsonb;
  end if;
  lim := least(lim, max_rows - off);
  execute
    'select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from ('
    || public.er_rows_sql(p_filters, p_sort, p_dir, lim, off)
    || ') t'
  into rows_json using p_filters;
  return rows_json;
end;
$$;

-- Dropdown options (adds attempt_index and score_index, numeric-aware ordering)
create or replace function public.er_facet_options(
  p_facet text,
  p_search text default '',
  p_filters jsonb default '{}'::jsonb,
  p_values text[] default null,
  p_limit int default 50)
returns table (value text, label text, hint text, n bigint, total bigint)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  lim int := least(greatest(coalesce(p_limit, 50), 1), 200);
  student_keys  text[] := array['name','iatc_id','nat_id','class','student_curriculum','specialization','program','status'];
  student_exprs text[] := array['s.name','s.iatc_id::text','s.nat_id::text','s.class','s.curriculum','s.specialization','s.program','s.status'];
  exam_keys     text[] := array['exam','module','exam_curriculum','qualification'];
  exam_exprs    text[] := array['eb.exam','eb.module','eb.curriculum','eb.qualification'];
  src text;
  val text;
  hraw text := 'null::text';
  hagg text;
  w text := '';
  cond text := '';
  pat text := null;
  sql text;
begin
  if coalesce(trim(p_search), '') <> '' then
    pat := '%' || replace(replace(replace(trim(p_search), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  if p_facet = any(student_keys) then
    src := 'from public.student_list s';
    val := student_exprs[array_position(student_keys, p_facet)];
    if p_facet in ('iatc_id', 'nat_id') then hraw := 's.name'; end if;
    hagg := 'max(' || hraw || ')';
    w := public.er_build_where(p_filters, student_keys, student_exprs, p_facet);

  elsif p_facet = any(exam_keys) then
    -- exam_list plus any exam codes found in results but missing from exam_list
    src := 'from ('
      || 'select l.exam, l.exam_long, l.module, l.module_long, l.curriculum, l.qualification from public.exam_list l '
      || 'union all '
      || 'select o.exam, null::text, null::text, null::text, null::text, null::text from ('
      ||   'with recursive t(exam) as ('
      ||     '(select r.exam from public.exam_results r where r.exam is not null order by r.exam limit 1) '
      ||     'union all '
      ||     'select (select r.exam from public.exam_results r where r.exam > t.exam order by r.exam limit 1) '
      ||     'from t where t.exam is not null) '
      ||   'select exam from t where exam is not null) o '
      || 'where not exists (select 1 from public.exam_list l2 where l2.exam = o.exam)'
      || ') eb';
    val := exam_exprs[array_position(exam_keys, p_facet)];
    if p_facet = 'exam' then hraw := 'eb.exam_long'; end if;
    if p_facet = 'module' then hraw := 'eb.module_long'; end if;
    hagg := case when p_facet = 'exam'
                 then 'coalesce(max(eb.exam_long), ''Not in exam list'')'
                 else 'max(' || hraw || ')' end;
    w := public.er_build_where(p_filters, exam_keys, exam_exprs, p_facet);

  elsif p_facet in ('result', 'type', 'attempt_index', 'score_index') then
    src := 'from public.exam_results r';
    if p_facet in ('attempt_index', 'score_index') then
      val := 'r.' || p_facet || '::text';
      hraw := case p_facet
                when 'score_index'   then 'case r.score_index when 1 then ''Best score'' end'
                else 'case r.attempt_index when 1 then ''First attempt'' end' end;
    else
      val := 'r.' || p_facet;
    end if;
    hagg := 'max(' || hraw || ')';

  else
    raise exception 'Unknown facet: %', p_facet;
  end if;

  if pat is not null then
    cond := cond || ' and (' || val || ' ilike $2 or coalesce(' || hraw || ', '''') ilike $2)';
  end if;
  if p_values is not null then
    cond := cond || ' and ' || val || ' = any($3)';
  end if;

  sql := format(
    'select q.v, q.v, q.h, q.n, count(*) over () '
    || 'from (select %1$s as v, %2$s as h, count(*) as n %3$s '
    ||       'where %1$s is not null %4$s %5$s group by 1) q '
    || 'order by (case when q.v ~ ''^[0-9]+$'' then lpad(q.v, 18, ''0'') else q.v end) limit %6$s',
    val, hagg, src, w, cond, lim);

  return query execute sql using p_filters, pat, p_values;
end;
$$;

-- Permissions: only the app-facing functions are callable with the public key
revoke all on function public.er_build_result_where(jsonb) from public, anon, authenticated;
revoke all on function public.er_order_by(text, text) from public, anon, authenticated;
revoke all on function public.er_rows_sql(jsonb, text, text, int, int) from public, anon, authenticated;
revoke all on function public.er_search(jsonb, int, text, text) from public, anon, authenticated;
revoke all on function public.er_export(jsonb, text, text, int, int) from public, anon, authenticated;
revoke all on function public.er_facet_options(text, text, jsonb, text[], int) from public, anon, authenticated;

grant execute on function public.er_search(jsonb, int, text, text) to anon, authenticated;
grant execute on function public.er_export(jsonb, text, text, int, int) to anon, authenticated;
grant execute on function public.er_facet_options(text, text, jsonb, text[], int) to anon, authenticated;
