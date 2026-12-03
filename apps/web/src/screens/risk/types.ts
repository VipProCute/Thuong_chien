import type { MarketEvent, RiskCommand, RiskContent, RiskOwnerProjection } from '@tc/contracts'

export type RiskCard = RiskContent['cards'][number]
export type CardId = RiskCard['id']
export type RiskView = 'cards' | 'incidents' | 'insurance' | 'report'
export type PlayCard = Extract<RiskCommand, { type: 'PLAY_DISRUPTION_CARD' }>
export type PublicTarget = RiskOwnerProjection['targets'][number]

// The owner DTO lacks these display fields; the wiring owner supplies observed values, never inferred private data.
export interface RiskTargetOptions {
  targets: PublicTarget[]
  hiddenCount: number
}
export interface RiskCompanyLabel {
  name: string
  kind?: 'NPC' | 'người chơi'
  overlap?: 'Thấp' | 'Vừa' | 'Cao'
  rank?: number
}
export interface RiskIncidentDetail {
  description?: string
  lostRevenueVnd?: number
  recovery?: Array<{ day: number; state: 'down' | 'saved' | 'up'; label: string }>
  calculation?: Array<{ label: string; value: string }>
}
export interface RiskScreenProps {
  owner: RiskOwnerProjection | null
  content: RiskContent
  week?: number
  openingCashVnd: number
  draftCashVnd: number
  ownDefenseBand?: PublicTarget['defenseBand']
  targetOptions: Partial<Record<CardId, RiskTargetOptions>>
  companies: Record<string, RiskCompanyLabel>
  regionNames: Record<string, string>
  locationNames?: Record<string, string>
  incidentDetails?: Record<string, RiskIncidentDetail>
  rejectedClaims?: Array<{ incidentId: string; reason: string }>
  marketEvents?: Array<{ event: Pick<MarketEvent, 'id' | 'name' | 'newsText'>; fromRound: number; throughRound: number }>
  draftCard?: PlayCard | null
  draftInsuranceEnabled?: boolean
  peaceAllowed: boolean
  peaceLockedReason?: string
  lockedReason?: string
  pending?: boolean
  loading?: boolean
  error?: string | null
  targetsStatus?: Partial<Record<CardId, { loading?: boolean; error?: string }>>
  actionError?: string | null
  insuranceError?: string | null
  initialView?: RiskView
  initialCardId?: CardId
  onCommand: (command: RiskCommand) => void
  onUndoCard: () => void
  onPeaceChange: (peace: RiskOwnerProjection['settings']['peace']) => void
  onRetry: () => void
  onRetryTargets: (cardId: CardId) => void
  onViewDraft: () => void
  onOpenTech?: () => void
  onOpenChannels?: () => void
  onBack: () => void
}
