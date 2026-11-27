export function formatVnd(value: number, signed = false): string {
  if (!Number.isSafeInteger(value)) throw new RangeError('VND must be a safe integer')
  const magnitude = Math.abs(value)
  const scale = magnitude >= 1_000_000_000 ? 1_000_000_000 : magnitude >= 1_000_000 ? 1_000_000 : 1
  const number = (magnitude / scale).toLocaleString('vi-VN', { maximumFractionDigits: scale === 1 ? 0 : 1 })
  const sign = value < 0 ? '−' : signed && value > 0 ? '+' : ''
  return `${sign}${number}${scale === 1 ? 'đ' : scale === 1_000_000 ? ' tr' : ' tỷ'}`
}

export type MoneyProps = { value: number; signed?: boolean }
export function Money({ value, signed }: MoneyProps) {
  return <span className="tc-nowrap">{formatVnd(value, signed)}</span>
}
