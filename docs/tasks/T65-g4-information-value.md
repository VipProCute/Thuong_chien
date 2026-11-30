# T65 — G4 "information has value" experiment + parameter sources

Owner paths (touch nothing else): new `packages/test-harness/src/experiments/g4-information.ts`, new `packages/test-harness/test/g4-information.test.ts`, `docs/model/logit-v2.md` (parameter table section only), `docs/PLAN-MARKET.md` (G4 status row only).
Do NOT touch sim-core, content, contracts, server, web, other experiments, `experiment.ts`/`match.ts` (if you need a helper from them, import it; if you truly need a change there, put it under "Requests"). Other workers are editing sim-core/content right now; your numbers may shift slightly after they merge — that is expected. No dependencies. Ponytail **full**.

## Read first
- `docs/PLAN-MARKET.md` §2 gate **G4** row ("A scripted player that reads warnings beats the same player ignoring them on 55–70 % of paired seeds; GDD §12.5 B-5 (β, demand ±20 % does not move share more than 2×)") and §5 decisions; `docs/ENGINE-INTEGRATION.md`.
- `packages/test-harness/src/experiment.ts` (the `Experiment` shape, arms, paired seeds, manifest) and `src/experiments/g3-events.ts` (closest example: events on, news), `src/experiments/g2-balance.ts`.
- `packages/test-harness/src/match.ts` (how a scripted player plan produces commands each week; what the player can see: owner projection / report `marketNews`, `MARKET_EVENT` alerts — the player may read only what a real player sees, never the hidden schedule).
- GDD §12.5 B-5 (grep `B-5` in `docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md`).

## Build
1. `g4-information.ts`, run with `npm run experiment -w packages/test-harness -- g4-information [--seeds N]`, events **on**, default 50 paired seeds, `logit-v2`:
   - Arm **ignore**: the sensible baseline player used by g2/g3 (same seat, cover, price 100 %).
   - Arm **reads-news**: identical, except each week it reads the public `marketNews` it has (kind `WARNING` and `EVENT`, with `demandDirection`, `regionIds`, `categoryIds`, `weeksLeft`) and, when its own seat is targeted, raises its order cover (UP) or lowers it (DOWN) by a fixed documented step for the affected weeks; MIXED → no change. Keep the rule to a few lines; constants at the top with a one-line why.
   - Check 1 (G4.1): share of paired seeds where reads-news 12-week profit > ignore profit is in **55–70 %** (report the number; also report ties).
   - Check 2 (G4.2, B-5): for β ×0.8/×1.2 and cohort demand ×0.8/×1.2 (use whatever override mechanism the experiment framework already supports for content variants — if none exists, implement the variant by cloning content inside the experiment file, never by editing content), the player's market share moves by **≤ 2×** vs the base on the median seed.
   - Print a summary table like g3 does and write results to `packages/test-harness/results/g4-information/` through the existing runner.
2. Test (`g4-information.test.ts`, fast: 2–3 seeds, 4 weeks): determinism (same seeds ⇒ same rows), the reads-news arm only ever uses information present in the player's own projection/report (assert it never touches the schedule), and that a week with an UP warning for the player's seat raises its order quantity vs the ignore arm.
3. `docs/model/logit-v2.md`: add/complete a "Parameters" table listing every content/market parameter the model reads, with its source (GDD section, `docs/seed-rationale.md` line, or the word "assumption").
4. `docs/PLAN-MARKET.md`: update the G4 row with PASS/FAIL and the numbers.

## Acceptance (run, paste summary lines)
- `npm run experiment -w packages/test-harness -- g4-information --seeds 50`
- `npx vitest run test/g4-information.test.ts` inside `packages/test-harness`
- `npm run typecheck -w packages/test-harness`
If G4.1 falls outside 55–70 %, do not tune content: report the number and what the rule did.
Do not commit. Final report in the AGENTS.md shape.
