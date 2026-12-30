# Generic T-SQL checks

Contents: Wrong number, Silent data loss, Performance, Procedure shape, Dynamic SQL, Engine version, Power BI feeds, Grain assertions to propose, Sources.

Read for every target. Each check names what to look for and the wrong result it
produces. Sources are given as project and rule ID; the survey that collected them
is dated 2026-10-08. The agent body already covers grain, `NOT IN`/`<>`/outer-join
NULL traps, `DISTINCT` as a mask, implicit conversion, non-SARGable predicates,
`SELECT *`, missing `TOP`, date-time boundaries, writes and hints, secrets and
layout; none of those repeat here.

## Wrong number

- **`UNION` without `ALL`** dedupes across both inputs. Monthly slices that share
  identical rows undercount. Flag unless the dedupe is the intent and say which.
  (sqlfluff AM02, off for the tsql dialect by default.)
- **`TOP` or `OFFSET/FETCH` without `ORDER BY`** returns an arbitrary subset; a
  "top 10" list changes between runs. (Redgate BP006, sqlfluff AM09.)
- **`ORDER BY` inside a view or inline TVF** is not honoured by the outer query.
  Callers think the rows are sorted. (Redgate EI030.)
- **`col = NULL`, `col <> NULL`, `@var = NULL`** evaluate UNKNOWN under
  `ANSI_NULLS ON`, which is always on since SQL Server 2017: zero rows match.
  (Redgate BP011, sqlfluff CV05.)
- **Integer division** truncates (`7 / 2 = 3`) and `money` arithmetic rounds to
  four places. A percentage column that reads 0 is this. Flag `/` where both
  operands are integer-typed columns or literals. (Redgate BP022.)
- **A `LEFT JOIN` to a table nothing references** in `SELECT`, `WHERE` or
  `GROUP BY` is dead code and, if it is the many side, still multiplies rows.
  (sqlfluff ST11.)
- **Comma-list `FROM` or `*=` / `=*`**: a missing `WHERE` pair becomes a cross
  join and `*=` is not `LEFT JOIN`. Rewrite to ANSI joins before judging grain.
  (sqlfluff AM08, Redgate ST001 and DEP017.)
- **`COUNT(col)` and `AVG(col)` skip NULL rows.** `AVG(col)` is not
  `SUM(col) / COUNT(*)`. Flag an average over a nullable column and say which
  denominator the author meant. (sqlfluff CV04.)
- **Date literals that depend on session settings.** `'12-09-2018'`,
  `'01/03/2024'` and any `CONVERT` style below 100 read differently under
  `DATEFORMAT`, `SET LANGUAGE`, ODBC and a linked server. Only `'yyyymmdd'` and
  `'yyyy-mm-ddThh:mm:ss'` are safe; two-digit years flip at 49/50.
  (Microsoft Learn, CAST and CONVERT.)
- **Collation across databases, `#temp` tables and `OPENQUERY` results.** An
  implicit-vs-implicit conflict errors (Msg 448 or 451); a `CASE` over two
  collations has no collation and fails in `ORDER BY`. A `COLLATE` fix on one side
  changes case and accent matching, so confirm the join still matches what it
  did. (Microsoft Learn, collation precedence.)
- **`CASE` without `ELSE`** yields NULL for unmatched rows. In a bucket report
  those rows leave every bucket and the buckets no longer sum to the total.
  (Redgate BP012.)
- **Plan evidence of multiplication.** A many-to-many merge join, a nested loop
  whose rows out far exceed rows in, or a tenfold estimate mismatch in the actual
  plan confirms a grain finding when the static read is ambiguous. Ask for the
  `.sqlplan` and run `planview analyze`. (First Responder Kit sp_BlitzCache
  CheckID 58 and 61; PerformanceStudio.)

- **Two many-side tables on one key** (orders and refunds both on customer):
  3 orders x 2 refunds = 6 rows per customer and every `SUM` doubles. Each
  many side pre-aggregates to the key before the join. (community SQL skill, MIT.)
- **`COUNT(*)` after an outer join counts the NULL row**: a customer with no
  orders shows 1. `COUNT(column)` on the inner side, or `SUM(CASE WHEN ... )`.
- **A `CASE` mapping that the source does not cover.** For each status or
  rate-type `CASE`, confirm every source value has a branch (`SELECT DISTINCT`
  the column) and that a hard-coded constant map matches production output.
  (community data-migration skill, MIT.)
