# Assessment Portal (prototype)

Internal web app for the Assessment department. A left-hand sidebar switches between pages:

| Page | Route | What it shows |
|---|---|---|
| Theory results | `/theory` | `exam_results`, with student and exam details from `student_list` / `exam_list` |
| Practical results | `/practical` | Batch log (`prac_log`) on top, validated results (`prac_results`) below |
| Capstone results | `/capstone` | `capstone_results` with student details from `student_list` |

Common behaviour:

- Searchable multi-select dropdowns; choosing a value narrows the others
- Live count of matches; rows load only when **Show results** is clicked
- **Clear filters** resets everything
- Every table shows at most **500 rows**, but **Export CSV downloads all matching rows** (up to 50,000). The page says this explicitly.
- Click a column header to sort ascending, again for descending. Sorting is done by the database across all matches.
- No login in this version

## Practical results page

- Shared filters (batch, task, type, class, task date) apply to both sections.
- **Section filters** (hidden behind a button): current stage for the log; student, IATC ID, assessed by, instructor, status, score and received/sent dates for the results.
  - By default the sections are linked: a results filter such as a student also narrows the log to that student's batches, and a stage filter narrows the results.
  - Tick *Filter each section separately* to decouple them.
- The log lists every stage entry of a batch, smallest stage first. Stage 5 means approved and sent to operations, so batches below 5 have no results yet.
- Remedial batches with class `0` or `MIXED` are shown as **MIXED**.
- Each section sorts and exports independently.

## Capstone results page

- One table. Filters: capstone, batch, student name, IATC ID, student class, date range. Under *More filters*: assessed by, student curriculum / specialization / program / status, score range, received and sent date ranges.
- Student dropdowns read only `student_list`; batch, capstone and assessed-by options read `capstone_results` (small, indexed).
- Sorting, the 500-row view and the export-everything CSV work as on the other pages. Instructor is not shown because the column is empty.

## How it works

The app never reads tables directly. It calls database functions (SECURITY DEFINER, callable by `anon`) defined in:

- `supabase/results_explorer.sql`, `_v2.sql`, `_v3.sql`, `_v4.sql`: theory page (`er_*`). Dropdown options come only from `student_list` / `exam_list`; Result, Type, Attempt (1-22) and Score index (1-22) are fixed lists in the app (`lib/staticOptions.ts`), so no filter ever scans `exam_results`
- `supabase/capstone_explorer.sql`: capstone page (`cp_*`) and its indexes
- `supabase/practical_explorer.sql`: practical page (`pr_*`), indexes, the `pr_batches` view, and the 500-row cap on `er_search`

All are already applied to the project. Column names used in filters and sorting come from fixed whitelists; user values are only passed as JSON parameters. Student passwords are never returned.

## Adding a filter later

1. Add the column to the whitelist lists in the relevant SQL functions, then run the SQL.
2. Add one entry to `FACETS` (`lib/filters.ts`) or `PR_FACETS` (`lib/practical.ts`) and place it in the matching Explorer component.

## Deploying (Vercel)

Set two environment variables, then deploy (pushing to `main` auto-deploys):

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

## Developer notes

- `next.config.mjs` sets `typescript.ignoreBuildErrors` so a type nit cannot block a deploy. Remove it once `npm run build` has been run on a developer machine.
- The public key's query time limit is 20 s (`alter role anon set statement_timeout`, see `results_explorer_v4.sql`).
- Limits are `SCREEN_ROWS`, `EXPORT_PAGE`, `EXPORT_MAX_ROWS` in `lib/filters.ts` (and matching values in the SQL).
- There is no login. Anyone with the link can query student data. Before wider sharing, add Supabase Auth and change the function grants from `anon` to `authenticated`.
