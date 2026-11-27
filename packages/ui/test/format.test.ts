import { describe, expect, it } from 'vitest'
import { formatVnd } from '../src/primitives/Money.tsx'

describe('formatVnd', () => {
  it('formats design values and signs', () => {
    expect(formatVnd(220_000_000)).toBe('220 tr')
    expect(formatVnd(10_500)).toBe('10.500đ')
    expect(formatVnd(14_200_000, true)).toBe('+14,2 tr')
    expect(formatVnd(-14_200_000)).toBe('−14,2 tr')
    expect(formatVnd(0)).toBe('0đ')
    expect(formatVnd(1_800_000_000)).toBe('1,8 tỷ')
    expect(() => formatVnd(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError)
  })
})
