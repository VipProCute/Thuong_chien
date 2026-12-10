import { TechCommandSchema, type OwnerMatchState, type PutDraftResponse, type TechCommand, type TechContent } from '@tc/contracts'
import { TechDraftCash, type TechShopProps } from '../screens/tech-shop/index.tsx'
import { matchWeeks } from '../shell/duration.ts'
import type { useDraft } from './draft.ts'

export function techActionKey(command: TechCommand): string {
  switch (command.type) {
    case 'BUY_OFFER': return command.offerId
    case 'BUY_DIRECT_ACTIVE': return `direct:${command.productId}`
    case 'REROLL_SHOP': return 'reroll'
    case 'LOCK_SHOP': return 'lock'
    case 'SET_TECH_FOCUS': return 'focus'
    case 'EQUIP_TECH': return `equip:${command.productId}`
    case 'UNEQUIP_TECH': return `unequip:${command.productId}`
    case 'SELL_TECH': return `sell:${command.productId}`
    case 'UPGRADE_IT_CAPACITY': return 'capacity'
    case 'PAY_TECH_ARREARS': return `arrears:${command.productId}`
  }
}

function commandLabel(command: TechCommand, content: TechContent): string {
  const name = 'productId' in command ? content.products.find(product => product.id === command.productId)?.publicName ?? 'công nghệ' : ''
  switch (command.type) {
    case 'BUY_OFFER': return 'Mua / nâng cấp theo ô cửa hàng'
    case 'BUY_DIRECT_ACTIVE': return `Mua trực tiếp ${name}`
    case 'REROLL_SHOP': return 'Thuê tư vấn tìm giải pháp'
    case 'LOCK_SHOP': return command.locked ? 'Khóa cửa hàng' : 'Bỏ khóa cửa hàng'
    case 'SET_TECH_FOCUS': return command.productId ? `Nhắm nâng cấp ${name}` : 'Bỏ nhắm nâng cấp'
    case 'EQUIP_TECH': return `Trang bị / đổi nhà cung cấp ${name}${command.sellReplaced ? ', bán bản cũ' : ''}`
    case 'UNEQUIP_TECH': return `Tháo ${name}`
    case 'SELL_TECH': return `Bán ${name}`
    case 'UPGRADE_IT_CAPACITY': return 'Nâng cấp năng lực CNTT'
    case 'PAY_TECH_ARREARS': return `Trả phí quá hạn ${name}`
  }
}

type AdapterInput = {
  state: OwnerMatchState
  preview: OwnerMatchState | null
  content: TechContent
  draft: Pick<ReturnType<typeof useDraft>, 'commands' | 'add' | 'remove' | 'undo' | 'canUndo'>
  rejected: PutDraftResponse['rejected']
  pending: boolean
  error: string | null
  lockedReason?: string
  onRetry: () => void
  onBack: () => void
}

export function techShopProps({ state, preview, content, draft, rejected, pending, error, lockedReason, onRetry, onBack }: AdapterInput): TechShopProps {
  const actionErrors: Record<string, string> = {}
  for (const rejection of rejected) {
    const parsed = TechCommandSchema.safeParse(rejection.command)
    if (!parsed.success) continue
    actionErrors[techActionKey(parsed.data)] = rejection.reason
    if (parsed.data.type === 'EQUIP_TECH') actionErrors[`swap:${parsed.data.productId}`] = rejection.reason
  }
  const disabled = pending || Boolean(lockedReason)
  const add = (command: TechCommand) => { if (!disabled && !error) draft.add(command) }
  const remove = (index: number) => { if (!disabled) draft.remove(index) }
  const removeLast = (type: 'BUY_OFFER' | 'BUY_DIRECT_ACTIVE', id: string) => {
    const index = draft.commands.findLastIndex(command => command.type === type && (command.type === 'BUY_OFFER' ? command.offerId === id : command.productId === id))
    if (index >= 0) remove(index)
  }
  const rows = draft.commands.flatMap((command, index) => {
    const parsed = TechCommandSchema.safeParse(command)
    return parsed.success ? [{ command: parsed.data, index }] : []
  })
  return {
    owner: preview?.tech ?? state.tech ?? null, content, cash: state.company.cash,
    draftCash: preview?.company.cash, week: state.round, weeksTotal: matchWeeks(state),
    draftPurchases: [], actionErrors,
    pendingAction: pending ? 'preview' : null,
    lockedReason: lockedReason || (error ? 'Bản nháp chưa được xác thực' : undefined),
    notice: error ? { title: 'Bản nháp chưa được xác thực', text: error } : undefined,
    draftLedger: <div className="tc-card__body tc-stack">
      <p className="tc-card__sub">Máy chủ kiểm tra các lệnh theo thứ tự. Bỏ một lệnh sẽ kiểm tra lại các lệnh sau; chỉ bấm Sẵn sàng khi không còn lệnh bị từ chối.</p>
      {pending && <p role="status">Đang kiểm tra bản nháp và tiền mặt…</p>}
      {error && <div className="tc-notice tc-notice--danger" role="alert">{error}<button type="button" className="tc-btn" onClick={onRetry}>Tải lại và thử lại</button></div>}
      {!rows.length && <p>Chưa có giao dịch nháp.</p>}
      <ol className="tc-draft">{rows.map(({ command, index }) => <li className="tc-draft__item" key={index}>
        <span>{commandLabel(command, content)}</span>
        <button type="button" className="tc-btn tc-btn--ghost" disabled={disabled} onClick={() => remove(index)} aria-label={`Bỏ lệnh ${index + 1}: ${commandLabel(command, content)}`}>Hoàn tác lệnh</button>
      </li>)}</ol>
      {/* The response has no command indices, so duplicate actions cannot be attributed to individual rows. */}
      {rejected.map((rejection, index) => {
        const parsed = TechCommandSchema.safeParse(rejection.command)
        return parsed.success ? <div className="tc-tech-rejection tc-notice tc-notice--danger" role="alert" key={index}>{commandLabel(parsed.data, content)}: {rejection.reason}</div> : null
      })}
      <button type="button" className="tc-btn" disabled={disabled || !draft.canUndo} onClick={() => { if (!disabled) draft.undo() }}>Hoàn tác thay đổi cuối</button>
      <TechDraftCash cash={state.company.cash} draftCash={preview?.company.cash} />
    </div>,
    onRetry, onBack, onBuy: add, onBuyDirect: add,
    onUndoPurchase: id => removeLast('BUY_OFFER', id),
    onUndoDirectPurchase: id => removeLast('BUY_DIRECT_ACTIVE', id),
    onReroll: () => add({ type: 'REROLL_SHOP' }),
    onLock: locked => add({ type: 'LOCK_SHOP', locked }),
    onFocus: productId => add({ type: 'SET_TECH_FOCUS', productId }),
    onEquip: productId => add({ type: 'EQUIP_TECH', productId, sellReplaced: false }),
    onUnequip: productId => add({ type: 'UNEQUIP_TECH', productId }),
    onSell: productId => add({ type: 'SELL_TECH', productId }),
    onSwap: (productId, sellReplaced) => add({ type: 'EQUIP_TECH', productId, sellReplaced }),
    onUpgradeCapacity: () => add({ type: 'UPGRADE_IT_CAPACITY' }),
    onPayArrears: productId => add({ type: 'PAY_TECH_ARREARS', productId }),
    // shortcut: no observed-impact endpoint exists; keep the component's honest unavailable estimate state.
    onRetryEstimate: onRetry,
  }
}
