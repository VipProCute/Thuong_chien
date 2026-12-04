import { Children, isValidElement, type FormEvent, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CommandSchema, GetStateResponseSchema, TechOwnerProjectionSchema, fixtureInventoryCase, type Command } from '@tc/contracts'
import { ERP_ADVANCED_COMMANDS, erpAdvancedFormCommand, erpAdvancedProps, type ErpAdvancedCommand } from '../../api/erp-advanced.ts'
import { reduceDraft } from '../../api/draft.ts'
import ErpAdvanced, { ErpAdvancedForm, WarehouseAssets } from './advanced.tsx'
import ErpScreen from './index.tsx'
import { erpInput, erpOperationCommands, erpOwnerFixture, erpOwnerSlice, erpScreenProps } from './advanced.fixture.ts'

const commands: ErpAdvancedCommand[] = [
  { type: 'BORROW_LOAN', offerId: 'bank_loan', principalVnd: 9_000_000 },
  { type: 'REPAY_LOAN', loanId: 'loan-own', principalVnd: 1_000_000, interestVnd: 80_000 },
  { type: 'SET_CREDIT_LIMITS', receivableLimitVnd: 51_000_000, payableLimitVnd: 22_000_000 },
  { type: 'PLACE_CREDIT_PO', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 120, paymentTermDays: 14 },
  { type: 'SET_REPLENISHMENT', skuId: 'noodle_cup', minQty: 20, targetQty: 150, maxSpendVnd: 7_000_000 },
  ...erpOperationCommands,
]
const render = (input = erpInput()) => renderToStaticMarkup(<ErpAdvanced {...erpAdvancedProps(input)} />)
function commandForm(command: ErpAdvancedCommand) {
  const form = new FormData()
  for (const [key, value] of Object.entries(command)) {
    if (Array.isArray(value)) for (const row of value) for (const [name, cell] of Object.entries(row)) form.append(name, String(cell))
    else if (key !== 'type') form.set(key, String(value))
  }
  return form
}
afterEach(({ task }) => {
  vi.unstubAllGlobals()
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
  it.each(commands.filter(command => !['BUY_ERP_ASSET', 'SET_ERP_INVESTMENT_PLAN'].includes(command.type)))('submits the actual enabled control to the shared draft: $type', command => {
    const input = erpInput({ state: GetStateResponseSchema.parse({ state: { ...erpOwnerFixture(), erp: erpOwnerSlice } }).state })
    let submit: ((event: FormEvent<HTMLFormElement>) => void) | undefined
    function visit(node: ReactNode) {
      Children.forEach(node, child => {
        if (!isValidElement<{ children?: ReactNode; onSubmit?: typeof submit }>(child)) return
        if (child.type === 'form') submit = child.props.onSubmit
        else visit(child.props.children)
      })
    }
    function Capture() {
      if (command.type === 'SELL_ERP_ASSET' || command.type === 'BUY_ERP_ASSET') throw new Error('Warehouse actions use cards')
      const tree = ErpAdvancedForm({ type: command.type, p: erpAdvancedProps(input) })
      visit(tree)
      return tree
    }
    const html = renderToStaticMarkup(<Capture />)
    const data = commandForm(command)
    for (const name of new Set(data.keys())) expect(html).toContain(`name="${name}"`)
    vi.stubGlobal('FormData', function () { return data })
    const preventDefault = vi.fn()
    expect(submit).toBeTypeOf('function')
    submit!({ preventDefault, currentTarget: {} } as unknown as FormEvent<HTMLFormElement>)
    expect(preventDefault).toHaveBeenCalledOnce()
    expect(input.draft.add).toHaveBeenCalledExactlyOnceWith(command)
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
  it('shows empty asset content without a submit button or invented offer economics', () => {
    const input = erpInput(); const html = render(input)
    expect(html).not.toContain('Chưa có lệnh trong hợp đồng')
    expect(html).toContain('Chưa có gói kho cho khu vực này')
    for (const type of ['SET_ERP_INVESTMENT_PLAN']) {
      const section = html.split(`data-erp-command="${type}"`)[1]!.split('</section>')[0]!
      expect(section).toContain('Chưa có gói trong nội dung trận này')
      expect(section).not.toContain('<button')
      expect(section).not.toContain('name="offerId"')
    }
    expect(html).toContain('Chờ đủ MOQ là quy tắc máy chủ')
    expect(html).toContain('không mua vượt mục tiêu để đủ MOQ')
    expect(html).toContain('Chưa có dữ liệu tài sản kho')
    expect(input.draft.add).not.toHaveBeenCalled()
  })
  it('validates ERP row shapes, duplicate ids and exact bps totals without deciding affordability', () => {
    const invalid = [
      { type: 'SET_ERP_BUDGET', limits: [{ departmentId: 'a', limitVnd: 1 }, { departmentId: 'a', limitVnd: 2 }] },
      { type: 'SET_ERP_BUDGET', limits: [{ departmentId: 'a', limitVnd: -1 }] },
      { type: 'SET_ERP_BUDGET', limits: [{ departmentId: 'a', limitVnd: Number.MAX_SAFE_INTEGER }, { departmentId: 'b', limitVnd: 1 }] },
      { type: 'SIGN_ERP_CONTRACT', skuId: 'noodle_cup', supplierId: 'noodle_supplier', deliveries: [{ placedDay: 64.5, qty: 1, paymentTermDays: 0 }] },
      { type: 'SET_ERP_SOURCE_MIX', skuId: 'noodle_cup', qty: 1, sources: [{ supplierId: 'a', shareBps: 9999, paymentTermDays: 0 }] },
      { type: 'SET_ERP_SOURCE_MIX', skuId: 'noodle_cup', qty: 1, sources: [{ supplierId: 'a', shareBps: 5000, paymentTermDays: 0 }, { supplierId: 'a', shareBps: 5000, paymentTermDays: 0 }] },
      { type: 'SET_ERP_INVESTMENT_PLAN', enabled: true, maxSpendVnd: 0, schedule: [{ offerId: 'a', day: 0 }] },
      { type: 'REFINANCE_ERP_LOAN', loanId: 'loan-own', offerId: 'bank_loan', maxCashContributionVnd: -1 },
      { type: 'SET_ERP_CASH_FLOOR', enabled: true, minimumVnd: 0.5 },
      { type: 'SET_ERP_AUTO_BUDGET', enabled: true, shares: [{ departmentId: 'a', shareBps: 10001 }] },
      { type: 'SET_ERP_AUTO_BUDGET', enabled: false, shares: [{ departmentId: 'a', shareBps: 5000 }, { departmentId: 'a', shareBps: 5000 }] },
    ]
    for (const command of invalid) expect(() => erpAdvancedFormCommand(command.type as ErpAdvancedCommand['type'], commandForm(command as ErpAdvancedCommand))).toThrow()
    const form = commandForm(erpOperationCommands[0]!); form.delete('limitVnd')
    expect(() => erpAdvancedFormCommand('SET_ERP_BUDGET', form)).toThrow()
    const floor = commandForm(erpOperationCommands[6]!); floor.set('enabled', 'on')
    expect(() => erpAdvancedFormCommand('SET_ERP_CASH_FLOOR', floor)).toThrow()
    floor.set('enabled', 'false'); floor.set('minimumVnd', '0')
    expect(erpAdvancedFormCommand('SET_ERP_CASH_FLOOR', floor)).toEqual({ type: 'SET_ERP_CASH_FLOOR', enabled: false, minimumVnd: 0 })
    const input = erpInput(); input.state.company.cash = 0
    const expensive = { type: 'SET_ERP_CASH_FLOOR', enabled: true, minimumVnd: Number.MAX_SAFE_INTEGER } as const
    expect(erpAdvancedProps(input).onCommand(erpAdvancedFormCommand(expensive.type, commandForm(expensive)))).toBe(true)
  })
  it.each(erpOperationCommands)('appends repeated identical ERP actions and undoes only the last: $type', command => {
    const before = [{ type: 'HIRE', role: 'sales', count: 1 }] as Command[]
    let store = { commands: before, history: [] as Command[][], idempotencyKey: 'initial' }
    store = reduceDraft(store, { type: 'add', command })
    store = reduceDraft(store, { type: 'add', command })
    expect(store.commands).toEqual([...before, command, command])
    store = reduceDraft(store, { type: 'undo' })
    expect(store.commands).toEqual([...before, command])
    store = reduceDraft(store, { type: 'undo' })
    expect(store.commands).toEqual(before)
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
  it('S06 unequipped ERP retains PO and supplier debt and shows auto purchasing suspended', () => {
    const p = erpScreenProps()
    const state = p.view.state
    state.tech!.company.products[0]!.equipped = false
    for (const flag of state.tech!.features) if (flag.feature.startsWith('erp.') && flag.feature !== 'erp.manual') flag.enabled = false
    state.erp = structuredClone(erpOwnerSlice)
    state.purchaseOrders = [{ id: 'po-s06', companyId: state.company.id, supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 10, unitCostVnd: 1000, placedDay: 60, etaDay: 70, payableId: null }]
    state.payables = [{ id: 'debt-s06', companyId: state.company.id, supplierId: 'noodle_supplier', purchaseOrderId: 'po-s06', amountVnd: 123456, outstandingVnd: 123456, dueDay: 70 }]
    p.view = GetStateResponseSchema.parse({ state })
    const html = renderToStaticMarkup(<ErpScreen {...p} erpAdvancedSync={erpInput().sync} />)
    expect(html).toContain('po-s06')
    expect(html).toContain('Phải trả nhà cung cấp')
    expect(html).toContain('123.456')
    expect(html).toContain('Tự đặt PO đang tạm dừng')
    expect(html).toContain('Khoản đến hạn được trả tự động từ tiền mặt, không cần ERP.')
    const auto = html.split('data-erp-command="SET_REPLENISHMENT"')[1]!.split('</section>')[0]!
    expect(auto).toContain('Cần ERP 3★')
    expect(auto).not.toContain('<form')
  })
  it.each([0, 1, 2, 3] as const)('renders only controls enabled by the %i-star owner features', stars => {
    const input = erpInput({ state: erpOwnerFixture(stars) }); const p = erpAdvancedProps(input); const html = render(input)
    for (const spec of ERP_ADVANCED_COMMANDS) {
      const section = html.split(`data-erp-command="${spec.type}"`)[1]!.split('</section>')[0]!
      if (spec.type === 'BUY_ERP_ASSET') { if (stars < 2) expect(section).toContain('Cần ERP 2★'); continue }
      if (stars >= spec.stars) expect(section).toContain('<form')
      else { expect(section).not.toContain('<form'); expect(section).toContain(`Cần ERP ${spec.stars}★`); expect(section).toContain('aria-describedby=') }
    }
    for (const command of commands) expect(p.onCommand(command)).toBe(stars >= ERP_ADVANCED_COMMANDS.find(row => row.type === command.type)!.stars)
  })
  it.each(ERP_ADVANCED_COMMANDS)('obeys the individual feature flag even with an equipped 3-star product: $feature', spec => {
    const input = erpInput()
    input.state.tech!.features.find(row => row.feature === spec.feature)!.enabled = false
    const section = render(input).split(`data-erp-command="${spec.type}"`)[1]!.split('</section>')[0]!
    expect(section).not.toContain('<form')
    expect(section).toContain(`Cần ERP ${spec.stars}★`)
    expect(erpAdvancedProps(input).onCommand(commands.find(command => command.type === spec.type)!)).toBe(false)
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
    for (const value of ['value="65000000"', '12 tr', '<dd>23</dd>', '<dd>177</dd>', '19 tr', 'value="71000000"', 'value="31000000"', 'value="10000"', 'warehouse-0', '29 tr', '1.700', 'warehouse-offer', 'ngày 77']) expect(html).toContain(value)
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
  it('reads policies from the matching preview, preserving zero and false and no local economic clamps', () => {
    const input = erpInput(); input.state.erp = structuredClone(erpOwnerSlice)
    const preview = structuredClone(input.state)
    preview.erp!.budget!.departments[0]!.limitVnd = 0
    preview.erp!.budget!.departments[0]!.reservedVnd = 0
    preview.erp!.policies!.cashFloor = { enabled: false, minimumVnd: 0 }
    preview.erp!.policies!.autoBudget = { enabled: false, shares: [{ departmentId: 'purchasing', shareBps: 10000 }] }
    input.sync.preview = GetStateResponseSchema.parse({ state: preview }).state
    const html = render(input)
    expect(html.match(/<input[^>]*name="limitVnd"[^>]*>/)?.[0]).toContain('value="0"')
    expect(html.match(/<input[^>]*name="minimumVnd"[^>]*>/)?.[0]).toContain('value="0"')
    const floor = html.split('data-erp-command="SET_ERP_CASH_FLOOR"')[1]!.split('</section>')[0]!
    expect(floor).toContain('<option value="false" selected="">Tắt</option>')
    expect(input.state.erp).toEqual(erpOwnerSlice)
  })
  it('uses only public refinance offers and owner loans and omits the button for empty content', () => {
    const input = erpInput()
    let section = render(input).split('data-erp-command="REFINANCE_ERP_LOAN"')[1]!.split('</section>')[0]!
    for (const value of ['bank_loan', 'loan-own', '1% / 28 ngày', 'kỳ hạn 84 ngày', '100 tr', '8 tr']) expect(section).toContain(value)
    input.content = { ...input.content, finance: { loanOffers: [], supplierCreditTerms: [] } }
    section = render(input).split('data-erp-command="REFINANCE_ERP_LOAN"')[1]!.split('</section>')[0]!
    expect(section).toContain('Chưa có gói trong nội dung trận này')
    expect(section).not.toContain('<button')
    expect(section).not.toContain('bank_loan')
  })
  it('supports cash supply orders without inventing credit terms', () => {
    const input = erpInput(); input.content = { ...input.content }; delete input.content.finance
    const html = render(input)
    for (const type of ['SIGN_ERP_CONTRACT', 'SET_ERP_SOURCE_MIX']) {
      const section = html.split(`data-erp-command="${type}"`)[1]!.split('</section>')[0]!
      expect(section).toContain('noodle_supplier')
      expect(section).toContain('Hạn trả 0 = tiền mặt')
      expect(section).toContain('type="submit"')
    }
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

describe('Warehouse purchase and resale', () => {
  function inputWithAssets(stars: 0 | 2 = 2) {
    const input = erpInput({ state: erpOwnerFixture(stars) })
    input.state.erp = structuredClone(erpOwnerSlice)
    input.content = { ...input.content, erpAssetOffers: [
      { offerId: 'old-offer', costVnd: 30_000_000, warehouseCapacityUnits: 1700, resaleBps: 5000 },
      { offerId: 'other-region', regionId: 'coastal', costVnd: 1, warehouseCapacityUnits: 1, resaleBps: 0 },
    ] }
    return input
  }
  function action(input: ReturnType<typeof inputWithAssets>, label: string) {
    let found: { disabled?: boolean; onClick?: () => void } | undefined
    function visit(node: ReactNode) {
      Children.forEach(node, child => {
        if (!isValidElement<{ children?: ReactNode; disabled?: boolean; onClick?: () => void; 'aria-label'?: string }>(child)) return
        if (child.props['aria-label'] === label) found = child.props
        visit(child.props.children)
      })
    }
    visit(WarehouseAssets({ p: erpAdvancedProps(input) }))
    return found!
  }
  it('renders regional offers and sends buy and sale through the shared draft with undo', () => {
    const input = inputWithAssets(); const html = render(input)
    expect(html).toContain('Kho mở rộng +1.700 đơn vị'); expect(html).not.toContain('other-region')
    expect(html).toContain('Có hiệu lực từ ngày hôm sau'); expect(html).toContain('13.700')
    expect(html).toContain('14,5 tr')
    action(input, 'Mua kho mở rộng 1.700 đơn vị').onClick!()
    expect(input.draft.add).toHaveBeenLastCalledWith({ type: 'BUY_ERP_ASSET', offerId: 'old-offer' })
    action(input, 'Bán lại kho mở rộng 1.700 đơn vị mua ngày 7').onClick!()
    expect(input.draft.add).toHaveBeenLastCalledWith({ type: 'SELL_ERP_ASSET', assetId: 'warehouse-0' })
    let store = { commands: [] as Command[], history: [] as Command[][], idempotencyKey: 'initial' }
    store = reduceDraft(store, { type: 'add', command: { type: 'BUY_ERP_ASSET', offerId: 'old-offer' } })
    store = reduceDraft(store, { type: 'undo' }); expect(store.commands).toEqual([])
  })
  it('locks buy below two stars but allows eligible sales', () => {
    const input = inputWithAssets(0); const html = render(input)
    expect(html).toContain('Cần ERP 2★'); expect(action(input, 'Mua kho mở rộng 1.700 đơn vị').disabled).toBe(true)
    expect(action(input, 'Bán lại kho mở rộng 1.700 đơn vị mua ngày 7').disabled).toBe(false)
    action(input, 'Bán lại kho mở rộng 1.700 đơn vị mua ngày 7').onClick!()
    expect(input.draft.add).toHaveBeenCalledWith({ type: 'SELL_ERP_ASSET', assetId: 'warehouse-0' })
  })
  it('explains same-week and insufficient-capacity sale restrictions', () => {
    const input = inputWithAssets(); input.state.erp!.assets![0]!.purchasedDay = 64
    expect(render(input)).toContain('Chỉ bán được tài sản mua từ tuần trước')
    expect(action(input, 'Bán lại kho mở rộng 1.700 đơn vị mua ngày 64').disabled).toBe(true)
    input.state.erp!.assets![0]!.purchasedDay = 7; input.state.company.warehouseCapacityUnits = 100
    expect(render(input)).toContain('Sức chứa còn lại không đủ cho tồn kho')
    expect(action(input, 'Bán lại kho mở rộng 1.700 đơn vị mua ngày 7').disabled).toBe(true)
    input.state.company.warehouseCapacityUnits = 1700
    const sku = input.content.skus[0]!
    input.state.inventoryLots = [{ id: 'stock', skuId: sku.id, owner: { kind: 'COMPANY', companyId: input.state.company.id }, location: { kind: 'WAREHOUSE', companyId: input.state.company.id, regionId: input.state.company.regionId! }, supplierCompanyId: null, qty: 1, unitCostVnd: 1, costRemainderVnd: 0, receivedDay: 0, expiryDay: 100 }]
    expect(action(input, 'Bán lại kho mở rộng 1.700 đơn vị mua ngày 7').disabled).toBe(true)
  })
  it('shows server preview cost and blocks actions while pending', () => {
    const input = inputWithAssets(); const preview = structuredClone(input.state)
    preview.erp!.assets!.push({ ...preview.erp!.assets![0]!, id: 'z-new-asset', costVnd: 20_000_000, purchasedDay: 64 })
    input.draft.commands = [{ type: 'BUY_ERP_ASSET', offerId: 'old-offer' }]
    input.sync.preview = preview
    expect(render(input)).toContain('Giá mua đã xác thực')
    expect(render(input)).toContain('20 tr')
    input.sync.pending = true
    expect(action(input, 'Mua kho mở rộng 1.700 đơn vị').disabled).toBe(true)
    expect(action(input, 'Bán lại kho mở rộng 1.700 đơn vị mua ngày 7').disabled).toBe(true)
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
    expect(p.drafts).toHaveLength(commands.length); expect(p.rejections).toHaveLength(commands.length)
    expect(html.match(/role="alert"/g)).toHaveLength(commands.length)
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
