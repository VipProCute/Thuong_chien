import { describe, expect, it } from 'vitest'
import { ContentSchema, fixtureContentMini } from '../src/index.ts'

describe('T302 optional opening GT cover', () => {
  it('ERROR opening-cover absent inserts no default', () => {
    expect(ContentSchema.parse(fixtureContentMini)).toEqual(fixtureContentMini)
    expect(ContentSchema.parse(fixtureContentMini)).not.toHaveProperty('openingGtCoverDays')
  })
  it.each([1, 7, 14])('ERROR opening-cover accepts %i days', openingGtCoverDays => {
    const content = { ...fixtureContentMini, openingGtCoverDays }
    expect(ContentSchema.parse(content)).toEqual(content)
  })
  it.each([0, -1, 15, 1.5, null, '14', NaN, Infinity, Number.MAX_SAFE_INTEGER])(
    'ERROR opening-cover rejects %s', openingGtCoverDays => {
      expect(ContentSchema.safeParse({ ...fixtureContentMini, openingGtCoverDays }).success).toBe(false)
    })
})
