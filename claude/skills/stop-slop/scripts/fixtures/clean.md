We moved the billing export to a nightly job last month. It used to run by hand on the first of the month, and twice the person doing it was out sick, so invoices went out late. Now the job runs at two in the morning and writes a file to the shared drive.

The first week was rough. The job failed on Tuesday because a matter had no owner in the source table, and nobody noticed until Priya asked why her totals were short. I added a check that stops the run and emails me when a matter has no owner. That was the only change we needed.

The file itself hasn't changed. Same columns, same order, same rounding. Finance still opens it in Excel and pastes it into the invoice template. I'd like to replace that paste step, but it's their process and they haven't asked.

Cost is small. The job takes about four minutes and uses no more storage than the manual export did. We're keeping the old script around until the end of the quarter in case something odd turns up, then deleting it.

If you see a total that looks wrong, tell me the matter number and the date. Don't just rerun the job, because it overwrites the last file and I want to see what it produced.
