---
paths:
  - "**/*.sql"
---

# T-SQL

- State the grain before the first join: one row per what. A join to a one-to-many table without an aggregate multiplies every `SUM` downstream, and `DISTINCT` hides it instead of fixing it.
- `NOT IN` with a NULL in the subquery returns nothing, `<>` drops NULLs, and a `WHERE` on an outer-joined column turns the join inner. Write `NOT EXISTS`. Put the filter in the `ON` only when unmatched rows must stay; when only matches count, write `INNER JOIN` or `EXISTS`. Moving a filter between `WHERE` and `ON` changes the row count, so compare it before and after.
- `CAST(x AS datetime2(0))` rounds to the nearest second, it does not truncate, so a value with milliseconds can cross midnight or an hour and land in the wrong bucket. Bucket on the unrounded value.
- Id order is not guaranteed to be time order. Sequence events by the unrounded timestamp first and id second as the tiebreak.
- Reporting SQL reads. No `INSERT`, `UPDATE`, `DELETE`, DDL or write hints from a session; a change to data goes through a migration, and `WITH (NOLOCK)` only where a dirty read is stated as acceptable.
- Run `sql-reviewer` on anything non-trivial before it runs, and `verify` with a `COUNT(*)` before and after the risky join.

## Layout

Fill the line to about 120 columns before breaking; a script that scrolls for pages hides the logic.

- Clause keywords (`SELECT`, `INTO`, `FROM`, `JOIN`, `WHERE`, `GROUP BY`, `ORDER BY`) start a line at the query's indent. Columns follow `SELECT` on the same line and continuation lines align under the first column.
- Pack plain columns and short aliased expressions several to a line. Give a column its own line only when it is a multi-branch `CASE`, a window function, a scalar subquery, or longer than about 60 characters.
- `GROUP BY`, `ORDER BY`, `PARTITION BY`, `INSERT` column lists, `IN (...)` lists and `CREATE TABLE` column lists pack onto one line, wrapping only at the width.
- `WHERE` and `ON` predicates stay on one line when they fit; otherwise break before each `AND`/`OR`, indented four spaces.
- A derived table, `EXISTS` or scalar subquery that fits in the width stays on one line. A longer one opens with `(` at the end of the line, indents four, and closes with `)` at the outer indent.
- A two-branch `CASE` goes on one line (`CASE WHEN ... THEN 1 ELSE 0 END`); three or more branches put one `WHEN` per line.
- A layout pass changes whitespace and line breaks only. Restructuring (a `CROSS APPLY` for a repeated expression, `CREATE TABLE` over `SELECT ... INTO ... WHERE 1 = 0`) is a separate, reviewed change.
