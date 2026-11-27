import { describe, expect, it, vi } from 'vitest'
import { fixtureContentMini, fixtureInventoryCase } from '@tc/contracts'
import { logitV1, makeResolveWeek, marketModels, outletReorderDay, resolveWeek, sellOutDay, type MarketModel } from '../../src/index.ts'

const { state, config } = fixtureInventoryCase
const content = fixtureContentMini

describe('market model registry and resolver', () => {
  it('ERROR registry seed=1 week=1: registers the existing functions as logit-v1', () => {
    expect(marketModels['logit-v1']).toBe(logitV1)
    expect(logitV1).toEqual({ id: 'logit-v1', sellOutDay, outletReorderDay, claims: { priceMonotone: false } })
  })

  it.each([undefined, 'missing-model', 'toString', '__proto__'])('ERROR unknown-model seed=1 week=1: empty registry rejects %s on resolve', model => {
    const resolve = makeResolveWeek({})
    expect(() => resolve(state, [], { ...config, ...(model === undefined ? {} : { marketModel: model }) }, content))
      .toThrow(`Unknown market model ${model ?? 'logit-v1'}`)
  })

  it('ERROR default-model seed=1 week=1: missing model remains logit-v1', () => {
    expect(config).not.toHaveProperty('marketModel')
    const implicit = resolveWeek(state, [], config, content)
    expect(resolveWeek(state, [], { ...config, marketModel: 'logit-v1' }, content)).toEqual(implicit)
    expect(makeResolveWeek({ 'logit-v1': logitV1 })(state, [], config, content)).toEqual(implicit)
  })

  it('ERROR model-injection seed=1 week=1: dispatches both daily operations to the selected model', () => {
    const model: MarketModel = { ...logitV1, id: 'test-model', sellOutDay: vi.fn(logitV1.sellOutDay),
      outletReorderDay: vi.fn(logitV1.outletReorderDay) }
    const resolve = makeResolveWeek({ [model.id]: model })
    const result = resolve(state, [], { ...config, marketModel: model.id }, content)
    expect(model.sellOutDay).toHaveBeenCalledTimes(7)
    expect(model.outletReorderDay).toHaveBeenCalledTimes(7)
    expect(result).toEqual(resolveWeek(state, [], config, content))
    expect(() => resolve(state, [], config, content)).toThrow('Unknown market model logit-v1')
  })
})
