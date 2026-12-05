# PROGRESS — Thương Chiến Online

**Read this first in every new session.** It says where the project stands and what to do next. Update it after every merge.
Last update: 2026-12-05 night, session 8 (coordinator Opus, workers gpt-6.1-sol/terra). Everything accepted is on `main` and pushed to GitHub (contracts **0.12.6**).
**Heavy runs go to Modal, not the user's machine** (user, 2026-12-01): `python -m modal run --detach scripts/modal/tune_npc.py --label <name> [--cmd "<npm command>"] --cores N --budget-usd X` ships `git archive $TC_REF` and caps cost by timeout. Modal Starter gives 30 USD credit per month (reset on the 1st); the user's cap is the 30 USD credit, max 25 USD per run. Logs and results: volume `tc-tune-npc` (`python -m modal volume get tc-tune-npc run-<sha>-<label>.log .`). Spend today ~0.1 USD before the big runs.
Also read before any market, content-balance or engine work: `docs/PLAN-MARKET.md` (status table, gates G1–G4) and `docs/ENGINE-INTEGRATION.md` (how market models plug in). For NPCs: `docs/model/npc-utility-v1.md`.

## Where we are
Milestone **M1** = GDD §12.3 "one real week on the web" + 12 weeks headless, plus the market slice "M1.5" from `docs/PLAN-MARKET.md`. The PvE bot mode is playable end to end in the browser. It is not yet ready to deploy: see "Go-live blockers".

**Engine** (contracts **0.8.0**; every field added since 0.3 is optional, so old saves replay):
- Market is a swappable `MarketModel`. The default is `logit-v2`: anchored price weights, a no-buy option, local supply, and memory across weeks.
- Content sets the outlet markup and a per-category consumer β (T77).
- Seasons and seeded random demand events (T59/T60): a pure schedule, never stored; demand, budget and sensitivity modifiers on both models; supply effects (PO cost and lead time, delivery capacity, logistics); market news in the report and a `MARKET_EVENT` alert.
- One `runRound`/`setupPicks` is shared by the server and the harness (T81), so server and harness hashes are identical.
- NPC models `rules-v1` and `utility-v1`, both reading public news (T62). Ledger and replay inputs are persisted (T73).

**Content (An Phú):**
- Rebalanced for G2 (T57, T78).
- Public calendar plus 8 hidden events with Vietnamese news (T61).
- Public region and category facts for SETUP (T38b).
- Every number is in `docs/seed-rationale.md`.

**Server:**
- Fastify + `node:sqlite`.
- New matches write `marketModel: 'logit-v2'`, `npcModel: 'utility-v1'`, `events: 'on'` and a seeded `startWeekOfYear`.
- The owner projection carries `marketNews` (≤ 8 items, never a future event).
- Hardened in T68: fixed error messages, cookie Max-Age, match cap, idempotency.

**Web:**
- 5 screens.
- SETUP shows the map, the season strip (12 weeks, one row per season name) and every public region and category fact. No "—" is left on An Phú.
- DMS has the "Tin thị trường" panel; the report has "Tin thị trường tuần tới" and the 12-week match summary.
- The tester panel can turn events on and off, set the start week and force an event.

**Tester tools** (paired seeds; results in `packages/test-harness/results/<name>/`):
- `npm run experiment -w packages/test-harness -- <price-response | g2-balance | g3-events | npc-strength> [--seeds N]`
- `npm run tune-npc -w packages/test-harness -- --iterations N` (simulated annealing for NPC parameters)
- `npm run plan …`, `npm run sweep …`
- web `?tester=1`

**Tests** at the end of session 4 (final run, stopped before the sweep when the user shut down): contracts 236, content 10, server 47, web 63 all pass; **sim-core 2 failed / 574 passed and harness 4 failed / 263 passed / 21 skipped — not yet investigated.** These are probably timing tests (the run shared the CPU) or golden hashes. First job of the next session: re-run each failing suite alone and fix it.

## Gates (PLAN-MARKET)
| Gate | Status | Numbers |
|---|---|---|
| G1 price response | PASS | v2-base packs fall at every step 95→110 %, elasticity −2.85 (8 seeds) |
| G2 balance | PASS 6/6 (50 seeds) | capacity ≥ 1.87×, fill 63–89 %, positive weekly profit W6–12 in all 8 seats, max margin 24.98 %, profit-max price 100/105 everywhere; industrial C07 plan 100/14: 12-week median +184M (was −128M) |
| G3 demand drivers | PASS 6/6 (50 seeds) | every demand-side event moves sell-out the stated way on ≥ 90 % of firing seeds; with events on, all 8 seats stay profitable W6–12 |
| G4 information has value | not started | T65 |
| NPC strength (PO: "harder") | **not met** | sensible player wins 72 % (target 20–40 %), best plan 77 % (≤ 60 %), NPC profiles 10 / 4 / 13 % (15–40 % each); untuned it was 96 % and 2 / 3 / 0 % |

