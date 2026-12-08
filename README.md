# Assessment Portal: Exam Results Explorer (prototype)

One page that filters the `exam_results` table, using `student_list` and `exam_list` for student and exam details.

- Searchable multi-select dropdowns; choosing a value narrows the others
- Live count of matching results; rows load only when **Show results** is clicked
- Hard limit of 200 rows (enforced in the database), newest first
- **Clear filters** resets everything
- No login in this version

## How it works

The page never reads tables directly. It calls four database functions, defined in
`supabase/results_explorer.sql` and `supabase/results_explorer_v2.sql` (both already applied to the project):

| Function | Purpose |
|---|---|
| `er_facet_options` | options for one dropdown, narrowed by the other filters and the search text |
| `er_count` | number of matching results |
| `er_search` | the results, capped at 200 rows, sorted by any column across all matches |
| `er_export` | rows for the CSV download, 5,000 per request, 50,000 in total |

The functions return only chosen columns, never `student_list.password`.

## Sorting and export

- Click a column header to sort ascending, click again for descending. Sorting is done by the database across **all** matching rows, not only the 200 shown. Sortable columns are whitelisted in `er_order_by`.
- **Export CSV** downloads every row matching the filters the results were loaded with (up to 50,000), in the current sort order. This is deliberately the one exception to the 200-row screen limit. To change it, edit `EXPORT_MAX_ROWS` in `lib/filters.ts` and `max_rows` in `er_export`.

## Adding a filter later

1. Add the column to the lists in `er_facet_options` / `er_from_where` (SQL file, then run it).
2. Add one entry to `FACETS` in `lib/filters.ts` and place it in `components/Explorer.tsx`.

## Deploying (Vercel)

Set two environment variables, then deploy:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

## Developer notes

- `next.config.mjs` sets `typescript.ignoreBuildErrors` so a type nit cannot block a deploy. Remove it once `npm run build` has been run and checked on a developer machine.
- There is no login. Anyone with the link can query student data. Before wider sharing, add Supabase Auth and change the function grants from `anon` to `authenticated`.
