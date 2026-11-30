import type { Command } from '@tc/contracts'

// The caller recomputes connected from the lease inside the lock transaction.
export type SeatState = { companyId: string; connected: boolean; ready: boolean; draft: Command[] | null; lastSeenAt: number }

export const LEASE_MS = 10_000

export function isConnected(lastSeenAt: number, now: number): boolean {
  return now - lastSeenAt < LEASE_MS
}

export function shouldResolve(seats: SeatState[], deadline: number, now: number): boolean {
  return now >= deadline || (seats.some(seat => seat.connected && seat.ready) && seats.every(seat => !seat.connected || seat.ready))
}

export function controllerFor(seat: SeatState, _now: number, _deadline: number): 'HUMAN' | 'NPC' {
  return seat.ready || seat.connected ? 'HUMAN' : 'NPC'
}

export function lockedInputs(seats: SeatState[], now: number, deadline: number): { humans: Map<string, Command[]>; npcCompanyIds: string[] } {
  const humans = new Map<string, Command[]>(), npcCompanyIds: string[] = []
  for (const seat of [...seats].sort((a, b) => a.companyId < b.companyId ? -1 : a.companyId > b.companyId ? 1 : 0)) {
    if (controllerFor(seat, now, deadline) === 'HUMAN') humans.set(seat.companyId, seat.draft ?? [])
    else npcCompanyIds.push(seat.companyId)
  }
  return { humans, npcCompanyIds }
}

export function shouldAdvanceReport(acks: { companyId: string; acked: boolean; connected: boolean }[], reportDeadline: number, now: number): boolean {
  return now >= reportDeadline || (acks.some(seat => seat.connected) && acks.every(seat => !seat.connected || seat.acked))
}