## How work is done
- One task = one brief in `docs/tasks/Txx-*.md` = one branch `task/Txx-*` = one local PR (merge `--no-ff`, description in `docs/prs/`). Rules in `docs/WORKFLOW.md`. List PRs: `git log --first-parent --oneline main`.
- Coordinator (Claude Opus) writes briefs, reviews diffs, runs tests and gate experiments, merges. Workers code.
- Workers, in priority order:
  - GPT via proxy (`bash scripts/agents/run-worker.sh <model> docs/tasks/Txx.md logs/Txx.log`, in the background): `gpt-6.1-sol` for hard logic, `gpt-6.1-terra` for UI, `gpt-6-luna` for small tasks;
  - then Claude Sonnet/Haiku.
  - **Gemini is OFF.** When GPT's window is out (429 "reset after …"), wait; never ask to use the reset card. sol and terra share one limit. When relaunching a stopped task, append a "Resume note" to its brief so the worker continues from the partial diff.
- Accept: read the diff and run every affected suite before merging. Use `bash scripts/agents/accept-task.sh Txx-slug <paths…>`; it never checks out a branch.
- **Before accepting, check shared files** (`sim-core/src/index.ts`, `server/src/app.ts`, `match.ts`) for another running worker's hunks. T59 once picked up T81's export line and had to be redone.
- Golden hashes change whenever content or engine behaviour changes. The coordinator regenerates them at merge: a temporary script in `packages/test-harness` prints `runMatch({seed, weeks: 12, content, model}).stateHashes` for seeds 1–3 × `logit-v2`/`logit-v1`; paste the values into `test/conformance.test.ts` (`goldenV2`, `goldenHashes`) and `sim-core/test/perf.test.ts`. To prove an engine change keeps hashes, run the same script against `git show HEAD:packages/content/src/an-phu-m1.ts`.
- Workers may run `npm test|typecheck|build|experiment|sweep|plan|tune-npc`, `npx vitest`, `node packages/*` (allow-list in `run-worker.sh`).
- After merging UI or server work, run the app for real (preview servers `server`, `web`, `design` in `.claude/launch.json`).
- Ponytail: level **lite** for UI/visual work, **full** for logic (`AGENTS.md`).
- GitHub: repo `VipProCute/Thuong_chien` (remote `origin` in the main checkout) is **public for now** (user, 2026-12-04; private later). Push `main` after merges; never push secrets. Kaggle notebooks clone the pushed sha from it (`scripts/kaggle/run_kaggle.py`).
- Worktree note: a fresh worktree has no `node_modules`; create junctions `node_modules/@tc/*` → the worktree packages before trusting cross-package tests (PowerShell `New-Item -ItemType Junction`).

**Suites on the clean branch at the pause (2026-11-30 ~17:10):** contracts 246, content 11, web 153, server 193 (+4 Postgres skipped, run with `--no-file-parallelism`), sim-core 637 (+1 skipped, serial). Harness: see the merge commit message. Two sim-core cases and one stock-days case are skipped until T82 brings week-1 orders back (`shortcut:` comments).

