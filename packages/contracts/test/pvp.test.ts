import { expect, it } from 'vitest'
import {
  CreateMatchRequestSchema, CreateRoomRequestSchema, DisplayNameSchema, InviteCodeSchema, JoinRoomRequestSchema,
  MatchConfigSchema, MatchStateSchema, OwnerMatchStateSchema, ReportAckRequestSchema, RoomResponseSchema,
  RoomViewSchema, WeeklyReportSchema, fixtureInventoryCase, fixtureMatchConfig,
} from '../src/index.ts'

const state = fixtureInventoryCase.state
const signal = { companyId: 'rival', name: 'Rival', regionId: null, categoryId: null, observedPrices: [], marketShareBps: null, activeOutletCount: 0 }
const owner = {
  matchId: state.matchId, contentVersion: state.contentVersion, round: state.round, phase: state.phase,
  phaseDeadline: state.phaseDeadline, version: state.version, company: state.companies[0], competitors: [],
  inventoryLots: state.inventoryLots, purchaseOrders: [], gtOrders: state.gtOrders, receivables: [], payables: [], ledgerBalances: state.ledgerBalances[0],
}
const report = {
  matchId: state.matchId, companyId: state.companies[0].id, round: 1,
  kpi: { cash: 0, profitLastWeek: 0, marketShareBps: null }, alerts: [], clusterSku: [],
  revenue: 0, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0, competitors: [], marketNews: [],
}
const seat = { name: 'Player', ready: false, connected: true, you: true }
const room = { matchId: state.matchId, status: 'LOBBY', isHost: true, seats: [seat], inviteCode: 'ABCDEFGH' }

it('preserves PvE inputs while accepting PvP and eight companies', () => {
  expect(MatchConfigSchema.parse(fixtureMatchConfig)).toEqual(fixtureMatchConfig)
  expect(MatchConfigSchema.parse({ ...fixtureMatchConfig, mode: 'PVP' }).mode).toBe('PVP')
  expect(MatchConfigSchema.safeParse({ ...fixtureMatchConfig, mode: 'COOP' }).success).toBe(false)
  const { mode: _mode, ...withoutMode } = fixtureMatchConfig
  expect(MatchConfigSchema.safeParse(withoutMode).success).toBe(false)
  expect(CreateMatchRequestSchema.safeParse({ contentVersion: state.contentVersion, mode: 'PVP' }).success).toBe(false)
  for (const count of [4, 8, 9]) {
    const value = { ...state, companies: Array.from({ length: count }, (_, i) => ({ ...state.companies[0], id: `company_${i}` })) }
    expect(MatchStateSchema.safeParse(value).success).toBe(count <= 8)
    if (count <= 8) expect(MatchStateSchema.parse(value)).toEqual(value)
  }
})

it('supports seven competitors in both owner and report while retaining legacy outputs', () => {
  for (const count of [3, 7, 8]) {
    const competitors = Array.from({ length: count }, (_, i) => ({ ...signal, companyId: `rival_${i}` }))
    const projection = { ...owner, competitors }
    const weekly = { ...report, competitors }
    expect(OwnerMatchStateSchema.safeParse(projection).success).toBe(count <= 7)
    expect(WeeklyReportSchema.safeParse(weekly).success).toBe(count <= 7)
    if (count <= 7) {
      expect(OwnerMatchStateSchema.parse(projection)).toEqual(projection)
      expect(WeeklyReportSchema.parse(weekly)).toEqual(weekly)
    }
  }
  expect(OwnerMatchStateSchema.parse({ ...owner, room }).room).toEqual(room)
})

