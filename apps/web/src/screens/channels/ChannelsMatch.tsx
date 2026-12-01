import { useState } from 'react'
import type { OwnerMatchState, PutDraftResponse } from '@tc/contracts'
import { ErrorState } from '@tc/ui'
import type { PublicContent } from '../types.ts'
import type { useDraft } from '../../api/draft.ts'
import { channelsProps } from '../../api/channels.ts'
import Channels from './index.tsx'
import type { ChannelsProps } from './types.ts'

type Props = {
  state: OwnerMatchState; preview: OwnerMatchState | null; content: PublicContent
  draft: Pick<ReturnType<typeof useDraft>, 'commands' | 'add' | 'remove' | 'undo' | 'canUndo'>
  rejected: PutDraftResponse['rejected']; pending: boolean; error: string | null; lockedReason?: string
  mode: 'dms' | 'erp'; onViewChange: (mode: 'dms' | 'erp') => void
  onRetry: () => void; onBack: () => void; onOpenTech: () => void
}
export default function ChannelsMatch(p: Props) {
  const [siteId, setSiteId] = useState<string | null>(null)
  const [rent, setRent] = useState(0)
  const [skuId, setSkuId] = useState<string | null>(null)
  const [kind, setKind] = useState<ChannelsProps['priceKind']>('MARKETPLACE')
  if (!p.state.channels) return null
  if (!p.content.channels) return <div className="tc-page"><ErrorState title="Không tải được danh mục kênh bán" text="Thiếu danh mục công khai. Tải lại để thử lại." onRetry={p.onRetry} /></div>
  const products = p.content.skus.filter(sku => sku.categoryId === p.state.company.categoryId)
  const props = channelsProps({ ...p, controls: {
    selectedSiteId: siteId, rentVnd: rent, selectedSkuId: products.some(sku => sku.id === skuId) ? skuId : products[0]?.id ?? null,
    priceKind: kind, view: p.mode, onViewChange: p.onViewChange,
    onSelectSite: id => { setSiteId(id); setRent(p.content.channels!.retailSites.find(site => site.id === id)?.weeklyRentVnd ?? 0) },
    onRentChange: setRent, onSelectSku: setSkuId, onPriceKindChange: setKind,
    onOpenRegions: p.onBack, onOpenTechShop: p.onOpenTech,
  } })
  return <div className="tc-page"><button type="button" className="tc-btn tc-btn--ghost" onClick={p.onBack}>Về {p.mode.toUpperCase()} · Điều hành</button><Channels {...props} /></div>
}
