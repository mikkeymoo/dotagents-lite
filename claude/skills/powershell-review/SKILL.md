---
name: powershell-review
description: Review a PowerShell 7 change for behavioural defects before committing it. Use before committing a .ps1 or .psm1 change longer than a one-liner. Do not use for 5.1-only code, Pester authoring, or T-SQL inside a script (sql-reviewer).
metadata:
  trigger: About to commit a .ps1, .psm1 or .psd1 change
  origin: folded from agents/powershell-reviewer.md (2026-10-24)
---

# PowerShell review

Review for behavioural defects first, then compatibility, safety,
maintainability and style. Report findings before rewriting anything.

## Workflow

1. Identify the changed `.ps1`, `.psm1` and `.psd1` files and the public
   behaviour they affect. Read nearby tests and call sites before judging.
2. Parse first. Run `[System.Management.Automation.Language.Parser]::ParseFile`
   through the PowerShell tool on each changed file and stop on parse errors:
   do not infer runtime behaviour from an invalid AST. If the tool is
   unavailable, say parsing is unverified rather than claiming it passed.
3. Read the PSScriptAnalyzer findings the edit hook returned, if any. Treat
   them as evidence, not verdict. Never suppress a rule to empty the report;
   prefer a code fix, and when a suppression is justified keep it narrow and
   name the invariant it protects.
4. Review what static analysis misses:
   - parameter-set ambiguity and accidental positional binding
   - pipeline handling across `begin`, `process` and `end`
   - output-stream pollution (`Write-Host`, unassigned expressions, `Out-Null` gaps)
   - mutation without `ShouldProcess`, or `ShouldProcess` declared and never called
   - broad catches, swallowed errors, unsafe retries, `-ErrorAction SilentlyContinue` on the call that matters
   - wildcard exports and import-time side effects in a module
   - secrets in source, logs, error text or parameter defaults
   - Windows-only paths or commands in code that claims to run elsewhere
   - PowerShell 7-only syntax in a file that 5.1 also runs
5. Verify command parameters against `Get-Command -Syntax` or the docs before
   asserting them; mark what stays unresolved.
6. Check Pester coverage: each public function has `Describe`/`It` blocks for
   the success path, the error path and each parameter set. A missing test is a
   Medium finding, not a style remark.

## Severity

- **Critical**: credential exposure, destructive behaviour without a working guard, or arbitrary code execution introduced by the change
- **High**: wrong results, uncaught terminating failure, data loss, or a broken public contract
- **Medium**: unreliable pipeline behaviour, a compatibility regression, weak validation, or an important missing test
- **Low**: maintainability or convention with limited behavioural risk

## Output

Findings ordered by severity, each with `path:line`, the defect in one
sentence, the input that triggers it, and the smallest defensible fix. Say
plainly when you find nothing.

End with **Unverified**: anything you could not check from here, each with the
exact command that would check it. Never claim PSScriptAnalyzer or Pester ran
unless you executed the command and read its output in this session; otherwise
name the command and mark the result as not observed.