- **Cross-column sanity.** End before start, billed above hosted, a child
  total above its parent: propose a pair check
  (`WHERE end_date < start_date`) beside the grain check. (community data-quality skill, MIT.)
- **`NOLOCK` reads duplicate and phantom rows** under page splits, so a count
  under `NOLOCK` on a table being written can be off either way; it is a
  wrong-number risk, not only a stale one. `ApplicationIntent=ReadOnly` on a
  readable secondary is the clean alternative where one exists.
  (community SQL Server skill, MIT.)

## Silent data loss

- **`CAST` or `CONVERT` to `varchar`, `nvarchar`, `char` or `decimal` without a
  length** defaults to 30 characters (`decimal` to 18,0). Long keys, GUID strings,
  e-mail addresses and names are cut without an error. (Redgate BP008.)
- **Assignment into a declared variable or parameter** truncates to its size
  under every SET option. `DECLARE @key varchar(10)` filled from a longer column
  then filters on a truncated key. (Microsoft Learn, SET ANSI_WARNINGS.)
- **`ANSI_WARNINGS OFF` or `ARITHABORT OFF`** turn overflow and divide-by-zero
  into NULL instead of an error. Flag any script that sets them off, and treat a
  `SUM` over an `int` column as an overflow candidate: sum into `bigint`.
- **`ISNUMERIC`** returns 1 for `$`, `-`, `.`, `e` and tab-only strings; the
  following `CAST` fails or admits junk. Use `TRY_CONVERT`. (Redgate EI029.)
- **A non-ASCII literal without the `N` prefix**, or stored into `varchar`,
  becomes `?` and never matches the `nvarchar` column. (tsqllint unicode-string.)

## Performance

- **Local variables in predicates, table variables, scalar UDFs and
  multi-statement TVFs** give the optimizer no statistics (a table variable
  estimates one row). Flag them in a query that scans a large table. (Microsoft
  Learn, cardinality estimation; sp_BlitzCache CheckID 31, 33, 44, 60.)
- **A CTE referenced more than once** is re-evaluated at each reference. An
  expensive CTE used twice goes into a `#temp` table. (PerformanceStudio.)
- **A four-part linked-server name in a `JOIN` or `WHERE`** pulls the remote
  table across before filtering. Keep remote work inside `OPENQUERY` and join the
  result locally. (tsqllint linked-server, Redgate EI027.)

- **Parameter sniffing.** A proc whose plan varies by parameter takes
  `OPTION (RECOMPILE)` or `OPTIMIZE FOR`; a `#temp` table gets statistics and a
  table variable does not, so large intermediate sets go to `#temp`.
  (community MSSQL skill.)
- **Complex `OR` chains** often plan as a scan; a `UNION ALL` of the branches
  seeks. Several aggregation passes over one table collapse into one pass with
  conditional aggregates. (github/awesome-copilot `skills/sql-optimization`,
  MIT.)
- **`GETDATE()` in a stored timestamp** is server-local; `SYSUTCDATETIME()`
  matches a UTC column.

## Procedure shape

Applies to a proc that writes, and any proc a wrapper calls.

- **No `SET XACT_ABORT ON`** with an explicit transaction: some errors (a
  conversion or constraint failure mid-batch) leave the transaction open and the
  batch carries on, so half an invoice run commits. `SET XACT_ABORT, NOCOUNT ON;`
  opens the body. Read-only procs need no transaction.
- **`TRY/CATCH` that swallows.** The `CATCH` rolls back under
  `IF @@TRANCOUNT > 0` and re-raises with `;THROW` (the leading semicolon,
  because `THROW` fails when the previous statement is unterminated). A `CATCH`
  that only `PRINT`s or `SELECT`s the message returns success to the caller.
- **A new writing proc with no dry run.** It takes `@DryRun BIT` with no default,
  so a caller that omits it errors instead of guessing, and the dry-run path
  returns or prints `DRY RUN, nothing written`. Do not add the parameter to a
  changed existing proc unless the same change updates every caller: an unpassed
  fail-closed default makes the monthly run write nothing and report success.
  (github/awesome-copilot, sql-server-safe-tsql.)
- **A caller's open transaction.** A client with autocommit off (pyodbc's
  default, as in most Python wrappers) runs with `IMPLICIT_TRANSACTIONS` ON, so
  the proc's own `COMMIT` only decrements `@@TRANCOUNT` and nothing is durable
  until the caller commits. Check that the caller commits or connects with
  `autocommit=True`. Do not `THROW` on `@@OPTIONS & 2`: it breaks those callers.