## Session 8 (2026-12-04 night → midday) — merged on `main`, contracts **0.11.9**
- **Merged (UI):** W09 risk/data panels live; T257 sector-switch UI; W10 mounted (one shared draft queue); W11 six review fixes; W12 ERP 2★/3★ controls; W13 report shows own stock-out days + day-1 GT card. Browser check (Sonnet, real app, desktop + 375 px): PvE 52-week match, panels, ERP locks, report all PASS, no console errors.
- **Merged (engine/server):** T301 ERP commands (0.11.5); T302 Beta opening GT batch `openingGtCoverDays` 14 (0.11.6); T303 warehouse hazards hit only owners; T304 owner view + preview carry `sector`/`risk`; T305 owner `ownStockoutDays`/`openingGtDay1`, free research window (0.11.7); T306 free previous-week research row (0.11.8); T307 untraced attackers hidden; T308 ERP validation fixes; T309 owned-store stock-outs; T310 lock uses the same ERP funding; T311 public seat score (perishability guard, real starter payroll); T312 v3 NPCs order perishables within their life.
- **Merged (content):** T262a C10 supplier cost 94 % of reference wholesale (new_urban-C10 earned ~5× every seat); T262b supplier labels use industry names.
- **Merged (tests/harness):** T211 PvP 52-week/rejoin/privacy; T212/T212b crash-restart (~5 min file); T259 `beta-coverage` experiment + sector-switch restart test; H04 `service2`, `--rotate-profiles`, `--arms`; H05 `--player-seat public-best`; H06 economy-flow stack fix.
- **Reviews:** R16 (v3 strength = setup order + harness player), R17 (6 findings → T307–T310), R18 (C10 outlier), R19 (C15 perishability trap, public score, BRAND edge).
- **Local suites at dd90166:** sim-core 2124, harness 574 | 40 skipped, server 276 | 10 skipped (serial), web 961, contracts 597, content 184, root typecheck 0. Beta goldens regenerated twice (T302, T306) with a scratch script (`regen-beta-goldens.sh`: prints hashes from conformance tech-golden + beta-perf, rewrites the arrays).
- **NPC strength story (Modal, utility-v3, service2, p100-c14):** with `--rotate-profiles` NPC profile wins spread 4–29 %. The player lost every match because seats are unequal: new_urban-C10 ~2B profit vs ~0.35B elsewhere (fixed by T262a), then NPCs fell into new_urban-C15 (−150…−714M, bankruptcies 14–29 %; fixed by T311/T312, re-measuring). BRAND_BUILDER won 64 % of C11 seats (fewer forced discounts); the player at a fixed p100 stays ~357M. Running now: `v3fix-arms` (p100/p105/p110, 42 matches, ~0.1 USD) and `t259-coverage` (100 seats × 52 weeks, cap 1 USD).
- **Open decisions/items:** C15 viability (even zero spoilage misses break-even; candidate leaf life 3 → 7 days, unproven); starter wages vs regional new-hire wages (score now honest; paying regional rates at start would cost ~160M/company/year — measure in T262 before deciding); ERP content has no warehouse-asset/loan offers (commands reject "no package"); Postgres cases skipped locally (no TC_TEST_PG_URL).
- **Midday merges:** T262c Beta loan offers + 15-day supplier credit; T313 seats no outlet can stock (industrial-C14, suburban-C06, suburban-C14) are refused at setup (seat rule in `@tc/contracts`: `seatAvailable`, 0.11.9; server 400, web disabled, NPCs skip; startMatch validates every pick); T262d seat-profit spread candidate (supplier cost ratios, buying frequencies, rents central 5.8→0.8M, new_urban 2.8→4.4M, suburban 1.05→0.35M; predicted only: median 958.8M, all seats 389M–2,387M). Target ruling in decisions.md: every offered seat positive and within 0.4×–2.5× of the median, measured by `beta-coverage`. Coverage before T262d: `docs/content-beta/coverage-f08d08e.md` (median 795M, −648M…3,206M, 10 losing seats).
- **Local suites at 4536254:** sim-core 2130, harness 577 | 40 skipped, server 285 | 10 skipped, web 965, contracts 597, content 198, typecheck 0. Goldens regenerated for T262d; public seat score now ranks urban C15 above C12 (C15 is profitable after T312).
- **Afternoon/evening merges (main 32d1828):** T262e/T262g seat balance (95/97 seats inside 0.4–2.5× of the median, none losing; central_market-C19 is a deliberate weak seat; supplier β 60,000 ends price dominance: p110 wins 0 %, was 75 %, R20); T314 vendor effects; T248 + T267a gates; H07 `beta-coverage --weekly`, H08 `beta-price-response --player/--npc-model`, H09 `seat-par` experiment (one profile shift per seed).
- **Scoring v2 (user approved D07 "Duyệt, triển khai"):** 50 % profit vs seat par, 20 % share inside own seat, 15 % EVA (cost of capital 10 %), 15 % resilience; tier S ≥ 110 / A ≥ 103 / B ≥ 97 / C ≥ 90 / else D from profit-vs-par; insolvent = D and last. T316a contracts + scorer (opt-in `scoringV2` in content), T316b signed par with a starting-cash floor (36/291 cells have negative par), T262h frozen par table `packages/content/src/beta-seat-par.ts` (Modal 858f06f, `docs/content-beta/seat-par-858f06f.csv`) so Beta matches score v2; W14 UI: "Điểm chuẩn ghế" on setup cards, tier badges and 4 parts in final standings (setup checked in the browser incl. 375 px; final standings only by tests).
- **Scoring v2 measured** (`docs/content-beta/npc-strength-32d1828-scoring-v2.md`): winners now spread over all 4 seats (v1 on the same matches: new_urban-C10 56/56). Uneven: residential-C11 50 %. Player 16 %. BRAND_BUILDER 1.8 % and LEAN_OPERATOR 3.6 % under the 5 % floor.
- **Next:** (1) re-measure seat par with more seeds then repeat the v2 strength run; (2) harness rows carry v2 parts + tier; (3) v3 NPCs lose 570–790M alone in every C15 seat; (4) A06 dealer-trust penalty (contracts field), S04 DMS2 campaigns, V04/V05 asset lifecycle, warehouse asset offers; (5) seat par re-measure running on Kaggle (4 notebooks `tc-sp1..4-51f2f6c`, seeds 1–8, `seat-par --seeds 2 --seed-from 1|3|5|7`).
- **Modal:** ~27.6 USD of the 30 USD December credit used after v2-strength. Only small runs until the 1st.
- **Night 12-04→12-05, parallel lanes (user: "làm song song… sớm"):** five extra worktrees `lane-tech`, `lane-asset`, `lane-dms`, `lane-pvp`, `lane-gates` (detached at main, `node_modules` = junctions to the main checkout + `@tc/*` junctions to the lane). Workers run there with `bash scripts/agents/run-worker.sh` from the lane; the coordinator brings changes over with `git -C <lane> diff | git apply -3` (beta-gates rows copied by id), tests and accepts here. The Edit tool refuses files in other worktrees; git/cp via Bash is fine.
- **Merged:** H10 (v2 parts + tier in experiment rows); T317 (S13 per-command atomicity ruling, S20 PASS); T318/T318b (ERP warehouse offers, BUY/SELL_ERP_ASSET, Vin discount, V05); T319 (DMS2 campaigns/targeting, DMS3 segment quotes through the market seam, S04 engine); T320 (A02 PvP concurrent cards via HTTP); T321/T322 (tech + market gate proofs); T323 (sticky saved rerolls, S10 exploit); T324 (scoring history phase-aware: PREPARE has round−1 weeks; real states never matched the old rule); T326 (A06 dealer-trust reorder penalty, 2,000 bps to measure); T327 (V04 IT/infra fee discounts billed; admin bucket inert); T328 (V01 sweep, env-gated); W15/W16 (DMS campaign + ERP warehouse screens; browser-checked via `apps/web/preview-dms-erp.html`).
- **Merged later (12-05 day):** T329 (M00 Beta HTTP acceptance), D08, R21 (deploy readiness review `docs/reviews/r21-deploy-readiness.md`), T332 (login hardening, V01 PASS from Kaggle t328s), T330 (R21 B1/B2: one Render web service serves API + built SPA, `/api/ready` health check, hardened static fallback), W17+W18 (UI render tests: S01 S04–S08 S11 S15 O02 A06 V02 PASS; O03 V03 FAIL on missing data).
- **Merged 12-05 afternoon:** T333 (O03 PASS: loss after COGS from the order lot snapshot); T334 (V03 PASS: owner projection says whether each vendor effect applies, contracts **0.12.7**); T335 (R21 S2: `matches.content_digest`, changed content -> 409 CONTENT_CHANGED); T336 (`beta-risk` experiment; A05 BLOCKED: NPC card aggression unapproved, B-8); T337 (`beta-tech-timing`, S19 PARTIAL: `docs/content-beta/tech-timing-20seeds.md`, AI Forecast never reaches 3★ from cash, a balance input); **R21 S8 closed: Node pinned to 26.14.0 LTS** after Kaggle `tc-node26-6da290d` passed every suite incl. golden hashes (only the beta-coverage-weekly timing test timed out). Local machine still runs 25.0.0 (engines warning only) until the user installs 26.14.0.
- **T338 merged:** `resolveWeek` returns non-persisted `hazardSkips`; beta-risk reports protection/cooldown shares (hashes unchanged).
- **Running:** Kaggle `tc-sp1..4-51f2f6c` (seat par 8 seeds), `tc-n04a-ff49235` (started before T338: frequency + spacing only) (N04: beta-risk 2000 seeds × 26 weeks × 4 seats, 4 shards; then 52 weeks × 8 seats when a slot frees).
- **Login/deploy change (user, 2026-12-05):** no Resend. Use Google sign-in (OIDC code + PKCE, as in `I:/AnhTu/Side_Project/Pagoda-online/lib/auth.js`), Render **Free** web service, **Neon** free Postgres (pooled URL). **T339 merged** (102a8b8, contracts **0.12.8**): Google OIDC code+PKCE login, `accounts.google_sub` (old email accounts link by email), magic-link/Resend removed, `render.yaml` plan free + Neon `DATABASE_URL`. Suites: contracts 610, web 1014, server 340 | 18 skipped, typecheck 0. Not proven on real Google/Neon/Render.
- **User 2026-12-05 night: balance everything first, deploy later** (no users yet; run locally). Balance lanes running (gpt-6.1-sol): T340 NPC cards/B-8/A05 (`lane-tech`), T341 `beta-channels` M10/B-10 (`lane-asset`), T342 tech value + tier 3–4 reachability S19/B-2/B-3 (`lane-dms`), T343 utility-v3 C15 losses + weak profiles (`lane-pvp`). After Kaggle seat par: new par table, then v2 NPC strength re-run. Coordinator regenerates goldens at merge.
- **12-05 midday merges:** T340 (NPC cards, 0.12.9), T341 (`beta-channels`), T342 (tech diagnosis), T343 (v3 C15 fix), T344 (Kaggle 11h15 guard + seat-par ROW logging), T345 (shop tier odds in content, 0.12.10; SCM/Forecast 3★ 3/3), T346 (`techPlayer`, tech/tech1/none arms: tech loses 354M median, B-2 far off), T350 (Colab Pro runner `scripts/colab/run_colab.sh`, 8-core high-mem, 0.26 CU/h; balance 3.43 CU).
- **Running 12-05 ~12:00:** seat par at 87b6130: Kaggle `tc-sp1..4-87b6130` (1 seed each), Colab `tc-sp56` (seeds 5-6); Kaggle `tc-n04a-ff49235`. Workers: T347 channel content (`lane-asset`), T348 tech economics (`lane-dms`), T349 NPC/UI shop odds (`lane-pvp`, terra). After par: new par table, then v2 NPC strength (weak profiles BRAND/LEAN still under 5 %).
- **Tuning method (12-05, from the RL session):** no RL for the engine. The M1 `tune-npc.ts` (annealing, seed leak) is left as is. If Beta weak profiles still fail after T343 + the v2 strength run, brief a Beta v3 profile tuner: successive halving over seeds, CEM/ES, held-out seeds, run on Kaggle/Colab. LATER: an adversarial player beyond the 12-plan grid; LHS + emulator + Sobol (research value); Optuna needs the user's OK.
- **Still open (non-balance):** N04 full run (Kaggle), S19 500-seed run, Neon staging rehearsal + Google OAuth client (user), Render free-plan CPU check for 8-company weeks. Balance: A05 (needs B-8 NPC aggression), M10/B-1..B-10, seat par, v2 strength re-run, tier 3–4 tech reachability.
- **Worktrees:** `server-lane`, `diag-lane`, `fix-lane`, `diag2` (session 8 spares, detached, may hold copies of merged files); `r15-bottleneck`, `project-modal-check-b8ddf2` (old, merged). Remove with the user's OK.

