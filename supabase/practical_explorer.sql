-- =====================================================================
-- Practical results explorer (batch log + validated results) and the
-- 500-row limit for the theory page. ALREADY APPLIED to the Supabase
-- project (migration "practical_explorer"). Run after results_explorer.sql
-- and results_explorer_v2.sql on a fresh project.
--
-- Limits (change here if needed):
--   on-screen rows        : 500   (er_search, pr_results_search, pr_log_search = batches)
--   CSV export            : 50,000 rows per file, 5,000 per request
--
-- Filter keys sent by the app (jsonb):
--   shared      : batch[], task[], type[], class[], date_from, date_to
--   log only    : stage[]  (the batch's CURRENT stage)
--   results only: name[], iatc_id[], instructor_id[], assessment_id[], status[],
--                 score_min, score_max, receive_from, receive_to, sent_from, sent_to
--   separate    : true = results-only filters affect only the results table and
--                 the log-only filter affects only the log. Default (linked):
--                 each side also narrows the other through the batch number.
-- =====================================================================

-- ---- Indexes --------------------------------------------------------
create index if not exists idx_prac_results_date_batch on public.prac_results (task_date desc nulls last, batch desc, id);
create index if not exists idx_prac_results_iatc on public.prac_results (iatc_id);
create index if not exists idx_prac_results_task on public.prac_results (task);
create index if not exists idx_prac_log_batch_stage on public.prac_log (batch, stage);

-- ---- One row per batch: its latest attributes and current stage -------
create or replace function public.pr_norm_class(c text, t text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  -- Remedial batches mix classes; the log stores that as 0, .00, 0.00 or "mixed".
  select case when upper(coalesce(t, '')) = 'REMEDIAL' or c ~* '^(0*\.?0*|mixed)$' then 'MIXED' else c end
$$;

create or replace view public.pr_batches as
select
  l.batch,
  case when l.batch ~ '^[0-9]+$' then lpad(l.batch, 18, '0') else l.batch end as batch_key,
  l.task,
  upper(l.type) as type,
  l.task_date,
  public.pr_norm_class(l.class, l.type) as class,
  s.max_stage,
  s.last_time
from (
  select distinct on (batch) batch, task, type, task_date, class
  from public.prac_log
  order by batch, date_time desc, stage desc
) l
join (
  select batch, max(stage) as max_stage, max(date_time) as last_time
  from public.prac_log
  group by batch
) s on s.batch = l.batch;

-- ---- Small helpers ----------------------------------------------------
create or replace function public.pr_date_cond(p_filters jsonb, p_key text, p_expr text, p_op text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
begin
  if coalesce(p_filters ->> p_key, '') = '' then return ''; end if;
  begin
    perform (p_filters ->> p_key)::date;
  exception when others then
    return '';
  end;
  return format(' and %s %s ($1 ->> %L)::date', p_expr, p_op, p_key);
end;
$$;

create or replace function public.pr_num_cond(p_filters jsonb, p_key text, p_expr text, p_op text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
begin
  if (p_filters ->> p_key) ~ '^\d+(\.\d+)?$' then
    return format(' and %s %s ($1 ->> %L)::numeric', p_expr, p_op, p_key);
  end if;
  return '';
end;
$$;

create or replace function public.pr_has_any(p_filters jsonb, p_keys text[])
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare k text;
begin
  foreach k in array p_keys loop
    if jsonb_typeof(p_filters -> k) = 'array' then
      if jsonb_array_length(p_filters -> k) > 0 then return true; end if;
    elsif coalesce(p_filters ->> k, '') <> '' then
      return true;
    end if;
  end loop;
  return false;
end;
$$;

create or replace function public.pr_is_separate(p_filters jsonb)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$ select coalesce(p_filters ->> 'separate', '') in ('true', '1') $$;

-- Conditions that only make sense on result rows (aliases r = prac_results, s = student_list)
create or replace function public.pr_r_only_where(p_filters jsonb, p_skip text default null)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select
    public.er_build_where(p_filters,
      array['name','iatc_id','instructor_id','assessment_id','status'],
      array['s.name','r.iatc_id::text','r.instructor_id','r.assessment_id','r.status'], p_skip)
    || public.pr_num_cond(p_filters, 'score_min', 'r.score', '>=')
    || public.pr_num_cond(p_filters, 'score_max', 'r.score', '<=')
    || public.pr_date_cond(p_filters, 'receive_from', 'r.receive_date', '>=')
    || public.pr_date_cond(p_filters, 'receive_to', 'r.receive_date', '<=')
    || public.pr_date_cond(p_filters, 'sent_from', 'r.sent_date', '>=')
    || public.pr_date_cond(p_filters, 'sent_to', 'r.sent_date', '<=')
$$;

-- Conditions on batches (alias b = pr_batches)
create or replace function public.pr_b_where(p_filters jsonb, p_skip text default null)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  w text;
begin
  w := public.er_build_where(p_filters,
         array['batch','type','class','stage'],
         array['b.batch','b.type','b.class','b.max_stage::text'], p_skip)
    || public.pr_date_cond(p_filters, 'date_from', 'b.task_date', '>=')
    || public.pr_date_cond(p_filters, 'date_to', 'b.task_date', '<=');

  -- Task: the batch's own task, or (for mixed remedial batches) any task inside it
  if p_skip is distinct from 'task'
     and jsonb_typeof(p_filters -> 'task') = 'array'
     and jsonb_array_length(p_filters -> 'task') > 0 then
    w := w || ' and (b.task = any(array(select jsonb_array_elements_text($1 -> ''task'')))'
           || ' or exists (select 1 from public.prac_results rt where rt.batch = b.batch'
           || ' and rt.task = any(array(select jsonb_array_elements_text($1 -> ''task'')))))';
  end if;

  -- Linked mode: results-only filters narrow the log to batches that contain matching results
  if not public.pr_is_separate(p_filters)
     and public.pr_has_any(p_filters, array['name','iatc_id','instructor_id','assessment_id','status',
                                            'score_min','score_max','receive_from','receive_to','sent_from','sent_to']) then
    w := w || ' and exists (select 1 from public.prac_results r'
           || ' left join public.student_list s on s.iatc_id = r.iatc_id where r.batch = b.batch'
           || public.pr_r_only_where(p_filters, p_skip) || ')';
  end if;
  return w;
end;
$$;

-- FROM ... WHERE for result rows (r, plus b = pr_batches and s = student_list when needed)
create or replace function public.pr_r_from(p_filters jsonb, p_all boolean default false, p_skip text default null)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  sep boolean := public.pr_is_separate(p_filters);
  need_b boolean := p_all or public.pr_has_any(p_filters, array['class'])
                    or (not sep and public.pr_has_any(p_filters, array['stage']));
  need_s boolean := p_all or public.pr_has_any(p_filters, array['name']);
  w text;
begin
  w := public.er_build_where(p_filters, array['batch','type','task'],
         array['r.batch','upper(r.type)','r.task'], p_skip)
    || public.er_build_where(p_filters, array['class'], array['b.class'], p_skip)
    || public.pr_date_cond(p_filters, 'date_from', 'r.task_date', '>=')
    || public.pr_date_cond(p_filters, 'date_to', 'r.task_date', '<=')
    || public.pr_r_only_where(p_filters, p_skip);
  if not sep then
    w := w || public.er_build_where(p_filters, array['stage'], array['b.max_stage::text'], p_skip);
  end if;
  return ' from public.prac_results r'
    || case when need_b then ' left join public.pr_batches b on b.batch = r.batch' else '' end
    || case when need_s then ' left join public.student_list s on s.iatc_id = r.iatc_id' else '' end
    || ' where true' || w;
end;
$$;

-- ORDER BY lists built from fixed whitelists (never from raw input)
create or replace function public.pr_res_order(p_sort text, p_dir text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  keys  text[] := array['task_date','batch','type','task','instructor','iatc_id','student','student_class',
                        'class','stage','score','status','receive_date','assessment','sent_date'];
  exprs text[] := array['r.task_date','b.batch_key','r.type','r.task','r.instructor_id','r.iatc_id','s.name','s.class',
                        'b.class','b.max_stage','r.score','r.status','r.receive_date','r.assessment_id','r.sent_date'];
  i int := array_position(keys, p_sort);
  d text := case when lower(coalesce(p_dir, '')) = 'asc' then 'asc' else 'desc' end;
begin
  if i is null then
    return ' order by r.task_date desc nulls last, r.batch desc, r.id';
  end if;
  if p_sort = 'task_date' then
    return format(' order by r.task_date %s nulls last, r.batch %s, r.id', d, d);
  end if;
  return format(' order by %s %s nulls last, r.task_date desc nulls last, r.batch desc, r.id', exprs[i], d);
end;
$$;

create or replace function public.pr_log_order(p_sort text, p_dir text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  keys  text[] := array['batch','task','type','class','task_date','stage','date_time'];
  exprs text[] := array['b.batch_key','b.task','b.type','b.class','b.task_date','b.max_stage','b.last_time'];
  i int := array_position(keys, p_sort);
  d text := case when lower(coalesce(p_dir, '')) = 'asc' then 'asc' else 'desc' end;
begin
  if i is null then
    return 'b.task_date desc nulls last, b.batch_key desc';
  end if;
  return format('%s %s nulls last, b.task_date desc nulls last, b.batch_key desc', exprs[i], d);
end;
$$;

-- ---- Row queries ------------------------------------------------------
create or replace function public.pr_results_sql(
  p_filters jsonb, p_sort text, p_dir text, p_limit int, p_offset int)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select
    'select r.id, r.batch, r.type, r.task_date, r.instructor_id, r.iatc_id, s.name as student_name,'
    || ' s.class as student_class, b.class as class, b.max_stage as stage, r.score, r.status, r.task,'
    || ' r.receive_date, r.assessment_id, r.sent_date'
    || public.pr_r_from(p_filters, true)
    || public.pr_res_order(p_sort, p_dir)
    || ' limit ' || p_limit || ' offset ' || p_offset
$$;

-- Every stage entry of the matching batches, batches in sort order, stages ascending.
create or replace function public.pr_log_sql(
  p_filters jsonb, p_sort text, p_dir text, p_batch_limit int, p_limit int, p_offset int)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select
    'select l.id, l.batch, l.stage, l.date_time, l.task, upper(l.type) as type, l.task_date,'
    || ' public.pr_norm_class(l.class, l.type) as class'
    || ' from (select b.batch, row_number() over (order by ' || public.pr_log_order(p_sort, p_dir) || ') as rn'
    || ' from public.pr_batches b where true' || public.pr_b_where(p_filters) || ') bp'
    || ' join public.prac_log l on l.batch = bp.batch'
    || case when p_batch_limit is not null then ' where bp.rn <= ' || p_batch_limit else '' end
    || ' order by bp.rn, l.stage, l.date_time'
    || case when p_limit is not null then ' limit ' || p_limit || ' offset ' || coalesce(p_offset, 0) else '' end
$$;

-- ---- Public functions --------------------------------------------------
create or replace function public.pr_count(p_filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  nr bigint;
  nb bigint;
begin
  execute 'select count(*)' || public.pr_r_from(p_filters, false) into nr using p_filters;
  execute 'select count(*) from public.pr_batches b where true' || public.pr_b_where(p_filters) into nb using p_filters;
  return jsonb_build_object('results', nr, 'batches', nb);
end;
$$;

create or replace function public.pr_results_search(
  p_filters jsonb default '{}'::jsonb, p_limit int default 500,
  p_sort text default null, p_dir text default null)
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
    || public.pr_results_sql(p_filters, p_sort, p_dir, lim, 0) || ') t'
  into rows_json using p_filters;
  n := jsonb_array_length(rows_json);
  if n >= lim then
    execute 'select count(*)' || public.pr_r_from(p_filters, false) into n using p_filters;
  end if;
  return jsonb_build_object('total', n, 'limit', lim, 'rows', rows_json);
end;
$$;

-- Log: up to 500 BATCHES (all their stage entries are included, so no history is cut off)
create or replace function public.pr_log_search(
  p_filters jsonb default '{}'::jsonb, p_sort text default null, p_dir text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  lim constant int := 500;
  rows_json jsonb;
  nb bigint;
begin
  execute 'select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from ('
    || public.pr_log_sql(p_filters, p_sort, p_dir, lim, null, null) || ') t'
  into rows_json using p_filters;
  execute 'select count(*) from public.pr_batches b where true' || public.pr_b_where(p_filters) into nb using p_filters;
  return jsonb_build_object('total', nb, 'limit', lim, 'rows', rows_json);
end;
$$;

create or replace function public.pr_results_export(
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
    || public.pr_results_sql(p_filters, p_sort, p_dir, lim, off) || ') t'
  into rows_json using p_filters;
  return rows_json;
end;
$$;

create or replace function public.pr_log_export(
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
    || public.pr_log_sql(p_filters, p_sort, p_dir, null, lim, off) || ') t'
  into rows_json using p_filters;
  return rows_json;
end;
$$;

-- Dropdown options. Each dropdown is narrowed by every OTHER active filter.
create or replace function public.pr_facet_options(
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
  val text;
  hraw text := 'null::text';
  src text;
  cond text := '';
  ord text;
  pat text := null;
  sql text;
begin
  if coalesce(trim(p_search), '') <> '' then
    pat := '%' || replace(replace(replace(trim(p_search), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  if p_facet in ('batch', 'class', 'stage', 'type') then
    val := case p_facet when 'batch' then 'b.batch' when 'class' then 'b.class'
                        when 'stage' then 'b.max_stage::text' else 'b.type' end;
    hraw := case p_facet
      when 'batch' then 'coalesce(b.task, '''') || '' · '' || coalesce(b.class, '''')'
      when 'class' then 'case when b.class = ''MIXED'' then ''Remedial / mixed classes'' end'
      when 'stage' then 'case b.max_stage when 1 then ''Delivered to assessment'' when 2 then ''Checked, rejected'''
                        || ' when 3 then ''Returned to practical dept.'' when 4 then ''Amended, back at assessment'''
                        || ' when 5 then ''Approved, sent to operations'' when 6 then ''Delivered to filing'' end'
      else 'null::text' end;
    src := ' from public.pr_batches b where true' || public.pr_b_where(p_filters, p_facet);

  elsif p_facet in ('name', 'iatc_id', 'instructor_id', 'assessment_id', 'status') then
    val := case p_facet when 'name' then 's.name' when 'iatc_id' then 'r.iatc_id::text'
                        when 'instructor_id' then 'r.instructor_id' when 'assessment_id' then 'r.assessment_id'
                        else 'r.status' end;
    if p_facet = 'iatc_id' then hraw := 's.name'; end if;
    src := public.pr_r_from(p_filters, true, p_facet);

  elsif p_facet = 'task' then
    -- tasks that have results, plus tasks of batches that are still in the log only
    if pat is not null then
      cond := cond || ' and v ilike $2';
    end if;
    if p_values is not null then
      cond := cond || ' and v = any($3)';
    end if;
    sql := format(
      'select q.v, q.v, null::text, q.n::bigint, count(*) over () from ('
      || 'select v, sum(n) as n from ('
      ||   'select r.task as v, count(*) as n %1$s group by 1 '
      ||   'union all '
      ||   'select b.task, count(*) from public.pr_batches b where true %2$s group by 1'
      || ') u where v is not null %3$s group by v) q order by q.v limit %4$s',
      public.pr_r_from(p_filters, true, 'task'), public.pr_b_where(p_filters, 'task'), cond, lim);
    return query execute sql using p_filters, pat, p_values;
    return;

  else
    raise exception 'Unknown facet: %', p_facet;
  end if;

  if pat is not null then
    cond := cond || ' and (' || val || ' ilike $2 or coalesce(' || hraw || ', '''') ilike $2)';
  end if;
  if p_values is not null then
    cond := cond || ' and ' || val || ' = any($3)';
  end if;

  ord := case
    when p_facet = 'batch' then 'lpad(q.v, 18, ''0'') desc'
    else '(case when q.v ~ ''^[0-9]+$'' then lpad(q.v, 18, ''0'') else q.v end)' end;

  sql := format(
    'select q.v, q.v, q.h, q.n, count(*) over () '
    || 'from (select %1$s as v, max(%2$s) as h, count(*) as n %3$s and %1$s is not null %4$s group by 1) q '
    || 'order by %5$s limit %6$s',
    val, hraw, src, cond, ord, lim);

  return query execute sql using p_filters, pat, p_values;
end;
$$;

-- ---- Theory page: raise the on-screen limit from 200 to 500 --------------
create or replace function public.er_search(
  p_filters jsonb default '{}'::jsonb,
  p_limit int default 500,
  p_sort text default null,
  p_dir text default null)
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

-- ---- Permissions: only the app-facing functions are callable with the public key
revoke all on public.pr_batches from public, anon, authenticated;
revoke all on function public.pr_norm_class(text, text) from public, anon, authenticated;
revoke all on function public.pr_date_cond(jsonb, text, text, text) from public, anon, authenticated;
revoke all on function public.pr_num_cond(jsonb, text, text, text) from public, anon, authenticated;
revoke all on function public.pr_has_any(jsonb, text[]) from public, anon, authenticated;
revoke all on function public.pr_is_separate(jsonb) from public, anon, authenticated;
revoke all on function public.pr_r_only_where(jsonb, text) from public, anon, authenticated;
revoke all on function public.pr_b_where(jsonb, text) from public, anon, authenticated;
revoke all on function public.pr_r_from(jsonb, boolean, text) from public, anon, authenticated;
revoke all on function public.pr_res_order(text, text) from public, anon, authenticated;
revoke all on function public.pr_log_order(text, text) from public, anon, authenticated;
revoke all on function public.pr_results_sql(jsonb, text, text, int, int) from public, anon, authenticated;
revoke all on function public.pr_log_sql(jsonb, text, text, int, int, int) from public, anon, authenticated;
revoke all on function public.pr_count(jsonb) from public, anon, authenticated;
revoke all on function public.pr_results_search(jsonb, int, text, text) from public, anon, authenticated;
revoke all on function public.pr_log_search(jsonb, text, text) from public, anon, authenticated;
revoke all on function public.pr_results_export(jsonb, text, text, int, int) from public, anon, authenticated;
revoke all on function public.pr_log_export(jsonb, text, text, int, int) from public, anon, authenticated;
revoke all on function public.pr_facet_options(text, text, jsonb, text[], int) from public, anon, authenticated;
revoke all on function public.er_search(jsonb, int, text, text) from public, anon, authenticated;

grant execute on function public.pr_count(jsonb) to anon, authenticated;
grant execute on function public.pr_results_search(jsonb, int, text, text) to anon, authenticated;
grant execute on function public.pr_log_search(jsonb, text, text) to anon, authenticated;
grant execute on function public.pr_results_export(jsonb, text, text, int, int) to anon, authenticated;
grant execute on function public.pr_log_export(jsonb, text, text, int, int) to anon, authenticated;
grant execute on function public.pr_facet_options(text, text, jsonb, text[], int) to anon, authenticated;
grant execute on function public.er_search(jsonb, int, text, text) to anon, authenticated;
