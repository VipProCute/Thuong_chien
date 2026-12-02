import { ContentSchema, type Content } from '@tc/contracts'

export const riskSetupToMeasure: Record<string, 'to measure'> = {
  riskScenarioPlacementOccurrenceAndScopeExpansion: 'to measure',
  riskStaticWarningBandsAndPrecision: 'to measure',
  riskFloodAndPowerSeverityAndRecoveryFees: 'to measure',
  riskCyberExposureAndBorrowedCardImpacts: 'to measure',
  riskCloudRecoveryCoefficient: 'to measure',
  riskOpeningLedgerInventoryAverageProxy: 'to measure',
}

// Dormant scenario terms are versioned even when the default match has no risk state.
export const betaRiskSetup: NonNullable<Content['riskSetup']> = ContentSchema.shape.riskSetup.unwrap().parse({
  settings: { disruptionEnabled: false, cyberEnabled: false, hazardsEnabled: false, peace: false },
  seasonWindows: [{ startRound: 5, endRound: 10 }, { startRound: 31, endRound: 36 }],
  scheduleRules: [
    { id: 'beta_flood_5', hazardId: 'warehouse_flood', round: 5, durationDays: 1, occurrenceBps: 7000, scope: 'WAREHOUSE', regionId: 'industrial' },
    { id: 'beta_storm_9', hazardId: 'storm_flood', round: 9, durationDays: 2, occurrenceBps: 7000, scope: 'REGION', regionId: 'industrial' },
    { id: 'beta_flood_31', hazardId: 'warehouse_flood', round: 31, durationDays: 1, occurrenceBps: 7000, scope: 'WAREHOUSE', regionId: 'industrial' },
    { id: 'beta_storm_35', hazardId: 'storm_flood', round: 35, durationDays: 2, occurrenceBps: 7000, scope: 'REGION', regionId: 'industrial' },
  ],
  inventoryAverage: 'opening_owned_stock',
  operations: {
    warnings: [
      { issuedRound: 4, forRound: 5, regionId: 'industrial', band: 'high' },
      { issuedRound: 8, forRound: 9, regionId: 'industrial', band: 'high' },
      { issuedRound: 30, forRound: 31, regionId: 'industrial', band: 'high' },
      { issuedRound: 34, forRound: 35, regionId: 'industrial', band: 'high' },
    ],
    hazards: {
      storm_flood: { inventoryLossBps: 0, recoveryFeeVnd: 0, storeHoursCutBps: 0 },
      warehouse_flood: { inventoryLossBps: 1500, recoveryFeeVnd: 0, storeHoursCutBps: 0 },
      power_outage: { inventoryLossBps: 1500, recoveryFeeVnd: 0, storeHoursCutBps: 5000 },
      datacenter_outage: { inventoryLossBps: 0, recoveryFeeVnd: 0, storeHoursCutBps: 0 },
    },
    cyber: {
      exposureBps: 10000,
      impacts: {
        channel_jam: { baseDays: 2, affectedWeeklyVolumePacks: 0, throughputCutBps: 6000, dataLossVnd: 0, recoveryFeeVnd: 4_000_000 },
        web_break: { baseDays: 2, affectedWeeklyVolumePacks: 0, throughputCutBps: 10000, dataLossVnd: 0, recoveryFeeVnd: 4_000_000 },
        malware: { baseDays: 2, affectedWeeklyVolumePacks: 0, throughputCutBps: 5000, dataLossVnd: 0, recoveryFeeVnd: 6_000_000 },
        data_lock: { baseDays: 2, affectedWeeklyVolumePacks: 0, throughputCutBps: 4000, dataLossVnd: 0, recoveryFeeVnd: 10_000_000 },
        network_incident: { baseDays: 2, affectedWeeklyVolumePacks: 0, throughputCutBps: 4000, dataLossVnd: 0, recoveryFeeVnd: 4_000_000 },
      },
    },
    cloudCounterEffects: [{ family: 'Cloud', stage: 'recovery', reductionBps: 1000 }],
  },
})