## In flight (session 7, 2026-12-02 ~12:30) — Beta build, Claude = CTO/PMO
- **Read first:** `docs/PLAN-BETA.md`, `docs/tasks/BETA-COMMON.md`, `docs/content-beta/decisions.md` (R12/R13 rulings at the end), `docs/beta-gates.md`, reviews `docs/reviews/r12..r14-*.md`.
- **Merged today and green on Modal (snapshot 3af3efa + 32a9c3e: sim-core 1988, harness 502 | 40 skipped, server 252 | 7 skipped, web 779, contracts 550, content 151, typecheck 0):** C03 contracts 0.11.2 (owner DTO `dms`/`erp`/`hrms`, research `windowWeeks: 1`); T240c (T240c2 advanced DMS/ERP/HRMS in the round + T240c3 all 11 R14 findings + T296 Beta week ~2.4 s, was ~7.9 s); T272c NPC `utility-v3` (opt-in, not measured yet); T242b server owner DTO/research/channelRevenue; H01 + T260a + H02 (channel invariants, `channelPlayer`, `servicePlayer`, fair NPC-strength summary with `--holdout-from/--npc-model/--player`); T295 economy flow graph (`npm run economy-flow -w packages/test-harness`); T243b/T244/T245 advanced DMS/ERP/HRMS UI; W08 shell wiring; D06 docs.
- **Merged after that:** T297 + T297b (contracts 0.11.3: DMS/HRMS operation terms in `an-phu-beta` content, every value a documented game assumption marked "to measure"; advanced commands work in real matches; server fixtures use content ids). Modal fd3e01b/4db488d: sim-core 1991, harness 502, server 252, web 779, contracts 553, content 177, typecheck 0.
- **Merged after T297:** T241 (risk/insurance in the round, opt-in; risk inputs are host-pinned `RiskSetup` until moved into content like T297) and T298 (validation never throws when a saved HRMS/DMS row names a region the company lost: staff keep payroll, scoped automation suspended, new commands rejected). Modal a26d6a1 / 24e4be0: sim-core 2013, harness 502, server 252, typecheck 0.
- **Merged after the pause:** R15 + T260b + T299 (Beta warehouse 12k → 24k, `servicePlayer` shares space and keeps staff; 24k measured fill 51.1 % / profit 337.2M, still below the 60 % G2 floor); H03 (Beta experiments on worker threads: CLI uses all cores, in-process by default; tests that mock sim-core pin `TC_THREADS=1`); T256 (sector switching in the round, opt-in, host-pinned `SectorSetup`). Modal 17ed3b7 / 4e88db5 / 5348488 + d6440f4: sim-core 2025, harness 528, server 252, content 177, typecheck 0.
- **Running (2026-12-02 afternoon):** T300 risk + sector inputs into content (gpt-6.1-sol, worktree `claude/project-modal-check-b8ddf2`, only sim-core task); W09 risk + data panels mounted on the live match (gpt-6.1-sol, owns `App.tsx`) and T257 sector switch UI (gpt-6.1-sol, new `screens/sector-switch/**`, App hunk requested) in the same worktree; Modal `beta-npc-strength --seeds 2 --seats 2 --player service --npc-model utility-v2|utility-v3` at e1b688b on 2 cores (single-threaded, before H03; logs `run-e1b688b-npc24k-*.log`).
- **Worktree `.claude/worktrees/r15-bottleneck`** is a clean detached spare (node_modules junctioned); reuse it for read-only diagnostics or remove it with `git worktree remove`.
- **Diagnoses:** R12 Beta balance red because the baseline player orders from last week's deliveries (fixed by `servicePlayer`), Beta demand 4× M1 with M1 warehouse/staff, 1 trial pack per GT outlet at start, fixed costs 11.1M/week. R13 Beta NPCs weak: `utility-v2` ignores seat occupancy, its learning branch is unreachable, tech/channel/sector policies were not wired, first-offer supply (all addressed by `utility-v3`). R13 also showed the M1 per-profile 15–40 % band is impossible with seven profiles: new targets in decisions.md.
- **Next (in order):** (1) T241 → T298 on round.ts/validate.ts; (2) Modal, small: `beta-balance --seeds 1 --seats 1 --player service` vs baseline, and `beta-npc-strength --npc-model utility-v3` vs `utility-v2` on 2 seeds (each run < 0.5 USD; check billing first); (3) round.ts chain: T241 risk → T256 sector; (4) ERP commands missing from contracts (budget, auto-PO, asset buy, investment plan, cash floor, auto-budget): contracts + engine + make the read-only ERP blocks real; (5) report telemetry for own lost packs and a Beta opening GT batch (R12 finding 4); (6) browser check of the advanced DMS/ERP/HRMS screens (narrow, keyboard); (7) T262 content tuning only after (2), with T295 before/after each change.
- **Open:** campaigns (promotion/marketing) and segment prices are rejected until the market seam supports them; exclusive fees post to `logistics` (no marketing account in contracts); free previous-week research rows need the engine to retain them without DWH; owned-shelf transfer command; use-group seasons; news DTOs have no date range.
- **Modal (hard rule, user 2026-12-02):** only the free 30 USD monthly credit, never the card. ~19.3 USD used on 2026-12-02 after the acceptance suites (~0.4 USD). If it runs short, ask the user for Kaggle/Colab access.
- **Acceptance recipe (current):** snapshot the tree with a private index **outside the worktree** (`$TEMP/tc-snap-index`; an index inside the tree gets committed) → Modal suites (`TC_REF=<sha> python -m modal run --detach scripts/modal/tune_npc.py --label <suite> --cmd "npm test -w <pkg>" --cores N --budget-usd X`) → split into PRs from the snapshot with a private index (`git read-tree <tip>; git reset -q <snapshot> -- <paths>`; last PR = `git read-tree <snapshot>` + `git reset -q <tip> -- docs/prs`) → `git diff --stat <snapshot> <tip>` shows only `docs/prs` → `git -C <main checkout> merge --ff-only <tip>`. Check `docs/prs/<id>.md` does not exist before choosing an id (T272b clashed today).
- **Workers:** GPT via proxy is the default (`gpt-6.1-sol` for anything non-trivial, `gpt-6.1-terra` for UI/small). Start the proxy if `curl` gives 000 (`bash ~/.claude/skills/proxycli/scripts/probe.sh` or `Start-Proxy.ps1`); use Claude Sonnet/Haiku only when GPT is out of usage.

