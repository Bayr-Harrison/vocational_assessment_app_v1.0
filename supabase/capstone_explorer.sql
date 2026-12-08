-- =====================================================================
-- Capstone results explorer (cp_* functions) for the /capstone page.
-- Source table: capstone_results, student details from student_list.
-- Dropdown options for student filters come ONLY from student_list;
-- batch / capstone / assessed-by options come from capstone_results
-- (small table, indexed below).
-- Limits: 500 rows on screen, CSV export 50,000 rows (5,000 per request).
-- =====================================================================

create index if not exists idx_cp_iatc      on public.capstone_results (iatc_id);
create index if not exists idx_cp_batch     on public.capstone_results (batch);
create index if not exists idx_cp_capstone  on public.capstone_results (capstone);
create index if not exists idx_cp_date      on public.capstone_results (date desc nulls last, batch desc, id);

-- Student filters become "find the students first, then use the iatc_id index"
create or replace function public.cp_student_clause(p_filters jsonb)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  w text := public.er_build_where(p_filters,
    array['name','iatc_id','class','student_curriculum','specialization','program','status'],
    array['s2.name','s2.iatc_id::text','s2.class','s2.curriculum','s2.specialization','s2.program','s2.status']);
begin
  if w = '' then return ''; end if;
  return ' and c.iatc_id in (select s2.iatc_id from public.student_list s2 where true' || w || ')';
end;
$$;

-- Dates and scores (ignored silently when they are not valid)
create or replace function public.cp_scalar_where(p_filters jsonb)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  w text := '';
  keys  text[] := array['date_from','date_to','receive_from','receive_to','sent_from','sent_to'];
  exprs text[] := array['c.date >=','c.date <=','c.receive_date >=','c.receive_date <=','c.sent_date >=','c.sent_date <='];
  i int;
begin
  for i in 1 .. array_length(keys, 1) loop
    if (p_filters ->> keys[i]) ~ '^\d{4}-\d{2}-\d{2}$' then
      begin
        perform (p_filters ->> keys[i])::date;
        w := w || format(' and %s ($1 ->> %L)::date', exprs[i], keys[i]);
      exception when others then null;
      end;
    end if;
  end loop;
  if (p_filters ->> 'score_min') ~ '^\d+(\.\d+)?$' then
    w := w || ' and c.score >= ($1 ->> ''score_min'')::numeric';
  end if;
  if (p_filters ->> 'score_max') ~ '^\d+(\.\d+)?$' then
    w := w || ' and c.score <= ($1 ->> ''score_max'')::numeric';
  end if;
  return w;
end;
$$;

create or replace function public.cp_from_where(p_filters jsonb)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select
    ' from public.capstone_results c'
    || ' left join public.student_list s on s.iatc_id = c.iatc_id'
    || ' where true'
    || public.cp_student_clause(p_filters)
    || public.er_build_where(p_filters, array['batch','capstone','assessment_id'],
                             array['c.batch','c.capstone','c.assessment_id'])
    || public.cp_scalar_where(p_filters)
$$;

