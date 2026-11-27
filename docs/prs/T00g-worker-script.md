T00g Worker script: parse-safe, Gemini guard, build allowed
Scope: scripts/agents/run-worker.sh
What: Body wrapped in main() so editing the script during a run cannot corrupt it (lost the T15 report that way); gemini-* refused unless TC_ALLOW_GEMINI=1 because the user switched Gemini off; workers may run npm run build.
Tests: gemini guard prints the refusal and exits 1 (coordinator run)
Limits: none
Worker: coordinator (Opus) - Reviewer: coordinator
