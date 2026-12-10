import { loadContent } from '@tc/content'
import { createInitialState, startMatch } from '@tc/sim-core'
import { experimentContent } from '../src/experiments/beta-common.ts'
import { BETA_PRESET, matchConfig } from '../src/match.ts'

export function equippedFixture() {
  const content = experimentContent(loadContent('an-phu-beta'))
  const config = matchConfig(1, content, BETA_PRESET.model, BETA_PRESET.npc, 'off', BETA_PRESET.capacityRule,
    BETA_PRESET.priceMath, BETA_PRESET.stateRules, 52)
  const state = startMatch(createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' }]),
    [{ companyId: 'player', regionId: 'industrial', categoryId: 'C01' }], content, 30_000)
  const tech = state.techState!.companies[0]!
  // Declared legal offers isolate purchase/upkeep/replay without simulating a match.
  tech.shop.offers = tech.shop.offers.map((offer, index) => index === 1 || index === 2
    ? { ...offer, status: 'AVAILABLE' as const, productId: index === 1 ? 'vin_wms' : 'vin_tms', targetStars: 1 as const,
      priceVnd: content.tech!.families.find(row => row.id === (index === 1 ? 'wms' : 'tms'))!.basePriceVnd }
    : { offerId: offer.offerId, slot: offer.slot, generatedWeek: 1, refreshIndex: 0,
      status: 'EMPTY' as const, reason: 'NO_ELIGIBLE_PRODUCT' as const })
  return { content, config, state }
}
