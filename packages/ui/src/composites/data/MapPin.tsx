export type Rival = 'a' | 'b' | 'c'
export type MapPinProps = { id: string; label: string; count: number; x: number; y: number; selected?: boolean; stockout?: boolean; rivals?: Rival[]; onSelect: (id: string) => void }
export function MapPin({ id, label, count, x, y, selected, stockout, rivals = [], onSelect }: MapPinProps) {
  const rivalNames = { a: 'Minh Phát', b: 'Tân Hòa', c: 'Số Việt' }
  return <g className={`tc-pin${selected ? ' tc-pin--selected' : ''}${stockout ? ' tc-pin--stockout' : ''}`} data-cluster={id} transform={`translate(${x} ${y})`} tabIndex={0} role="button" aria-label={[label, `${count} tạp hóa`, stockout && 'hết hàng', ...rivals.map(r => rivalNames[r])].filter(Boolean).join(', ')} aria-pressed={!!selected} onClick={() => onSelect(id)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(id) } }}>
    <circle className="tc-pin__pulse" r="18" /><circle className="tc-pin__ring" r="20" /><circle className="tc-pin__dot" r="15" /><text className="tc-pin__count" y="5">{count}</text>
    {rivals.includes('a') && <circle className="tc-pin__rival tc-pin__rival--a" cx="16" cy="-13" r="6.5" />}
    {rivals.includes('b') && <rect className="tc-pin__rival tc-pin__rival--b" x="14" y="-3" width="12" height="12" rx="2" />}
    {rivals.includes('c') && <path className="tc-pin__rival tc-pin__rival--c" d="M16 -21l8 8-8 8-8-8z" />}
    {stockout && <g className="tc-pin__flag" transform="translate(-15 -14)"><circle className="tc-pin__flag-bg" r="8" /><text className="tc-pin__flag-text" y="4">!</text></g>}
    <text className="tc-pin__label" y="38">{label}</text>
  </g>
}
