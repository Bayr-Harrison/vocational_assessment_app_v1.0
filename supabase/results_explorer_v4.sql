-- =====================================================================
-- Results explorer, v4 (already applied)
--  * Student and exam filters now find the matching students / exams first
--    and then use the nat_id / exam indexes on exam_results. A single student
--    went from ~700 ms (more when cold, which hit the 3 s limit) to ~20 ms.
--  * The public key's query time limit was raised from 3 s to 20 s.
-- Replaces er_from_where from results_explorer_v2.sql.
-- =====================================================================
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
    || case when public.er_build_where(p_filters,
         array['name','iatc_id','nat_id','class','student_curriculum','specialization','program','status'],
         array['s2.name','s2.iatc_id::text','s2.nat_id::text','s2.class','s2.curriculum','s2.specialization','s2.program','s2.status']) <> ''
       then ' and r.nat_id in (select s2.nat_id from public.student_list s2 where true'
         || public.er_build_where(p_filters,
              array['name','iatc_id','nat_id','class','student_curriculum','specialization','program','status'],
              array['s2.name','s2.iatc_id::text','s2.nat_id::text','s2.class','s2.curriculum','s2.specialization','s2.program','s2.status'])
         || ')'
       else '' end
    || public.er_build_where(p_filters, array['exam'], array['r.exam'])
    || case when public.er_build_where(p_filters,
         array['module','exam_curriculum','qualification'],
         array['e2.module','e2.curriculum','e2.qualification']) <> ''
       then ' and r.exam in (select e2.exam from public.exam_list e2 where true'
         || public.er_build_where(p_filters,
              array['module','exam_curriculum','qualification'],
              array['e2.module','e2.curriculum','e2.qualification'])
         || ')'
       else '' end
    || public.er_build_result_where(p_filters)
$$;

revoke all on function public.er_from_where(jsonb) from public, anon, authenticated;

alter role anon set statement_timeout = '20s';
notify pgrst, 'reload config';
