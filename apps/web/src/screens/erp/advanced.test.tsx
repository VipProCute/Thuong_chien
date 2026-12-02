import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CommandSchema, GetStateResponseSchema, TechOwnerProjectionSchema, fixtureInventoryCase, type Command } from '@tc/contracts'
import { ERP_ADVANCED_COMMANDS, erpAdvancedFormCommand, erpAdvancedProps, type ErpAdvancedCommand } from '../../api/erp-advanced.ts'
import { reduceDraft } from '../../api/draft.ts'
import ErpAdvanced from './advanced.tsx'
import ErpScreen from './index.tsx'
import { erpInput, erpOwnerFixture, erpOwnerSlice, erpScreenProps } from './advanced.fixture.ts'

const commands: ErpAdvancedCommand[] = [
  { type: 'BORROW_LOAN', offerId: 'bank_loan', principalVnd: 9_000_000 },
  { type: 'REPAY_LOAN', loanId: 'loan-own', principalVnd: 1_000_000, interestVnd: 80_000 },
  { type: 'SET_CREDIT_LIMITS', receivableLimitVnd: 51_000_000, payableLimitVnd: 22_000_000 },
  { type: 'PLACE_CREDIT_PO', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 120, paymentTermDays: 14 },
  { type: 'SET_REPLENISHMENT', skuId: 'noodle_cup', minQty: 20, targetQty: 150, maxSpendVnd: 7_000_000 },
]
const render = (input = erpInput()) => renderToStaticMarkup(<ErpAdvanced {...erpAdvancedProps(input)} />)
function commandForm(command: ErpAdvancedCommand) {
  const form = new FormData()
  for (const [key, value] of Object.entries(command)) if (key !== 'type') form.set(key, String(value))
  return form
}
afterEach(({ task }) => {
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name} seed=${fixtureInventoryCase.config.seed} week=10`)
})

describe('ERP advanced contract commands', () => {
  it.each(commands)('builds and sends exact form payload through the shared draft: %j', command => {
    const input = erpInput()
    const before = structuredClone(input.state)
    const payload = erpAdvancedFormCommand(command.type, commandForm(command))
    expect(payload).toEqual(CommandSchema.parse(command))
    expect(erpAdvancedProps(input).onCommand(payload)).toBe(true)
    expect(input.draft.add).toHaveBeenCalledExactlyOnceWith(command)
    expect(input.state).toEqual(before)
  })
  it('rejects empty, fractional, overflow, negative and invalid bounds at the form boundary', () => {
    const invalid = [
      { command: commands[0]!, name: 'principalVnd', value: '' },
      { command: commands[0]!, name: 'principalVnd', value: '1.5' },
      { command: commands[0]!, name: 'principalVnd', value: '1000000000001' },
      { command: commands[2]!, name: 'payableLimitVnd', value: '-1' },
      { command: commands[3]!, name: 'qty', value: '1000001' },
      { command: commands[3]!, name: 'paymentTermDays', value: '0' },
      { command: commands[4]!, name: 'targetQty', value: '1' },
    ]
    for (const row of invalid) {
      const form = commandForm(row.command); form.set(row.name, row.value)
      expect(() => erpAdvancedFormCommand(row.command.type, form)).toThrow()
    }
    const repayment = commandForm(commands[1]!); repayment.set('principalVnd', '0'); repayment.set('interestVnd', '0')
    expect(() => erpAdvancedFormCommand('REPAY_LOAN', repayment)).toThrow()
    const input = erpInput(); const p = erpAdvancedProps(input)
    for (const command of [null, { type: 'HIRE', role: 'sales', count: 1 }, { ...commands[0], principalVnd: NaN }, { type: 'SET_ERP_BUDGET', limitVnd: 5 }]) expect(p.onCommand(command)).toBe(false)
    expect(input.draft.add).not.toHaveBeenCalled()
  })
  it('does not invent commands or economics for unavailable ERP policies and assets', () => {
    const input = erpInput(); const html = render(input)
    for (const label of ['Ngân sách phòng ban', 'Chính sách mua hàng tự động', 'Mua tài sản kho', 'Kế hoạch đầu tư', 'Sàn tiền mặt', 'Tự chia ngân sách']) expect(html).toContain(label)
    expect(html.match(/Chưa có lệnh trong hợp đồng/g)).toHaveLength(6)
    expect(html).toContain('Chờ đủ MOQ là quy tắc máy chủ')
    expect(html).toContain('không mua vượt mục tiêu để đủ MOQ')
    expect(html).toContain('Chưa có danh mục đề nghị tài sản công khai')
    expect(input.draft.add).not.toHaveBeenCalled()
  })
  it('preserves mixed draft order and undoes ERP edits using the same store', () => {
    const input = erpInput()
    let store = { commands: [{ type: 'SET_PRICE_INDEX', indexBps: 10500 }] as Command[], history: [] as Command[][], idempotencyKey: 'initial' }
    input.draft.add = vi.fn(command => { store = reduceDraft(store, { type: 'add', command }) })
    input.draft.undo = vi.fn(() => { store = reduceDraft(store, { type: 'undo' }) })
    commands.forEach(command => erpAdvancedProps(input).onCommand(command))
    expect(store.commands).toEqual([{ type: 'SET_PRICE_INDEX', indexBps: 10500 }, ...commands])
    erpAdvancedProps(input).onUndo()
    expect(store.commands).toEqual([{ type: 'SET_PRICE_INDEX', indexBps: 10500 }, ...commands.slice(0, -1)])
  })
  it('enforces the full shared 50-command cap, not only ERP rows', () => {
    const input = erpInput(); input.draft.commands = Array.from({ length: 50 }, () => ({ type: 'HIRE', role: 'sales', count: 1 }))
    expect(erpAdvancedProps(input).onCommand(commands[0])).toBe(false)
    expect(render(input)).toContain('Bản nháp đã đủ 50 lệnh.')
    expect(input.draft.add).not.toHaveBeenCalled()
  })
})

describe('ERP feature gates and owner values', () => {
  it.each([0, 1, 2, 3] as const)('renders only controls enabled by the %i-star owner features', stars => {
    const input = erpInput({ state: erpOwnerFixture(stars) }); const p = erpAdvancedProps(input); const html = render(input)
    for (const spec of ERP_ADVANCED_COMMANDS) {
      const section = html.split(`data-erp-command="${spec.type}"`)[1]!.split('</section>')[0]!
      if (stars >= spec.stars) expect(section).toContain('<form')
      else { expect(section).not.toContain('<form'); expect(section).toContain(`Cần ERP ${spec.stars}★`); expect(section).toContain('aria-describedby=') }
    }
    for (const command of commands) expect(p.onCommand(command)).toBe(stars >= ERP_ADVANCED_COMMANDS.find(row => row.type === command.type)!.stars)
  })
  it.each(['bench', 'suspended'] as const)('keeps owned 3-star ERP locked when %s', mode => {
    const state = erpOwnerFixture(); const product = state.tech!.company.products[0]!
    if (mode === 'bench') product.equipped = false
    else product.suspendedFromWeek = 10
    for (const flag of state.tech!.features) if (flag.feature.startsWith('erp.') && flag.feature !== 'erp.manual') flag.enabled = false
    state.tech = TechOwnerProjectionSchema.parse(state.tech)
    const input = erpInput({ state }); const html = render(input)
    expect(html).not.toContain('<form'); expect(html).toContain('Cần ERP 3★')
    expect(erpAdvancedProps(input).onCommand(commands[0])).toBe(false)
  })
  it('reads current credit, loan and SKU rule values from the owner DTO without changing them', () => {
    const input = erpInput(); const before = structuredClone(input.state); const html = render(input)
    for (const value of ['value="42000000"', 'value="21000000"', 'value="8000000"', 'value="80000"', 'value="17"', 'value="155"', 'value="14"']) expect(html).toContain(value)
    expect(html).toContain('Máy chủ chưa gửi trạng thái ERP')
    expect(html).not.toMatch(/PRIVATE_LENDER_SENTINEL|cohortId|demandOriginId|Viettel|VNPT|MISA/)
    expect(input.state).toEqual(before)
  })
  it('parses a future owner ERP slice and shows real budgets, policies and assets instead of defaults', () => {
    const input = erpInput(); Object.assign(input.state, { erp: erpOwnerSlice })
    const before = structuredClone(input.state); const html = render(input)
    expect(erpAdvancedProps(input).owner).toEqual(erpOwnerSlice)
    for (const value of ['value="65000000"', 'value="12000000"', 'value="23"', 'value="177"', 'value="19000000"', 'value="31000000"', 'value="10000"', 'warehouse-0', '29 tr', '1.700', 'warehouse-offer', 'value="77"']) expect(html).toContain(value)
    expect(html).not.toContain('Máy chủ chưa gửi trạng thái ERP')
    expect(input.state).toEqual(before)
  })
  it('rejects a foreign or malformed ERP slice instead of showing private values', () => {
    for (const slice of [{ ...erpOwnerSlice, companyId: 'rival' }, { companyId: 'company_player', policies: { autoPo: { enabled: true } } }]) {
      const input = erpInput(); Object.assign(input.state, { erp: slice }); const p = erpAdvancedProps(input)
      expect(p.owner).toBeNull(); expect(p.error).toContain('không hợp lệ')
      expect(p.onCommand(commands[0])).toBe(false)
    }
  })
  it('uses the matching server preview, including zeros, without applying economics locally', () => {
    const input = erpInput(); const preview = structuredClone(input.state)
    preview.company.cash = 0; preview.finance!.creditLimits = { receivableLimitVnd: 0, payableLimitVnd: 0 }
    input.sync.preview = preview
    expect(erpAdvancedProps(input).state.company.cash).toBe(0)
    expect(render(input).match(/<input[^>]*name="receivableLimitVnd"[^>]*>/)?.[0]).toContain('value="0"')
    expect(input.state.finance!.creditLimits!.receivableLimitVnd).toBe(42_000_000)
  })
  it('distinguishes unavailable offers, absent finance, paid loans, empty SKU and missing credit suppliers', () => {
    const input = erpInput(); input.content = { ...input.content, finance: { loanOffers: [], supplierCreditTerms: [] } }
    input.state.finance!.loans = []; input.state.company.categoryId = null
    let html = render(input)
    for (const value of ['Khoản vay chưa khả dụng', 'Không có khoản vay còn dư nợ', 'Chưa có nguồn cung trả chậm', 'Chưa có SKU trong ngành này']) expect(html).toContain(value)
    delete input.state.finance; html = render(input)
    expect(html).toContain('Máy chủ chưa gửi sổ vay của bạn')
    expect(html).toContain('0 là mặc định nhập lệnh, không phải hạn mức hiện tại')
  })
})

describe('ERP draft states and screen integration', () => {
  it.each(['pending', 'error', 'ready', 'locked', 'report'] as const)('blocks edits in %s and only allows undo for retryable errors', mode => {
    const input = erpInput(); input.draft.commands = [...commands]
    if (mode === 'pending') input.sync.pending = true
    if (mode === 'error') input.sync.error = 'Mất kết nối ERP'
    if (mode === 'ready') input.sync.lockedReason = 'Đã Sẵn sàng'
    if (mode === 'locked' || mode === 'report') { input.state.phase = mode === 'locked' ? 'LOCKED' : 'REPORT'; input.state.phaseDeadline = null }
    const p = erpAdvancedProps(input)
    commands.forEach(command => expect(p.onCommand(command)).toBe(false))
    p.onUndo(); expect(input.draft.undo).toHaveBeenCalledTimes(mode === 'error' ? 1 : 0)
    const html = render(input)
    expect(html).toContain(mode === 'pending' ? 'aria-busy="true"' : mode === 'error' ? 'Mất kết nối ERP' : mode === 'ready' ? 'Đã Sẵn sàng' : 'đã hết pha chuẩn bị')
    expect(input.draft.add).not.toHaveBeenCalled()
    if (mode === 'error') { p.onRetry(); expect(input.sync.onRetry).toHaveBeenCalledOnce() }
  })
  it('blocks a ready PvP owner even if no lock reason was passed', () => {
    const input = erpInput()
    input.state.room = { matchId: input.state.matchId, status: 'ACTIVE', isHost: false, seats: [{ name: 'Owner', you: true, ready: true, connected: true }] }
    expect(erpAdvancedProps(input).onCommand(commands[0])).toBe(false)
    expect(render(input)).toContain('Đã Sẵn sàng')
  })
  it.each(['company', 'round', 'match', 'version', 'phase'])('rejects preview scope mismatch: %s', field => {
    const input = erpInput(); const preview = structuredClone(input.state)
    if (field === 'company') preview.company.id = 'rival'
    if (field === 'round') preview.round++
    if (field === 'match') preview.matchId = 'other-match'
    if (field === 'version') preview.version = 0
    if (field === 'phase') preview.phase = 'REPORT'
    input.sync.preview = preview
    const p = erpAdvancedProps(input)
    expect(p.error).toContain('đã cũ'); expect(p.state).toBe(input.state); expect(p.onCommand(commands[0])).toBe(false)
  })
  it('shows each ERP server rejection inline and filters other screens without dropping draft rows', () => {
    const input = erpInput(); input.draft.commands = [...commands]
    input.sync.rejected = commands.map(command => ({ command, reason: `Từ chối ${command.type}` }))
    input.sync.rejected.push({ command: { type: 'HIRE', role: 'sales', count: 1 }, reason: 'OTHER SCREEN SENTINEL' })
    const p = erpAdvancedProps(input); const html = render(input)
    expect(p.drafts).toHaveLength(5); expect(p.rejections).toHaveLength(5)
    expect(html.match(/role="alert"/g)).toHaveLength(5)
    for (const command of commands) expect(html).toContain(`Từ chối ${command.type}`)
    expect(html).not.toContain('OTHER SCREEN SENTINEL')
    expect(input.draft.commands).toEqual(commands)
  })
  it('mounts advanced controls only for tech-enabled matches and stays safely locked until shell wiring arrives', () => {
    const p = erpScreenProps()
    let html = renderToStaticMarkup(<ErpScreen {...p} />)
    expect(html).toContain('ERP nâng cao · 1–3★')
    expect(html).toContain('Chưa kết nối kiểm tra nháp ERP nâng cao')
    html = renderToStaticMarkup(<ErpScreen {...p} erpAdvancedSync={erpInput().sync} />)
    expect(html).not.toContain('Chưa kết nối kiểm tra nháp ERP nâng cao')
    delete p.view.state.tech; delete p.view.state.finance
    p.view = GetStateResponseSchema.parse(p.view)
    html = renderToStaticMarkup(<ErpScreen {...p} />)
    expect(html).not.toContain('ERP nâng cao'); expect(html).not.toContain('data-erp-command')
    expect(html).toContain('Quy tắc bổ sung hàng (tự động)'); expect(html).toContain('Cần ERP 3★'); expect(html).toContain('Soạn PO')
    expect(p.draft.add).not.toHaveBeenCalled()
  })
})