## Older notes (session 5 pause)
- **`task/T112-neutral-outlet-capacity`** (WIP, gpt-6.1-sol): neutral shared outlet capacity behind an optional `capacityRule` config field (legacy saves keep company order). G3 was 5/6 (G3.c failing) and the sweep was unfinished when paused. Resume: `git checkout task/T112-neutral-outlet-capacity -- $(git diff --name-only $(git merge-base HEAD task/T112-neutral-outlet-capacity) task/T112-neutral-outlet-capacity)`, append a resume note, relaunch `docs/tasks/T112-neutral-outlet-capacity.md` with gpt-6.1-sol. Contracts are at 0.9.7, so T112 bumps to 0.9.8.
- **Open gates:** G2.4 max margin 25.21 % vs ~25 % cap (since T82); G4.1 78 % vs 55–70 % (measured on a tree with T112 in progress; re-measure after T112). Both may move with NPC round 2.
- **NPC tuning** was stopped at iteration 0/300 (it takes hours): run `npm run tune-npc -w packages/test-harness -- --iterations 300 --seeds 25` when the machine can stay on, then freeze θ and run the 50-seed strength experiment.
- After T112: T114 (integer price weights) and T115 (stuck POs, settled balances) from `docs/reviews/r06-open-findings-plan.md`, one at a time (both change goldens). Then `npm run test:slow -w packages/test-harness`.

