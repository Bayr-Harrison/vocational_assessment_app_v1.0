-- =====================================================================
-- Results explorer, v3: dropdown options never scan exam_results.
--   student filters -> student_list      exam filters -> exam_list
--   result / type / attempt / score index -> fixed lists in the app
-- Replaces er_facet_options from results_explorer_v2.sql.
-- =====================================================================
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
    -- Exam options come ONLY from exam_list (never from exam_results, which is huge)
    src := 'from public.exam_list eb';
    val := exam_exprs[array_position(exam_keys, p_facet)];
    if p_facet = 'exam' then hraw := 'eb.exam_long'; end if;
    if p_facet = 'module' then hraw := 'eb.module_long'; end if;
    hagg := 'max(' || hraw || ')';
    w := public.er_build_where(p_filters, exam_keys, exam_exprs, p_facet);

  else
    raise exception 'Unknown facet: % (result, type, attempt and score index are fixed lists in the app)', p_facet;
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

revoke all on function public.er_facet_options(text, text, jsonb, text[], int) from public, anon, authenticated;
grant execute on function public.er_facet_options(text, text, jsonb, text[], int) to anon, authenticated;
