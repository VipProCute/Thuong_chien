# Rules for every Beta task (read before your own brief)

- Scope decision: go-live = full GDD Beta S5 (52 weeks PvE and PvP, 20 industries, 5 regions, tech shop S3, S4 channels/risks, sector switching). Plan and task rows: `docs/PLAN-BETA.md` (find your task id there: owner paths, size, proof). Data drafts: `docs/content-beta/*.md`; user and coordinator decisions: `docs/content-beta/decisions.md` (they override the GDD where they differ). GDD: `docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md` (grep the sections your row names; do not read it all).
- Follow `AGENTS.md`. Touch only your owner paths. Need something elsewhere → "Requests" in your report.
- **Never** bump a package version, edit `package-lock.json`, `packages/contracts/src/index.ts`, `docs/PROGRESS.md`, or another task's files. The coordinator wires exports and versions.
- **Old saves must replay byte-identically**: new behaviour only behind new optional config/content fields or new content versions; absent fields keep today's meaning. Legacy golden arrays never change.
- **Heavy runs are the coordinator's** (Modal): no experiments, sweeps, tune-npc, slow suite or full-harness runs. You run only the tests of the files you changed and `npm run typecheck -w <your package>`.
- Vendor names: the GDD's real company names (Viettel, VNPT, MISA…) are internal keys only; anything player-facing uses the fictional public names in content (GDD Q20). Do not render real names in UI text.
- Missing numbers: never invent. Use a value from `docs/content-beta/research-anchors.md` or the GDD with a one-line reason, or leave a clearly named content field marked `to measure` in the rationale.
- Do not commit. Final report in the AGENTS.md shape, plus the list of new exports you need wired.
