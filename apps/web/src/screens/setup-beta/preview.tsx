// Dev-only visual check: ?state=ready|loading|error|empty|none|locked
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { fixtureContentMini } from '@tc/contracts'
import { Hud, IconSprite } from '@tc/ui'
import '@tc/ui/styles.css'
import SetupBeta, { type SetupBetaProps } from './index.tsx'

const rows = [
  ['C01', 'Nước uống đóng chai', 'drink', 'ambient'], ['C02', 'Nước giải khát pha sẵn', 'drink', 'ambient'], ['C03', 'Cà phê pha tại nhà', 'drink', 'ambient'], ['C04', 'Trà khô và trà túi lọc', 'drink', 'ambient'], ['C05', 'Sữa tiệt trùng, đồ uống dinh dưỡng', 'drink', 'ambient'],
  ['C06', 'Sữa chua, sữa lên men', 'food', 'chilled'], ['C07', 'Mì, phở, bún ăn liền', 'food', 'ambient'], ['C08', 'Gạo đóng gói', 'food', 'ambient'], ['C09', 'Nước chấm và gia vị', 'food', 'ambient'], ['C10', 'Dầu ăn', 'food', 'ambient'], ['C11', 'Thực phẩm đóng hộp', 'food', 'ambient'],
  ['C12', 'Bánh quy, bánh kẹo, quà biếu', 'snack', 'ambient'], ['C13', 'Đồ ăn vặt đóng gói', 'snack', 'ambient'], ['C14', 'Thực phẩm đông lạnh', 'cold', 'frozen'], ['C15', 'Rau củ quả tươi đóng gói', 'cold', 'fresh'],
  ['C16', 'Giặt xả quần áo', 'home', 'ambient'], ['C17', 'Rửa chén, vệ sinh nhà cửa', 'home', 'ambient'], ['C18', 'Chăm sóc tóc và cơ thể', 'home', 'ambient'], ['C19', 'Tã và khăn ướt trẻ nhỏ', 'home', 'ambient'], ['C20', 'Giấy tiêu dùng gia đình', 'home', 'ambient'],
] as const
const regs = [['residential', 'Khu Dân Cư', 21600, 48, 5000000, 'Kho DC-1'], ['industrial', 'Khu Công Nghiệp', 18400, 34, 4200000, 'Kho KCN-1'], ['central_market', 'Chợ Trung Tâm', 15200, 62, 6000000, 'Kho CTT-1'], ['new_urban', 'Đô Thị Mới', 24800, 39, 5500000, 'Kho ĐTM-1'], ['suburban', 'Ven Đô', 12300, 41, 2500000, 'Kho VĐ-1']] as const
const fit = (r: string, id: string) => (r === 'industrial' ? (id === 'C07' ? 'HIGH' : id === 'C04' ? 'LOW' : 'MID') : id === 'C08' ? 'HIGH' : 'MID') as 'HIGH' | 'MID' | 'LOW'
const base: Omit<SetupBetaProps, 'selectedRegionId' | 'selectedIndustryId' | 'onSelectRegion' | 'onSelectIndustry' | 'onConfirm'> = {
  content: {
    ...fixtureContentMini, startingCashVnd: 500000000, startingOutletCount: 12, startingWarehouseCapacityUnits: 12000, map: { ...fixtureContentMini.map, width: 1000, height: 700 },
    regions: regs.map(([id, name, households, outletCount, weeklyRentVnd, warehouseName]) => ({ id, name, households, outletCount, weeklyRentVnd, open: true, publicProfile: { purchasingPower: 'MID' as const, warehouseName, deliveryNote: 'Xe tải 2,5 tấn · kẹt giờ ca', customerGroups: [{ name: 'Công nhân theo ca', shareBps: 6200 }, { name: 'Hộ thuê trọ', shareBps: 2800 }, { name: 'Tiểu thương', shareBps: 1000 }], traits: { shiftBuying: 85, priceSensitivity: 55, outletDensity: 80, localSupply: 30 } } })),
    categories: rows.map(([id, name, , storage]) => ({ id, name, storage, standardUnit: 'gói', publicProfile: { buyingPattern: 'Mua lặp lại', regionFit: Object.fromEntries(regs.map(r => [r[0], fit(r[0], id)])) } })),
    clusters: [['factory', 'industrial', 'Nhà Máy', 625, 158, 4], ['dorm', 'industrial', 'Ký Túc Xá', 735, 132, 3], ['night', 'industrial', 'Chợ Ca Đêm', 840, 160, 3], ['morning', 'residential', 'Chợ Sáng', 120, 255, 5]].map(([id, regionId, name, x, y]) => ({ id: String(id), regionId: String(regionId), name: String(name), position: { x: Number(x), y: Number(y) } })),
    outlets: [['factory', 4], ['dorm', 3], ['night', 3], ['morning', 5]].flatMap(([c, n]) => Array.from({ length: Number(n) }, (_, i) => ({ id: `${c}-${i}`, clusterId: String(c), position: { x: 0, y: 0 }, shelfCapacityPacks: 100, storage: 'ambient' as const, creditLimitVnd: 0, receivableDays: 7 }))),
  },
  industryDetails: Object.fromEntries(rows.map(([id, , group, storage]) => [id, { group, storage, ...(id === 'C07' ? { description: 'Gói để trữ, ly cho bữa nhanh, hợp cụm công nhân', risk: 'hết kệ giờ ca' } : {}) }])),
  regionDetails: { industrial: { weeklyPurchasingPowerVnd: 1800000000, storage: [{ label: 'Tủ lạnh', value: 'Ít', percent: 25, tone: 'warn' }, { label: 'Tủ đông', value: 'Chưa có', percent: 0, tone: 'warn' }], traitValueLabels: { shiftBuying: 'Cao', priceSensitivity: 'Vừa', outletDensity: 'Cao', localSupply: 'Thấp' }, marketNote: 'Khách mua theo ca nên hợp mì ly và nước đóng chai. Giờ đổi ca dễ làm hết hàng trên kệ.' } },
  industryLocks: { industrial: { C14: 'Tạp hóa trong khu chưa có tủ đông. Mở lại khi khu có hạ tầng lạnh.' }, suburban: { C06: 'Tạp hóa trong khu chưa có tủ lạnh đủ lạnh.', C14: 'Tạp hóa trong khu chưa có tủ đông.' } },
}

function Preview() {
  const state = new URLSearchParams(location.search).get('state') ?? 'ready'
  const [region, setRegion] = useState<string | null>(state === 'none' ? null : 'industrial')
  const [industry, setIndustry] = useState<string | null>(state === 'none' ? null : 'C07')
  const content = state === 'empty' ? { ...base.content, regions: [], categories: [] } : base.content
  return <SetupBeta {...base} content={content} status={state === 'loading' ? 'loading' : state === 'error' ? 'error' : 'ready'} regionLocks={state === 'locked' ? { new_urban: 'Khu tạm đóng trong bản thử' } : {}} selectedRegionId={region} selectedIndustryId={industry} onSelectRegion={setRegion} onSelectIndustry={setIndustry} onConfirm={s => alert(JSON.stringify(s))} onRetry={() => alert('retry')} />
}
createRoot(document.getElementById('root')!).render(<div className="tc-viewport"><div className="tc-app"><IconSprite /><Hud week={1} totalWeeks={52} phase="Chọn khu" secondsLeft={null} cash={base.content.startingCashVnd} profit={0} marketShare={0} stockDays={0} alertCount={0} /><main className="tc-main"><Preview /></main></div></div>)
