import { ContentSchema, fixtureContentMini } from '@tc/contracts'
import { expect, test } from 'vitest'
import { anPhuBeta, betaToMeasure } from '../../content/src/an-phu-beta.ts'

test('ERROR T319 Beta content supplies bounded paid offers and explicit audiences seed=319 week=1', () => {
  const content = ContentSchema.parse(anPhuBeta)
  const config = content.market!.dms!
  expect(config.maxCampaignDemandLiftBps).toBe(2000)
  expect(config.outletSegments).toHaveLength(content.outlets.length)
  expect(config.cohortSegments).toHaveLength(content.cohorts.length)
  const terms = content.operations!.dms!.campaignTerms!
  expect(terms).toHaveLength(5 * 60 * 4 * 2)
  expect(terms.every(row => row.costVnd > 0 && row.dailyProspects > 0)).toBe(true)
  expect(betaToMeasure.dmsCampaignCostsProspectsDurationsAndLiftCap).toBe('to measure')
  expect(betaToMeasure.dmsCatchmentSegmentProxy).toBe('to measure')
  for (const cohort of content.cohorts) {
    const segment = config.cohortSegments.find(row => row.cohortId === cohort.id)!.segment
    expect(config.outletSegments.filter(row => content.outlets.find(outlet => outlet.id === row.outletId)!.clusterId === cohort.clusterId)
      .every(row => row.segment === segment)).toBe(true)
  }
})

test('ERROR T319 optional content has no parse defaults or legacy save additions seed=319 week=1', () => {
  const content = ContentSchema.parse(fixtureContentMini)
  expect(content.market?.dms).toBeUndefined()
  expect(content.operations?.dms?.campaignTerms).toBeUndefined()
  const withoutMarket = structuredClone(anPhuBeta)
  delete withoutMarket.market!.dms
  expect(ContentSchema.safeParse(withoutMarket).success).toBe(false)
  const malformed = structuredClone(anPhuBeta)
  malformed.market!.dms!.outletSegments.push(malformed.market!.dms!.outletSegments[0])
  expect(ContentSchema.safeParse(malformed).success).toBe(false)
  malformed.market!.dms!.outletSegments.pop()
  malformed.market!.dms!.maxCampaignDemandLiftBps = 10_001
  expect(ContentSchema.safeParse(malformed).success).toBe(false)
})