## Next steps (in order)
0. **Resume after the pause:** check GPT with the proxycli probe, then relaunch the five WIP tasks above (T82 first: T112/T114/T115 from `docs/reviews/r06-open-findings-plan.md` wait for it).
1. **User acceptance:** follow `docs/ACCEPTANCE.md` (PvE 12 weeks at `/?pve=1`, then PvP with two browsers at `/?pvp=1`).
2. Merge **T82**, re-run G1/G2/G3; then G4 with T65c and NPC strength with T102's numbers; NPC round 2.
3. ~~Verify PostgreSQL for real~~ done on Modal 2026-12-01 (T131); re-check on Render's managed Postgres at deploy.
4. **Deploy prep:** push the repo to GitHub (user's OK), create the Render Blueprint, a Resend account + API key, set `TC_PUBLIC_URL`, `TC_ALLOWED_ORIGINS`, and `trustProxy: 1` behind Render (shortcut comment in `app.ts`).
5. Review findings still open: `docs/reviews/architecture-qa-m1.md` #14, #16, #17, #21; R01 items marked open in `docs/reviews/r03-pvp-server.md`.
6. Vendor-name rights (GDD §12.4); playtest with new players; testing only from 2026-12-15.

## Session 5 results (2026-11-30)
- **Merged** (local PRs): T86 PvP plan; T88 PvP contracts 0.9.0; T98 Render blueprint; T95 lobby screen; T96a PvP waiting components; T94 web room API; T99 PvE load test (20×3, 0 errors); R01 server security review; R02 sim-core diff review; T96b lobby wiring; T92a Ready-barrier policy; T100 hide `eventRules` (0.9.1); T87 NPC seat spreading; T99b PvP lobby load (10 rooms × 8, 0 errors); T91 PvP lobby server + `/api/health`; T101/T103 server hardening (per-IP limits, Origin check, error envelope, `__Host-owner`, dev tools opt-in, plan deadline); T89 per-seat picks/commands + NPC takeover; T90 per-company reports (parity with HEAD proven); T104 stock days in the report/HUD (0.9.2); T93a PvP server rounds; T93b report acks; T65 G4 experiment (FAIL G4.1, PASS G4.2).
- Afternoon merges: T106a async Db + T106b PostgreSQL adapter (pg 8.23.1); T109a/T109b PvP and atomicity fixes from R03/R04; T105 allowed origins (Origin check vs proxies); T96c–T96i PvP UI (wait panel, ack bar, heartbeat fix, setup wait, 7 rivals, home page, room links, own pick restore, background-tab notice); T107 web robustness; T108a–h email magic-link login (module, Resend mailer, storage, routes, screens, account↔owner link); T97 PvP e2e tests; T99c PvP rounds load (10×4×3, 0 errors); R03/R04 reviews; D01 TEACHING, D02 README, D03 ACCEPTANCE.
- Late afternoon merges: T110a/b my matches + home "Tiếp tục trận" (contracts 0.9.5, `TC_TRUST_PROXY`); T102 NPC strength after seat spreading (sensible player 57 %, best plan 61 %); T65b experiment events flag; R05 login review; R06 plan for findings #14/#16/#17/#21.
- Night merges (2026-11-30 22:36 → 12-01 01:15): T116 SHA-256 state digest + T108i login hardening (confirm page, browser-bound link, fixed public URL, logout-all; contracts 0.9.6); T65c smarter news player (G4.1 72 %, one win above the band; re-check after T82); T113 Node pinned to 25.0.0; T117/T117b harness speed-up (fast suite ~4 min, `npm run test:slow` for gates, G2 on worker threads 174 s vs 619 s); T111 tuner `--seeds` (no new θ); R07 + T118/T118b all 17 accessibility fixes; R08 audit + T119 safer merge script, T120 draft safety, T121 temp-dir experiment output, T122 indexes + batched ledger, T123 report/ERP truthfulness, T125 auth cleanup; D04 docs refresh.
- Early-morning merges (2026-12-01): T82 week-1 pending GT orders (G2.5 fixed, G2.4 25.21 %); T126 server routes split into modules (app.ts 749 -> 295 lines); T124 content validation (contracts 0.9.7); T65d G4 re-measure (78 %).
- User decisions: NPCs spread over seats; PostgreSQL via `pg`; email magic-link login; G4 via a smarter news player; burn GPT's weekly limit until 2026-12-01 (reset card).
- Dev tools: the plan route now needs `TC_DEV_TOOLS=1` or `--dev-tools` (the local `npm run dev -w server` passes it).

## Session 4 results (2026-11-27 night → 11-28 morning)
- **Merged** (local PRs, in order): T73 ledger + replay inputs; T74 harness default v2; T75 logistics rate in content; T00q LF line endings; T76 play-through UI fixes; T77 outlet markup + per-category β (0.5.0); T79 NPC `utility-v1` + `companyHistory` (0.6.0); T57 rebalance (G2 5/6); T58 seasons/events contracts (0.7.0); T64 web news + season strip; T59 events module (+ public `demandDirection`); T81 shared `runRound` (server NPCs pick their own seat); T63 server news projection; T80 NPC strength experiment + annealing tuner; T62 NPCs read news; T60 events wired into the runner; T38a public region/category facts (0.8.0); T78 G2 passes 6/6; T61 calendar + events, G3 passes; T83 events on for new server matches; T38b An Phú public profile; T80b frozen NPC θ; T84 server NPCs default to `utility-v1`; T85 setup map/season-strip layout fix.
- GPT hit its usage limit twice (around 23:59 and 04:00); T59, T78 and T61 were relaunched or finished by the coordinator.
- Seen in the browser at 1280 px: setup facts and fit labels, season strip (3 rows), DMS news panel, report news section.

## Decisions (keep unless the user changes them)
- **Go-live scope (user, 2026-12-01): the full GDD Beta S5** — 52-week matches for both PvE and PvP, 1+7 companies, 20 industries, 3–5 regions, tech shop (S3), S4 channels/risks, sector switching. The 12-week match was only a fast test format. Coordinator estimate 35–50 working days, go-live about **March 2027** (the 2026-11-27 timeline below is superseded). Plan: `docs/PLAN-BETA.md` (D05, being drafted by gpt-6.1-sol).
- **Heavy runs on Modal** (user, 2026-12-01); keep NPC tuning running to completion (user objected when it was stopped).
- Stack: npm workspaces, TypeScript run natively by Node 25 (relative imports must name `.ts`/`.tsx`; a test guards it), zod, vitest, Vite + React, Fastify, `node:sqlite` (PostgreSQL before go-live).
- Design in HTML/CSS mockups, not Figma (Figma seat is view-only); Blender for map art.
- M1 follows GDD §3 free features: generic price index only; per-SKU price, wage change, auto-replenishment shown locked.
- Market behaviour (buyer choice, outlet ordering) is a swappable `MarketModel` behind one seam. Seasons and events are content data applied by the runner, so they work with any model.
  - **Default market model is `logit-v2`** (user's OK after G1, 2026-11-27).
  - **Events are on for new server matches since G3 passed** (2026-11-28).
  - **New server matches use `utility-v1` NPCs** (2026-11-28; the PO asked for harder NPCs; revert T84 to go back).
  - Saves without these config fields replay on `logit-v1` / `rules-v1` / events off. The harness keeps events off and `rules-v1` by default, because G2 is judged that way.
  - Models are TypeScript added by reviewed PR (no runtime loading, no Python bridge).
- A gate in `docs/PLAN-MARKET.md` is not worked on while an earlier gate is red; balance (G2) is always judged with events off.
- NPC strength targets (PO, 2026-11-27, "harder"): sensible player wins 20–40 %, best plan ≤ 60 %, each NPC profile 15–40 %, NPC bankruptcy ≤ 2 %. NPCs see only what a player sees (fairness test in sim-core).
- **Seat crowding (user, 2026-11-30): NPCs prefer seats with fewer companies**, so a seat with a human gets a rival when possible (T87, `utility-v1` only; `rules-v1` picks stay fixed).
- **Go-live storage and login (user, 2026-11-30):** PostgreSQL via the `pg` driver (no ORM; installed as `pg@8.23.1` + `@types/pg@8.23.1` in `server`), and **email magic-link login** (an email-sending service account is needed at deploy).
- **G4 fix direction (user, 2026-11-30): a smarter news-reading player** in the experiment; content (event strength, warning accuracy) is not tuned for G4.
- **PvP (S6, LATER) = N humans + (8 − N) NPCs filling the empty seats; a disconnected human is played by an NPC until they reconnect** (user, 2026-11-27).
  - NPCs keep the same-information rule, so a filled seat is fair.
  - Needed then: one owner per seat (the server now treats `companies[0]` as the only human), a Ready barrier (all humans or the 30 s deadline), `competitors` max 7, lobby and reconnect, and anti-teaming for attack cards.
- **Timeline** (user, 2026-11-27): PvE done this weekend → acceptance + PvP from 2026-11-30 → testing only 2026-12-15 to 12-31 → go live early January 2027. Deploy target: Render (Singapore).
- Research use is a goal: results come from the experiment runner with paired seeds and a manifest; no claim about a real market without calibration (GDD §4.10).

## Known limits and open items
- The SETUP "Đối thủ NPC" card shows 0 rivals: public signals exist only after week 1.
- `EXPAND_OUTLETS` is rejected until outlet acquisition cost is in content.
- HUD stock-days KPI shows 0 until the report carries it.
- G2 max margin has only 0.02 pp headroom (24.98 % vs 25 %). Stronger NPCs or week-1 orders push it over, so revisit the cap together with NPC round 2.
- The pay-week seasons are written as 26 one-week windows in content (no "every N weeks" rule in the schema).
- Wage/rent/logistics debt is stored as payables with `supplierId` 'wages' / 'rent' / 'logistics'.
- Plan simulator checks invariants on the first 3 seeds only.
- Long suites (harness plan-speed, sim-core perf) fail on time when another heavy job shares the CPU; re-run them alone before judging.
- Several test titles start with "ERROR" (misread rule) — cosmetic.
- Open question to the user: move GPT workers from the proxy to the official Codex CLI login (ToS-safer, but the Codex sandbox blocks `node`).
