import type { Command } from './commands.ts'
import type { Content } from './content.ts'
import type { CompanyId } from './ids.ts'
import type { LedgerEntry } from './ledger.ts'
import type { WeeklyReport } from './report.ts'
import type { MatchConfig, MatchState } from './state.ts'

export type ValidatedCommand = { companyId: CompanyId; command: Command }
export type RejectedCommand = { command: Command; reason: string }
export type CommandValidationResult = { accepted: ValidatedCommand[]; rejected: RejectedCommand[] }
export type RoundResult = { state: MatchState; report: WeeklyReport; /** One per PLAYER company (PvP); engines without it imply [report]. */ reports?: WeeklyReport[]; ledger: LedgerEntry[]; stateHash: string }
export type ResolveWeek = (state: MatchState, commands: ValidatedCommand[], config: MatchConfig, content: Content) => RoundResult
// config (optional): event supply modifiers change the PO cost the validator reserves; omitted = no modifiers.
export type ValidateCommands = (state: MatchState, companyId: CompanyId, commands: Command[], content: Content, config?: MatchConfig) => CommandValidationResult
export interface Rng { nextU32(): number; nextInt(maxExclusive: number): number }

// sim-core owns the stable seedFor(matchSeed, stream, week) mixer; named streams isolate market, NPC and tie-break draws.
export type SeedFor = (matchSeed: number, stream: string, week: number) => number
