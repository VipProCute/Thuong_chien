import type { MatchWeeks, OwnerMatchState } from '@tc/contracts'

export const matchWeeks = (state: Pick<OwnerMatchState, 'weeks' | 'room'>): MatchWeeks => state.weeks ?? state.room?.weeks ?? 12
