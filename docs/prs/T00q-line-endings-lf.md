T00q Store every text file with LF (.gitattributes)
Scope: .gitattributes + 14 files whose index copy was CRLF/mixed (line endings only)
What: `* text=auto eol=lf` (+ binary for images, .blend, .sqlite) and `git add --renormalize .`. Windows editors and workers may keep writing CRLF; git now stores LF, so diffs show real changes only. `git diff --cached --ignore-cr-at-eol` showed nothing but .gitattributes.
Tests: no code change.
Limits: none.
Worker: Claude Opus (coordinator) · Reviewer: coordinator
