import { createHash } from 'node:crypto'

export const stableJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(',')}}`
  return JSON.stringify(value) ?? 'null'
}

export const stateDigest = (state: unknown): string => `sha256:${createHash('sha256').update(stableJson(state)).digest('hex')}`

export function verifyStateDigest(savedDigest: string | null | undefined, state: unknown): void {
  if (savedDigest != null && savedDigest !== stateDigest(state)) throw new Error('Persisted round SHA-256 digest mismatch')
}

export function verifyRoundIntegrity(
  saved: { state_hash: string; state_digest?: string | null },
  replay: { stateHash: string; state: unknown },
): void {
  if (saved.state_hash !== replay.stateHash) throw new Error('Persisted round FNV hash mismatch')
  verifyStateDigest(saved.state_digest, replay.state)
}
