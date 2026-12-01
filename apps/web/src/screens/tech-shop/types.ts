import type { ReactNode } from 'react'
import type { TechCommand, TechContent, TechOwnerProjection, TechOwnedProduct, TechShopState } from '@tc/contracts'

export type Buy = Extract<TechCommand, { type: 'BUY_OFFER' }>
export type ProductId = TechOwnedProduct['productId']
export type DirectBuy = Extract<TechCommand, { type: 'BUY_DIRECT_ACTIVE' }>
export type PricedOffer = Exclude<TechShopState['offers'][number], { status: 'EMPTY' }>
export type TechShopView = 'shop' | 'bench' | 'effects'

// The owner DTO has no observed impact/ROI projection yet; the wiring owner supplies these, never fabricated estimates.
export interface TechEstimate {
  status: 'ready' | 'loading' | 'error'
  error?: string
  historyWeeks: number
  impacts: Array<{ app: 'DMS' | 'ERP' | 'HRMS'; from?: string; to: string; note: string }>
  baseline?: { label: string; valueVnd: number }
  directSavingVnd: number
  upkeepVnd: number
  netSavingVnd: number
  paybackWeeks: number | null
  upgrade?: { priceVnd: number; netSavingVnd: number; paybackWeeks: number | null }
}
export interface TechShopProps {
  owner: TechOwnerProjection | null
  content: TechContent
  cash: number
  /** Server-projected balance and ordered ledger replace the standalone purchase-only preview. */
  draftCash?: number
  draftLedger?: ReactNode
  week: number
  weeksTotal: number
  draftPurchases: Buy[]
  draftDirectPurchases?: DirectBuy[]
  draftOffers?: PricedOffer[]
  weeklyFeeVnd?: number
  estimates?: Partial<Record<ProductId, TechEstimate>>
  actionErrors?: Record<string, string | undefined>
  pendingAction?: string | null
  lockedReason?: string
  notice?: { title: string; text: string; undoOfferId?: string }
  initialView?: TechShopView
  initialProductId?: ProductId
  loading?: boolean
  error?: string | null
  onRetry: () => void
  onBack: () => void
  onBuy: (command: Buy) => void
  onUndoPurchase: (offerId: string) => void
  onUndoDirectPurchase: (productId: ProductId) => void
  onBuyDirect: (command: DirectBuy) => void
  onReroll: () => void
  onLock: (locked: boolean) => void
  onFocus: (productId: ProductId | null) => void
  onEquip: (productId: ProductId) => void
  onUnequip: (productId: ProductId) => void
  onSell: (productId: ProductId) => void
  onSwap: (productId: ProductId, sellReplaced: boolean) => void
  onUpgradeCapacity: () => void
  onPayArrears: (productId: ProductId) => void
  onRetryEstimate: (productId: ProductId) => void
}
