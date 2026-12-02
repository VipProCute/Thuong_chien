import { ContentSchema, type Content } from '@tc/contracts'

/** Provisional operational economics, documented in docs/seed-rationale.md (T297). */
export const operationsToMeasure: Record<string, 'to measure'> = {
  expansionRentProxyStaffingAndLeadTime: 'to measure',
  exclusiveWeeklyBasketFeeAndDuration: 'to measure',
  staffingRecruitmentTransferAndSeverance: 'to measure',
  regionalHeadcountTeamLimits: 'to measure',
  expertWagePremiumAndProductivity: 'to measure',
  trainingCostDurationAndProductivity: 'to measure',
  managerAllowanceAndTeamProductivity: 'to measure',
  kpiFullWeekTargetAndBonus: 'to measure',
  staffChurnAndRetentionCostEffect: 'to measure',
  executiveWagePremiumProductivityAndAuthority: 'to measure',
}

// Join existing IDs and economics; this adds no outlets, demand, campaign terms or automatic policies.
export function createBetaOperations(content: Content): NonNullable<Content['operations']> {
  const regions = [...content.regions].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  const roles = [...content.roles].sort((a, b) => a.role < b.role ? -1 : a.role > b.role ? 1 : 0)
  const skus = [...content.skus].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  const outlets = [...content.outlets].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  const regionOf = new Map(content.clusters.map(cluster => [cluster.id, cluster.regionId]))
  const salesCapacity = roles.find(row => row.role === 'sales')!.dailyCapacity
  const operations: NonNullable<Content['operations']> = {
    dms: {
      expansionTerms: regions.map(region => {
        const local = outlets.filter(outlet => regionOf.get(outlet.clusterId) === region.id)
        const supported = content.categories.map(category => category.storage).filter(storage => local.some(outlet =>
          outlet.storageCapabilities ? outlet.storageCapabilities[storage] : outlet.storage === storage))
        // One region has one offer: every target must handle every locally eligible sector.
        const targets = local.filter(outlet => supported.every(storage =>
          outlet.storageCapabilities ? outlet.storageCapabilities[storage] : outlet.storage === storage))
        return {
          id: `expand_${region.id}`, regionId: region.id, outletIds: targets.map(outlet => outlet.id),
          costVnd: region.weeklyRentVnd, requiredSales: Math.ceil(targets.length / salesCapacity), leadTimeDays: 7,
        }
      }),
      exclusiveTerms: regions.flatMap(region => skus.flatMap(sku => {
        const storage = content.categories.find(category => category.id === sku.categoryId)!.storage
        const outlet = outlets.find(row => regionOf.get(row.clusterId) === region.id
          && (row.storageCapabilities ? row.storageCapabilities[storage] : row.storage === storage))
        return outlet ? [{
          id: `exclusive_${region.id}_${sku.id}`, txId: `exclusive_fee_${region.id}_${sku.id}`,
          outletId: outlet.id, skuId: sku.id, costVnd: sku.wholesalePriceVnd * 7, durationDays: 7,
        }] : []
      })),
    },
    hrms: {
      staffingRules: roles.map(row => ({
        role: row.role, hireDelayDays: 7, hireCostPerHeadVnd: row.baseWeeklyWageVnd,
        transferDelayDays: 7, transferCostPerHeadVnd: Math.ceil(row.baseWeeklyWageVnd / 7),
        severancePerHeadVnd: row.baseWeeklyWageVnd * 2,
      })),
      regionLimits: regions.flatMap(region => roles.map(row => ({
        regionId: region.id, role: row.role,
        maxHeadcount: region.outletCount * content.startingWorkforce[row.role],
      }))),
      advancedContent: {
        expertProfiles: roles.map(row => ({
          id: `expert_${row.role}`, role: row.role, hireCostVnd: row.baseWeeklyWageVnd * 2,
          hireDelayDays: 7, weeklyWageVnd: row.baseWeeklyWageVnd * 2, capacityBonusBps: 2000,
        })),
        trainingPrograms: roles.map(row => ({
          id: `training_${row.role}`, role: row.role, costPerHeadVnd: Math.ceil(row.baseWeeklyWageVnd / 2),
          durationDays: 7, capacityBonusBps: 1000, requiresExpert: false, requiresManager: false,
        })),
        managerRules: roles.map(row => ({
          id: `manager_${row.role}`, role: row.role, appointmentCostVnd: Math.ceil(row.baseWeeklyWageVnd / 2),
          weeklyAllowanceVnd: Math.ceil(row.baseWeeklyWageVnd / 4), teamCapacityBonusBps: 1000, requiresExpert: false,
        })),
        kpiPlans: roles.map(row => ({
          id: `kpi_${row.role}`, role: row.role, targetPerHead: row.dailyCapacity * 7,
          bonusPerHeadVnd: Math.ceil(row.baseWeeklyWageVnd / 10), requiresManager: false,
        })),
        retentionPlans: roles.map(row => ({
          id: `retention_${row.role}`, role: row.role, weeklyCostPerHeadVnd: Math.ceil(row.baseWeeklyWageVnd / 20),
          churnReductionBps: 5000,
        })),
        churnBpsByRole: { sales: 100, warehouse: 100, admin: 100 }, capacityBonusCapBps: 6000,
        executiveProfiles: (['CFO', 'COO', 'CCO', 'CTO'] as const).map(title => {
          const role = title === 'COO' ? 'warehouse' : title === 'CCO' ? 'sales' : 'admin'
          const wage = roles.find(row => row.role === role)!.baseWeeklyWageVnd
          return {
            id: `executive_${title.toLowerCase()}`, title, role, hireCostVnd: wage * 4,
            hireDelayDays: 7, weeklyWageVnd: wage * 4, capacityBonusBps: 2000,
            allowedActions: title === 'COO' || title === 'CCO' ? ['HIRE', 'TRANSFER_STAFF'] : ['HIRE'],
          }
        }),
      },
    },
  }
  return ContentSchema.parse({ ...content, operations }).operations!
}
