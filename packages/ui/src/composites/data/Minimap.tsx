import { Card } from '../../primitives/Card.tsx'
import { MapPin, type MapPinProps } from './MapPin.tsx'

export type MinimapProps = { title: string; pins: Omit<MapPinProps, 'onSelect' | 'selected'>[]; focusClusterId?: string; onSelect: (id: string) => void; onOpenMap?: () => void }
export function Minimap({ title, pins, focusClusterId, onSelect, onOpenMap }: MinimapProps) {
  return <Card title={title}><div className="tc-stack tc-stack--sm"><div className="tc-minimap__frame">
    <svg className="tc-map" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" role="group" aria-label={title}>
      <rect className="tc-map__land" width="320" height="200" /><path className="tc-map__water" d="M0 188 L320 186 L320 200 L0 200z" /><g className="tc-map__region tc-map__region--selected"><polygon points="14,16 306,18 312,160 150,156 14,150" /></g><path className="tc-map__river" d="M-10 0 C4 60 2 120 -8 200" strokeWidth="22" />
      <path className="tc-map__road-casing" d="M0 168 L320 172 M200 0 C204 60 196 120 200 200" /><path className="tc-map__road" d="M0 168 L320 172 M200 0 C204 60 196 120 200 200" />
      <g className="tc-kho" transform="translate(44 60)"><rect className="tc-kho__box" x="-13" y="-13" width="26" height="26" rx="5" /><text className="tc-kho__text" y="5">K</text></g>
      {pins.map(pin => <MapPin key={pin.id} {...pin} selected={pin.id === focusClusterId} onSelect={onSelect} />)}
    </svg>{onOpenMap && <button type="button" className="tc-minimap__cta" onClick={onOpenMap}><svg className="tc-icon tc-icon--sm" aria-hidden="true"><use href="#i-map" /></svg>Mở bản đồ lớn</button>}</div>
    <ul className="tc-legend" aria-label="Chú giải bản đồ">{([['stockout', 'Hết hàng'], ['selected', 'Đang chọn'], ['a', 'Minh Phát'], ['b', 'Tân Hòa'], ['c', 'Số Việt'], ['kho', 'Kho']] as const).map(([kind, name]) => <li className="tc-legend__item" key={kind}><span className={`tc-legend__swatch tc-legend__swatch--${kind}`} />{name}</li>)}</ul>
  </div></Card>
}
