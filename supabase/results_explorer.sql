-- =====================================================================
-- Results explorer: database functions used by the app.
-- ALREADY APPLIED to the Supabase project (migration "results_explorer_functions").
-- Kept here for reference, and to rebuild the database if ever needed.
--
-- The app reads only through three functions:
--   er_facet_options  dropdown choices (narrowed by the other filters)
--   er_count          how many results match
--   er_search         the results themselves, HARD CAPPED at 200 rows
-- They return chosen columns only (never student_list.password).
-- =====================================================================

create index if not exists idx_er_date_session_id
  on public.exam_results (date desc nulls last, session desc nulls last, id);

create or replace function public.er_build_where(
  p_filters jsonb, p_keys text[], p_exprs text[], p_skip text default null)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  i int;
  w text := '';
begin
  for i in 1 .. coalesce(array_length(p_keys, 1), 0) loop
    if p_keys[i] is distinct from p_skip
       and jsonb_typeof(p_filters -> p_keys[i]) = 'array'
       and jsonb_array_length(p_filters -> p_keys[i]) > 0 then
      w := w || format(
        ' and %s = any(array(select jsonb_array_elements_text($1 -> %L)))',
        p_exprs[i], p_keys[i]);
    end if;
  end loop;
  return w;
end;
$$;

create or replace function public.er_build_result_where(p_filters jsonb)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  w text := public.er_build_where(
    p_filters, array['result','type'], array['r.result','r.type']);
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

create or replace function public.er_from_where(p_filters jsonb)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select
    ' from public.exam_results r'
    || ' left join public.student_list s on s.nat_id = r.nat_id'
    || ' left join public.exam_list e on e.exam = r.exam'
    || ' where true'
    || public.er_build_where(p_filters,
         array['name','iatc_id','nat_id','class','student_curriculum','specialization','program','status'],
         array['s.name','s.iatc_id::text','s.nat_id::text','s.class','s.curriculum','s.specialization','s.program','s.status'])
    || public.er_build_where(p_filters,
         array['exam','module','exam_curriculum','qualification'],
         array['r.exam','e.module','e.curriculum','e.qualification'])
    || public.er_build_result_where(p_filters)
$$;

create or replace function public.er_count(p_filters jsonb default '{}'::jsonb)
returns bigint
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  n bigint;
begin
  execute 'select count(*)' || public.er_from_where(p_filters) into n using p_filters;
  return n;
end;
$$;

create or replace function public.er_search(
  p_filters jsonb default '{}'::jsonb, p_limit int default 200)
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
    || 'select r.id, r.date, r.session, r.nat_id, s.name as student_name, s.iatc_id,'
    || ' s.class as class, r.exam, e.exam_long, e.module, e.curriculum as exam_curriculum,'
    || ' r.type, r.attempt_index, r.score, r.capped_score, r.result, r.comments'
    || public.er_from_where(p_filters)
    || ' order by r.date desc nulls last, r.session desc nulls last, r.id'
    || ' limit ' || lim
    || ') t'
  into rows_json using p_filters;

  n := jsonb_array_length(rows_json);
  if n >= lim then
    n := public.er_count(p_filters);
  end if;

  return jsonb_build_object('total', n, 'limit', lim, 'rows', rows_json);
end;
$$;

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

  elsif p_facet in ('result', 'type') then
    src := 'from public.exam_results r';
    val := 'r.' || p_facet;
    hagg := 'null::text';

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
    || 'order by q.v limit %6$s',
    val, hagg, src, w, cond, lim);

  return query execute sql using p_filters, pat, p_values;
end;
$$;

revoke all on function public.er_build_where(jsonb, text[], text[], text) from public, anon, authenticated;
revoke all on function public.er_build_result_where(jsonb) from public, anon, authenticated;
revoke all on function public.er_from_where(jsonb) from public, anon, authenticated;
revoke all on function public.er_count(jsonb) from public, anon, authenticated;
revoke all on function public.er_search(jsonb, int) from public, anon, authenticated;
revoke all on function public.er_facet_options(text, text, jsonb, text[], int) from public, anon, authenticated;

grant execute on function public.er_count(jsonb) to anon, authenticated;
grant execute on function public.er_search(jsonb, int) to anon, authenticated;
grant execute on function public.er_facet_options(text, text, jsonb, text[], int) to anon, authenticated;