it('validates room seat identity, bounds, secrets and deadline', () => {
  expect(RoomViewSchema.parse(room)).toEqual(room)
  expect(RoomViewSchema.safeParse({ ...room, isHost: false, inviteCode: undefined }).success).toBe(true)
  expect(RoomViewSchema.safeParse({ ...room, seats: [seat, ...Array(7).fill({ ...seat, you: false })], reportDeadline: 0 }).success).toBe(true)
  for (const patch of [
    { seats: [] }, { seats: [{ ...seat, you: false }] }, { seats: [seat, seat] },
    { seats: [seat, ...Array(8).fill({ ...seat, you: false })] }, { isHost: false },
    { extra: true }, { seats: [{ ...seat, ownerId: 'secret' }] },
    ...[null, -1, 0.5, Number.MAX_SAFE_INTEGER + 1].map(reportDeadline => ({ reportDeadline })),
  ]) expect(RoomViewSchema.safeParse({ ...room, ...patch }).success).toBe(false)
})

it('preserves legacy room outputs and accepts the optional owner setup pick', () => {
  expect(RoomViewSchema.parse(room)).toEqual(room)
  expect(RoomResponseSchema.parse({ room })).toEqual({ room })
  expect(OwnerMatchStateSchema.parse({ ...owner, room })).toEqual({ ...owner, room })
  const setupRoom = { ...room, status: 'SETUP', yourPick: { regionId: 'an_phu', categoryId: 'C07' } }
  expect(RoomViewSchema.parse(setupRoom)).toEqual(setupRoom)
  expect(RoomResponseSchema.parse({ room: setupRoom })).toEqual({ room: setupRoom })
  expect(OwnerMatchStateSchema.parse({ ...owner, room: setupRoom }).room).toEqual(setupRoom)
})

it('validates both setup pick IDs and rejects extra pick fields', () => {
  for (const yourPick of [
    null, {}, { regionId: 'an_phu' }, { categoryId: 'C07' },
    { regionId: '', categoryId: 'C07' }, { regionId: 'an phu', categoryId: 'C07' },
    { regionId: 'x'.repeat(81), categoryId: 'C07' }, { regionId: 1, categoryId: 'C07' },
    { regionId: 'an_phu', categoryId: '' }, { regionId: 'an_phu', categoryId: 'C 07' },
    { regionId: 'an_phu', categoryId: 'x'.repeat(81) }, { regionId: 'an_phu', categoryId: 7 },
    { regionId: 'an_phu', categoryId: 'C07', companyId: 'other' },
  ]) expect(RoomViewSchema.safeParse({ ...room, status: 'SETUP', yourPick }).success).toBe(false)
})

it('validates room request, response and acknowledgement boundaries', () => {
  for (const code of ['ABCDEFGH', '23456789', 'JKLMNPQR']) expect(InviteCodeSchema.safeParse(code).success).toBe(true)
  for (const code of ['ABCDEFGO', 'ABCDEFG0', 'ABCDEFGI', 'ABCDEFG1', 'abcdefgh', 'ABCDEFG']) expect(InviteCodeSchema.safeParse(code).success).toBe(false)
  expect(DisplayNameSchema.parse('  Player  ')).toBe('Player')
  expect(DisplayNameSchema.parse('x'.repeat(40))).toHaveLength(40)
  for (const name of ['', '   ', 'x'.repeat(41)]) expect(DisplayNameSchema.safeParse(name).success).toBe(false)
  expect(CreateRoomRequestSchema.parse({ contentVersion: state.contentVersion, displayName: ' Player ' }).displayName).toBe('Player')
  expect(JoinRoomRequestSchema.parse({ inviteCode: room.inviteCode, displayName: ' Player ' }).displayName).toBe('Player')
  expect(RoomResponseSchema.parse({ room })).toEqual({ room })
  expect(ReportAckRequestSchema.parse({ round: 1 })).toEqual({ round: 1 })
  for (const [schema, input] of [
    [CreateRoomRequestSchema, { contentVersion: state.contentVersion, displayName: 'Player', extra: true }],
    [JoinRoomRequestSchema, { inviteCode: room.inviteCode, displayName: 'Player', extra: true }],
    [RoomResponseSchema, { room, extra: true }], [ReportAckRequestSchema, { round: 1, extra: true }],
    [ReportAckRequestSchema, { round: 0 }], [ReportAckRequestSchema, { round: 53 }],
  ] as const) expect(schema.safeParse(input).success).toBe(false)
})
