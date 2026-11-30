# T88 — PvP contracts 0.9.0 (coordinator-approved schema)

Owner paths (touch nothing else): `packages/contracts/src/**`, `packages/contracts/test/**`, `packages/contracts/package.json` (version only), `docs/contracts.md`.
No dependencies. Ponytail **full**. Plan context: `docs/PLAN-PVP.md` ("Contracts and replay"). Other workers are editing sim-core and content right now: do not touch them.

## Coordinator decisions (do exactly this, nothing more)
- **No owner/controller fields in simulation state.** Human seats stay `profile: 'PLAYER'`; who owns which seat lives only in the server's room table (later task). `CompanySchema` does not change.
- `state.ts`: `MatchConfigSchema.mode` becomes `z.enum(['STANDARD_PVE', 'PVP'])` (still required). `MatchStateSchema.companies` max 4 → 8.
- `api.ts` `OwnerMatchStateSchema.competitors` and `report.ts` `WeeklyReportSchema.competitors`: max 3 → 7.
- New in `api.ts` (all `z.strictObject`, exported with their `z.infer` types, re-exported from `index.ts` the same way existing schemas are):
  - `InviteCodeSchema = z.string().regex(/^[A-HJ-NP-Z2-9]{8}$/)` (8 chars, no 0/O/1/I).
  - `DisplayNameSchema = z.string().trim().min(1).max(40)`.
  - `RoomStatusSchema = z.enum(['LOBBY', 'SETUP', 'ACTIVE', 'FINISHED'])`.
  - `RoomSeatViewSchema = { name: DisplayNameSchema, ready: z.boolean(), connected: z.boolean(), you: z.boolean() }`.
  - `RoomViewSchema = { matchId: MatchIdSchema, status: RoomStatusSchema, isHost: z.boolean(), seats: z.array(RoomSeatViewSchema).min(1).max(8), inviteCode: InviteCodeSchema.optional(), reportDeadline: <the same epoch-ms number schema phaseDeadline uses, non-null>.optional() }` with a `superRefine`: exactly one seat has `you: true`; `inviteCode` present only when `isHost`.
  - `CreateRoomRequestSchema = { contentVersion: ContentVersionSchema, displayName: DisplayNameSchema }`; `JoinRoomRequestSchema = { inviteCode: InviteCodeSchema, displayName: DisplayNameSchema }`; `RoomResponseSchema = { room: RoomViewSchema }`.
  - `ReportAckRequestSchema = { round: RoundSchema }`.
  - `OwnerMatchStateSchema` gains `room: RoomViewSchema.optional()` (PvP only; absent for PvE).
- `CreateMatchRequestSchema` stays PvE-only (unchanged). Setup confirm in PvP reuses `StartMatchRequestSchema`.
- `package.json` version 0.8.0 → **0.9.0**. `docs/contracts.md`: add a short "0.9.0 PvP" section listing the above and the rule "room/owner data never enters MatchState or hashes".

## Tests (in `packages/contracts/test/schemas.test.ts` or a new `pvp.test.ts`)
- Old fixtures (`fixtures.ts`, PvE config, 4-company state, 3-competitor projection/report) parse unchanged.
- 8 companies / 7 competitors accepted; 9 / 8 rejected; mode `PVP` accepted, `COOP` rejected.
- `RoomViewSchema`: rejects zero or two `you` seats, rejects `inviteCode` when `isHost` is false, rejects 9 seats, rejects unknown keys; invite code rejects `O`, `0`, lowercase, 7 chars.
- `DisplayNameSchema` trims, rejects empty and 41 chars.

## Acceptance (run, paste summary lines)
- `npm test -w packages/contracts`
- `npm run typecheck -w packages/contracts`
- `npm test -w server` and `npm test -w apps/web` — must still pass (they consume contracts). If one fails because of a hard-coded max or version, list it in "Requests", do not edit those packages.

Do not commit. Final report in the AGENTS.md shape.
