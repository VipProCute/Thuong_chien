# T92a — PvP Ready barrier policy (pure server module, not wired yet)

Owner paths (touch nothing else): new `server/src/pvp-barrier.ts`, new `server/test/pvp-barrier.test.ts`.
Do NOT touch `server/src/app.ts` or `rooms.ts` (uncommitted work of another task), packages, web. No dependencies. Ponytail **full**.

## Read first
`docs/PLAN-PVP.md` "Target flow" 3–5 and "Server" bullets; `docs/reviews/security-server-pvp.md` findings F06–F08 and top-5 item 4; `server/src/app.ts` (read only: how PvE Ready, deadline (`lazyFinish`) and idempotency work today).

## Build: pure functions, all time passed in (`now: number`), no DB, no clock
```ts
export type SeatState = { companyId: string; connected: boolean; ready: boolean; draft: Command[] | null; lastSeenAt: number }
export const LEASE_MS = 10_000
export function isConnected(lastSeenAt: number, now: number): boolean            // now - lastSeenAt < LEASE_MS
export function shouldResolve(seats: SeatState[], deadline: number, now: number): boolean
// true when now >= deadline, or every connected seat is ready and at least one seat is connected-and-ready
export function controllerFor(seat: SeatState, now: number, deadline: number): 'HUMAN' | 'NPC'
// ready -> HUMAN (a committed draft stays committed even if the seat disconnects, user default #1)
// not ready & connected at resolve time -> HUMAN with its last saved draft (or [])
// not ready & disconnected -> NPC
export function lockedInputs(seats: SeatState[], now: number, deadline: number): { humans: Map<string, Command[]>; npcCompanyIds: string[] }
export function shouldAdvanceReport(acks: { companyId: string; acked: boolean; connected: boolean }[], reportDeadline: number, now: number): boolean
// all connected acked, or now >= reportDeadline; a room with nobody connected advances only at the deadline
```
`Command` comes from `@tc/contracts`. Keep each function a few lines; one-line why comments only.

## Tests (`server/test/pvp-barrier.test.ts`, vitest, no Fastify needed)
- lease boundary: 9 999 ms connected, 10 000 ms not.
- resolve: all connected ready → true before deadline; one connected unready → false until deadline; at deadline → true; nobody connected → only at deadline.
- controller: ready+disconnected → HUMAN with its draft; unready+connected → HUMAN with last draft or []; unready+disconnected → NPC.
- `lockedInputs` is deterministic and sorted by company id; never includes a seat in both maps.
- report advance: all connected acked → true; one connected not acked → false until deadline; disconnected seats do not block.

## Acceptance (run, paste summary lines)
- `npx vitest run test/pvp-barrier.test.ts` inside `server`
- `npm run typecheck -w server` (if it fails only in files you do not own, say so)
Do not commit. Final report in the AGENTS.md shape.
