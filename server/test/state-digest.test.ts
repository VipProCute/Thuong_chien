import { describe, expect, it } from 'vitest'
import { stableJson, stateDigest, verifyRoundIntegrity } from '../src/state-digest.ts'

describe('persisted state digest', () => {
  it('canonicalizes object key order and detects a one-VND change', () => {
    expect(stateDigest({ b: 2, a: { cash: 100 } })).toBe(stateDigest({ a: { cash: 100 }, b: 2 }))
    expect(stateDigest({ company: { cash: 100 } })).not.toBe(stateDigest({ company: { cash: 101 } }))
    expect(stableJson({ b: 2, a: 1 })).toBe('{"a":1,"b":2}')
  })

  it('detects tampered state even when the legacy FNV check collides', () => {
    const original = { company: { cash: 100 } }
    const tampered = { company: { cash: 101 } }
    const saved = { state_hash: 'simulated-fnv-collision', state_digest: stateDigest(original) }
    expect(() => verifyRoundIntegrity(saved, { stateHash: saved.state_hash, state: tampered })).toThrow('SHA-256 digest mismatch')
  })

  it('accepts and checks legacy FNV-only rows without a digest', () => {
    expect(() => verifyRoundIntegrity({ state_hash: 'legacy-fnv' }, { stateHash: 'legacy-fnv', state: { cash: 1 } })).not.toThrow()
    expect(() => verifyRoundIntegrity({ state_hash: 'legacy-fnv' }, { stateHash: 'changed-fnv', state: { cash: 1 } })).toThrow('FNV hash mismatch')
  })
})