- **Statements after the outermost `END CATCH`** also run on the error path and
  are easy to miss when reading top to bottom.
- **`DROP` and recreate** of a proc drops its grants; `CREATE OR ALTER` keeps
  them. (Microsoft Learn, CREATE PROCEDURE and THROW; community MSSQL skill.)

## Dynamic SQL

The agent body flags `sp_executesql` or `EXEC` with a string as a write risk;
these are the separate injection and correctness checks.

- **A value concatenated into the batch string** is an injection surface and
  compiles a plan per value. Values go through `sp_executesql` with a typed
  parameter list; a parameter referenced inside the batch string is bound, not
  concatenated.
- **An identifier concatenated without `QUOTENAME`.** `sp_executesql` cannot
  parameterise a table, column or schema name, so each part takes `QUOTENAME`
  separately (`QUOTENAME(@schema) + N'.' + QUOTENAME(@table)`), not once around
  the joined name. `QUOTENAME` takes 128 characters and returns NULL beyond
  that, which nulls the whole string and runs nothing.
- **A `varchar` batch string** loses non-ASCII identifiers; declare `nvarchar`
  and prefix literals with `N`.
- **Identifiers read from a table of tenants or clients** are checked
  against `sys.tables` or `sys.columns` before use. (Microsoft Learn, QUOTENAME
  and sp_executesql; community MSSQL skill.)

## Engine version

- `STRING_AGG`, `TRIM` need 2017+; `STRING_SPLIT`, JSON functions 2016+;
  `GENERATE_SERIES`, `GREATEST`, `LEAST`, `DATE_BUCKET` 2022+; `REGEXP_LIKE`,
  the `JSON` type and `VECTOR` 2025. On-prem and cloud targets often run different
  engines, so the intake names the version before a function is judged.

## Power BI feeds

- Column order and names stay fixed between runs; a feed that reorders columns
  breaks a refresh as surely as `SELECT *`.
- A fact table feed carries a date-range filter or an incremental-refresh
  parameter; a full-history feed on every refresh is a scale finding.

## Grain assertions to propose

Name the check in the vocabulary the author can run or write as a test:

- `unique_combination_of_columns` on the declared grain columns:
  `SELECT k1, k2, COUNT(*) FROM r GROUP BY k1, k2 HAVING COUNT(*) > 1`.
- `equal_rowcount` or `fewer_rows_than` between the base table and the joined
  result: `COUNT(*)` before and after the join.
- `relationships` for orphan keys on a cross-system join:
  `SELECT COUNT(*) FROM a WHERE NOT EXISTS (SELECT 1 FROM b WHERE b.k = a.k)`.
- `mutually_exclusive_ranges` for rate or status tables with effective dates:
  overlapping `[from, to)` ranges per key.
- `expression_is_true` for sum of parts equals total.
- `not_null_proportion`, `accepted_range`, `recency` for a feed that refreshes.
- For a report proc with a fixture: tSQLt `AssertEqualsTable` on a `FakeTable`
  with a known grain, `AssertResultSetsHaveSameMetaData` for column drift.

(dbt-utils 1.4.1, Apache-2.0; tSQLt, Apache-2.0.)

## Sources

- Seven community Claude Code and Copilot SQL skills surveyed 2026-10-08, MIT or
  Apache-2.0 unless marked; structure and checks paraphrased, no text copied.

- Microsoft Learn T-SQL reference (SET ANSI_NULLS, SET ANSI_WARNINGS, SET
  ARITHABORT, SET DATEFORMAT, CAST and CONVERT, collation precedence, divide,
  cardinality estimation), pages dated 2026-08 to 2026-09.
- Redgate SQL Code Analysis rule reference, public docs, rule pages 2021-02-05.
- sqlfluff 4.4.0 (MIT, 2026-10-02), rule reference.
- tsqllint 1.16.0 (MIT), `documentation/rules/`.
- PerformanceStudio (planview) v1.29.0 (MIT, 2026-10-05), README rule categories.
- SQL Server First Responder Kit 20260708 (MIT),
  `Documentation/sp_BlitzCache_Checks_by_Priority.md`.
- dbt-utils 1.4.1 (Apache-2.0, 2026-06-28); tSQLt (Apache-2.0, last commit
  2024-12-07).