create or replace function public.cp_order_by(p_sort text, p_dir text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  keys  text[] := array['date','batch','capstone','student','iatc_id','class','score','receive_date','assessment','sent_date'];
  exprs text[] := array['c.date',
                        'case when c.batch ~ ''^[0-9]+$'' then lpad(c.batch, 18, ''0'') else c.batch end',
                        'c.capstone','s.name','c.iatc_id','s.class','c.score','c.receive_date','c.assessment_id','c.sent_date'];
  i int := array_position(keys, p_sort);
  d text := case when lower(coalesce(p_dir, '')) = 'asc' then 'asc' else 'desc' end;
begin
  if i is null then
    return ' order by c.date desc nulls last, c.batch desc, c.id';
  end if;
  return format(' order by %s %s nulls last, c.date desc nulls last, c.batch desc, c.id', exprs[i], d);
end;
$$;

create or replace function public.cp_rows_sql(
  p_filters jsonb, p_sort text, p_dir text, p_limit int, p_offset int)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select
    'select c.id, c.batch, c.capstone, c.iatc_id, s.name as student_name, s.class as student_class,'
    || ' c.score, c.date, c.assessment_id, c.receive_date, c.sent_date'
    || public.cp_from_where(p_filters)
    || public.cp_order_by(p_sort, p_dir)
    || ' limit ' || p_limit || ' offset ' || p_offset
$$;

create or replace function public.cp_count(p_filters jsonb default '{}'::jsonb)
returns bigint
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare n bigint;
begin
  execute 'select count(*)' || public.cp_from_where(p_filters) into n using p_filters;
  return n;
end;
$$;

create or replace function public.cp_search(
  p_filters jsonb default '{}'::jsonb, p_limit int default 500, p_sort text default null, p_dir text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  lim int := least(greatest(coalesce(p_limit, 500), 1), 500);
  rows_json jsonb;
  n bigint;
begin
  execute 'select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from ('
    || public.cp_rows_sql(p_filters, p_sort, p_dir, lim, 0) || ') t'
  into rows_json using p_filters;
  n := jsonb_array_length(rows_json);
  if n >= lim then n := public.cp_count(p_filters); end if;
  return jsonb_build_object('total', n, 'limit', lim, 'rows', rows_json);
end;
$$;

create or replace function public.cp_export(
  p_filters jsonb default '{}'::jsonb, p_sort text default null, p_dir text default null,
  p_offset int default 0, p_limit int default 5000)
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
  if off >= max_rows then return '[]'::jsonb; end if;
  lim := least(lim, max_rows - off);
  execute 'select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from ('
    || public.cp_rows_sql(p_filters, p_sort, p_dir, lim, off) || ') t'
  into rows_json using p_filters;
  return rows_json;
end;
$$;

create or replace function public.cp_facet_options(
  p_facet text, p_search text default '', p_filters jsonb default '{}'::jsonb,
  p_values text[] default null, p_limit int default 50)
returns table (value text, label text, hint text, n bigint, total bigint)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  lim int := least(greatest(coalesce(p_limit, 50), 1), 200);
  student_keys  text[] := array['name','iatc_id','class','student_curriculum','specialization','program','status'];
  student_exprs text[] := array['s.name','s.iatc_id::text','s.class','s.curriculum','s.specialization','s.program','s.status'];
  cap_keys      text[] := array['batch','capstone','assessment_id'];
  cap_exprs     text[] := array['c.batch','c.capstone','c.assessment_id'];
  src text; val text; hraw text := 'null::text'; w text := ''; cond text := ''; pat text := null; sql text;
begin
  if coalesce(trim(p_search), '') <> '' then
    pat := '%' || replace(replace(replace(trim(p_search), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  if p_facet = any(student_keys) then
    -- student_list only
    src := 'from public.student_list s';
    val := student_exprs[array_position(student_keys, p_facet)];
    if p_facet = 'iatc_id' then hraw := 's.name'; end if;
    w := public.er_build_where(p_filters, student_keys, student_exprs, p_facet);
  elsif p_facet = any(cap_keys) then
    src := 'from public.capstone_results c';
    val := cap_exprs[array_position(cap_keys, p_facet)];
    w := public.cp_student_clause(p_filters)
      || public.er_build_where(p_filters, cap_keys, cap_exprs, p_facet);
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
    || 'from (select %1$s as v, max(%2$s) as h, count(*) as n %3$s '
    ||       'where %1$s is not null %4$s %5$s group by 1) q '
    || 'order by (case when q.v ~ ''^[0-9]+$'' then lpad(q.v, 18, ''0'') else q.v end) limit %6$s',
    val, hraw, src, w, cond, lim);

  return query execute sql using p_filters, pat, p_values;
end;
$$;

-- Only the app-facing functions are callable with the public key
revoke all on function public.cp_student_clause(jsonb) from public, anon, authenticated;
revoke all on function public.cp_scalar_where(jsonb) from public, anon, authenticated;
revoke all on function public.cp_from_where(jsonb) from public, anon, authenticated;
revoke all on function public.cp_order_by(text, text) from public, anon, authenticated;
revoke all on function public.cp_rows_sql(jsonb, text, text, int, int) from public, anon, authenticated;
revoke all on function public.cp_count(jsonb) from public, anon, authenticated;
revoke all on function public.cp_search(jsonb, int, text, text) from public, anon, authenticated;
revoke all on function public.cp_export(jsonb, text, text, int, int) from public, anon, authenticated;
revoke all on function public.cp_facet_options(text, text, jsonb, text[], int) from public, anon, authenticated;
grant execute on function public.cp_count(jsonb) to anon, authenticated;
grant execute on function public.cp_search(jsonb, int, text, text) to anon, authenticated;
grant execute on function public.cp_export(jsonb, text, text, int, int) to anon, authenticated;
grant execute on function public.cp_facet_options(text, text, jsonb, text[], int) to anon, authenticated;
