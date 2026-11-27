import { describe, expect, it } from 'vitest'
import { compareTableValues } from './DataTable.tsx'

describe('DataTable comparator', () => {
  it('sorts numbers and Vietnamese strings and preserves ties', () => {
    expect([10, 2, -1].sort(compareTableValues)).toEqual([-1, 2, 10])
    const names = ['Đông', 'An', 'Ân', 'Bình']
    expect([...names].sort(compareTableValues)).toEqual([...names].sort((a, b) => a.localeCompare(b, 'vi')))
    const rows = [{ value: 2, id: 'a' }, { value: 1, id: 'b' }, { value: 2, id: 'c' }]
    expect(rows.sort((a, b) => compareTableValues(a.value, b.value)).map(row => row.id)).toEqual(['b', 'a', 'c'])
  })
})
