import type { ResearchHistoryRow, ResearchOwnerView, TechContent, TechOwnedProduct } from '@tc/contracts'

export type HistoryWindow = ResearchOwnerView['windowWeeks']
export type DataPanel = 'history' | 'forecast' | 'diagnoses' | 'roi'
export type ConfidenceLevel = 0 | 1 | 2 | 3
export type DiagnosisTarget = 'channels' | 'delivery'
export type PanelState = { status: 'ready' | 'loading' | 'error'; error?: string }

// shortcut: owner DTOs carry no BI/forecast/ROI results; live panels stay unavailable until projections exist.
export interface Diagnosis {
  id: string
  title: string
  confidence: ConfidenceLevel
  coverage: string
  explanation: string
  evidence: string
  action?: { label: string; target: DiagnosisTarget }
}
export interface ForecastPoint {
  round: ResearchHistoryRow['round']
  packsSold: ResearchHistoryRow['sectors'][number]['packsSold']
  lowerPacks: number
  upperPacks: number
}
export interface ForecastView extends PanelState {
  observedWeeks: number
  points: ForecastPoint[]
  vendorNotice?: { title: string; text: string }
}
export interface RoiRow {
  productId: TechOwnedProduct['productId']
  paidVnd: number
  weeklyFeeVnd: number
  benefit: string
  confidence: ConfidenceLevel | null
  result: { kind: 'estimate'; weeks: number } | { kind: 'unmeasurable' } | { kind: 'unmeasured' }
    | { kind: 'waiting'; observedWeeks: number }
}
export interface DataPanelsProps {
  app?: 'DMS' | 'ERP' | 'HRMS'
  week: number
  weeksTotal: number
  companyId: ResearchOwnerView['companyId']
  content: TechContent
  products: TechOwnedProduct[]
  selectedWindow: HistoryWindow
  history: ResearchOwnerView | null
  previousWeek: ResearchHistoryRow | null
  historyState: PanelState
  live?: {
    windowWeeks: HistoryWindow
    throughRound: number
    diagnosisLevel: number
    forecastReductionBps: number | null
    vendorEffects: Array<{ name: string; reductionBps: number }>
  }
  basic?: { demandPacks: number; activeCompetitors: number; priceRange: string }
  summary?: { averagePacks: number; averagePeriod: string; variationPercent: number; variationPeriod: string; stockouts: number; stockoutPeriod: string }
  forecast: ForecastView
  diagnoses: PanelState & { rows: Diagnosis[] }
  roi: PanelState & { rows: RoiRow[]; note?: string }
  onWindowChange: (window: HistoryWindow) => void
  onRetry: (panel: DataPanel) => void
  onOpenShop?: () => void
  onDiagnosisAction?: (action: { diagnosisId: string; target: DiagnosisTarget }) => void
  onAnalyze?: () => void
  onOpenEffects?: () => void
  onHistoryTableToggle?: (open: boolean) => void
}
