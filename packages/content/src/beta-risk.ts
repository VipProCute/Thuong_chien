import { RiskContentSchema, type RiskContent } from '@tc/contracts'

export const betaRisk: RiskContent = RiskContentSchema.parse({
  // T388 B-8 grid 4 (Kaggle 4f0c5b6): triple recovery fees without changing card costs.
  cards: [
    {
      id: 'channel_jam', name: 'Gây nghẽn kênh số', needs: 'digital_order_channel',
      costVnd: 6_000_000, recoveryFeeVnd: 12_000_000, days: 2, throughputCutBps: 6000,
      counters: [{ family: 'Anti-DDoS', stage: 'impact' }, { family: 'Cloud', stage: 'recovery' }],
    },
    {
      id: 'web_break', name: 'Phá cổng web', needs: 'd2c_web',
      costVnd: 6_000_000, recoveryFeeVnd: 12_000_000, days: 2, stopsNewOrders: true,
      counters: [{ family: 'WAF', stage: 'prevention' }, { family: 'SOC/SIEM', stage: 'recovery' }],
    },
    {
      id: 'malware', name: 'Sự cố máy trạm', needs: 'any',
      costVnd: 8_000_000, recoveryFeeVnd: 18_000_000, days: 3, capacityCutBps: 5000,
      counters: [{ family: 'EDR', stage: 'prevention' }, { family: 'SOC/SIEM', stage: 'recovery' }, { family: 'Backup/DR', stage: 'impact' }],
    },
    {
      id: 'data_lock', name: 'Khóa dữ liệu', needs: 'vendor_app',
      costVnd: 12_000_000, recoveryFeeVnd: 30_000_000, days: 3, manualMode: true, disablesAutomation: true,
      counters: [{ family: 'EDR', stage: 'prevention' }, { family: 'Backup/DR', stage: 'recovery' }],
    },
  ],
  disruption: {
    enabledFromRound: 8, baseSuccessBps: 7000, attackerCooldownRounds: 3,
    // OpeningCash means start-of-this-round cash, not initial match cash (S4 decision).
    attackerSpendCapBpsOfOpeningCash: 1000, targetShieldRounds: 2,
    maxImpactIncidentsPerTargetPerRound: 1, impactCapBpsOfAffectedWeeklyVolume: 2500,
    trace: { baseBps: 1000, socBpsByStar: [3000, 5000, 7000], fineMultiplier: 3, trustPenaltyRounds: 2 },
  },
  cyber: {
    totalWeeklyBaseHazardBps: 15, exposureMultiplierBps: [5000, 20000],
    earlyProtectionRounds: 3, majorIncidentCooldownRounds: 4, weeklyCapacityLossCapBps: 3000,
    directLossCapBpsOfPositiveEquity: 500, directLossCapBpsOfOpeningCash: 3000,
  },
  hazards: {
    events: [
      { id: 'storm_flood', name: 'Bão ngập', scope: 'REGION', days: [2, 4], routeCapacityCutBps: 5000 },
      { id: 'warehouse_flood', name: 'Ngập kho', scope: 'WAREHOUSE', inventoryLossCapBps: 1500 },
      { id: 'power_outage', name: 'Mất điện', scope: 'REGION', days: [1, 2], affectsStorage: ['chilled', 'frozen'] },
      {
        id: 'datacenter_outage', name: 'Sự cố hạ tầng dữ liệu', scope: 'COMPANY', days: [1, 3],
        needs: 'vendor_app', orderCapacityCutBps: 4000, manualMode: true, disablesAutomation: true, stopsNewD2cOrders: true,
      },
    ],
    seasonWindowRounds: 6, seasonEveryRounds: 26, warningLeadRounds: 1, warningHitBps: 7000,
    earlyProtectionRounds: 3, majorEventCooldownRounds: 4, directLossCapBpsOfPositiveEquity: 1000,
  },
  insurance: { weeklyPremiumBpsOfAverageInventory: 30, payoutBpsOfLostCost: 8000, payoutDelayDays: 14 },
})

// Sidecars preserve specified rules and unknowns that the frozen strict content contract cannot hold.
export const betaRiskScenarioRules = {
  cardSpendCashBasis: 'start_of_round',
  insurance: {
    activationDelayRounds: 1, requiredErpStars: 0,
    coveredHazardIds: ['warehouse_flood', 'power_outage'], coversLostRevenue: false,
  },
  hazards: {
    tutorialEnabled: false,
    shortMatch: { matchWeeks: 12, optionalScenario: true, eventCount: 1, eventRoundRange: [5, 10] },
    expectedEvents: [{ matchWeeks: 26, range: [1, 1.5] }, { matchWeeks: 52, range: [2, 3] }],
  },
} as const

export const riskToMeasure = {
  hazardWeeklyProbabilitiesAndTypeWeights: 'to measure',
  seasonCalendarPlacementAndRegionRouteWeights: 'to measure',
  warningFalseNegativesAndRegionalBands: 'to measure',
  stormOutletClosureAndPantryWalletEffects: 'to measure',
  warehouseFloodDamageDistributionAndDuration: 'to measure',
  elevatedStorageCostAndEffect: 'to measure',
  powerSpoilagePerHourAndLostTradingHours: 'to measure',
  generatorCostFuelAndCapacity: 'to measure',
  datacenterRateRecoveryFeeAndStormWindowEligibility: 'to measure',
  cloudRecoveryCoefficientAndSecondaryCounterScopes: 'to measure',
  cyberExposureFunctionAndEligibleThreatWeights: 'to measure',
  cyberOutageFeesAndImpactDistribution: 'to measure',
  publicDefenseBandThresholds: 'to measure',
  traceTrustPenaltyMagnitude: 'to measure',
  npcAggressionDefenseBandAndCashBufferFunctions: 'to measure',
  insuranceAverageInventorySampling: 'to measure',
  insuranceDeductibleVnd: 'to measure',
  insurancePayoutCeilingVnd: 'to measure',
  insuranceLapseAndCancellation: 'to measure',
  lossClaimAndCashReservationOrder: 'to measure',
  modeAndLengthDefaults: 'to measure',
  webInFlightOrders: 'to measure',
} as const
