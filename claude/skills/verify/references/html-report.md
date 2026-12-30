# HTML report checklist

For any HTML report, dashboard or table-heavy page. Look at the rendered page, not the
source. Report each failed item with where it shows. A brand skill or the project's own
design system overrides the Restraint section.

## Numbers

- Number columns are right-aligned with `font-variant-numeric: tabular-nums`.
- Amounts, dates and anything the reader compares are never truncated.
- No raw `null`, `NaN`, `undefined` or floating-point tail. Thousands use separators.
- Currency shows 0 or 2 decimals throughout one table or card group, never both.
- Totals equal the rows shown after filtering. A rate names its denominator.
- The page states units, date range, filters, and the data's as-of date and timezone.

## States

- Status has a text label, never colour alone.
- A section with zero rows says so and why. It is not blank and not a broken chart.
- A region that loads data also has a loading and an error state. The error says what
  failed and what to do next.

## Worst-case data

Render with believable extremes: the longest real name, 0, 1, a negative, a missing value,
and one row past the page size. Use synthetic values, never client data in a cloud session.

- Long emails, URLs and IDs wrap (`overflow-wrap: anywhere`); flex text columns have
  `min-width: 0`.
- Truncated text has a way to read the full value without hovering.

## Widths and print

- Check 320px, a normal desktop, 2560px, and 200% zoom. A wide table scrolls inside its
  own container; the page does not. Never hide its overflow.
- Print preview: header rows repeat, rows do not split across pages, nothing is cut off at
  the right edge, and status still reads in greyscale.

## Structure

- Tabular data is a real `<table>` with `<th scope>`. Headings go in order.
- A sticky header does not cover a linked heading or the focused element.

## Restraint

- One type family and a fixed type scale. No display font in labels, buttons or data.
- Accent colour marks the main action, the selection or a state, not decoration.
- Data does not animate for style. No page-load sequence.

Rules adapted from emilkowalski/skills `break-ui` and `emil-design-eng` (MIT),
vercel-labs/web-interface-guidelines (MIT), pbakaus/impeccable (Apache-2.0) and
Nutlope/hallmark (MIT). The print, as-of date and alignment rules were written here.
