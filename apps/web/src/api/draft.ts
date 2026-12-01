import { useCallback, useEffect, useRef, useState } from 'react'
import { CommandSchema } from '@tc/contracts'
import type { Command, PutDraftResponse } from '@tc/contracts'
import { ApiError, putDraft } from './client.ts'

export type DraftStatus = 'idle' | 'saving' | 'saved' | 'conflict' | 'error'
type DraftAction = { type: 'add' | 'replace'; command: Command; targetKey?: string } | { type: 'undo' } | { type: 'clear' }
// Each edit starts a new revision; saves also rotate the request key when its expected version changes.
type DraftState = { commands: Command[]; history: Command[][]; idempotencyKey: string }

export function commandTargetKey(command: Command): string {
  switch (command.type) {
    case 'SET_PRICE_INDEX': return 'company'
    case 'SET_PRICE': case 'SET_REPLENISHMENT': return command.skuId
    case 'SET_GT_DELIVERY_LIMIT': return `${command.clusterId}:${command.skuId}`
    case 'PLACE_PO': return `${command.supplierId}:${command.skuId}`
    case 'EXPAND_OUTLETS': return command.regionId
    case 'HIRE': case 'LAYOFF': case 'SET_WAGE': return command.role
    // shortcut: Beta commands (tech, channels, risk, sector, finance) never replace each other in a draft; give each a real target when its UI is wired (T221/T242).
    default: return JSON.stringify(command)
  }
}

export function reduceDraft(state: DraftState, action: DraftAction): DraftState {
  if (action.type === 'undo') {
    if (!state.history.length) return state
    return { commands: state.history.at(-1)!, history: state.history.slice(0, -1), idempotencyKey: crypto.randomUUID() }
  }
  if (action.type === 'clear') return { commands: [], history: [...state.history, state.commands], idempotencyKey: crypto.randomUUID() }
  const target = action.type === 'replace' && action.targetKey !== undefined ? action.targetKey : commandTargetKey(action.command)
  const found = state.commands.findIndex(command => command.type === action.command.type && commandTargetKey(command) === target)
  const next = [...state.commands]
  if (found < 0) next.push(action.command)
  else next[found] = action.command
  return { commands: next, history: [...state.history, state.commands], idempotencyKey: crypto.randomUUID() }
}

function legacyStorageKey(matchId: string, round: number): string { return `tc:draft:${matchId}:${round}` }
function storageKey(matchId: string, companyId: string | undefined, round: number): string {
  return companyId === undefined ? legacyStorageKey(matchId, round) : `tc:draft:${matchId}:${companyId}:${round}`
}
function readDraft(key: string): Command[] {
  try {
    const raw = globalThis.sessionStorage?.getItem(key)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const commands = parsed.map(command => CommandSchema.safeParse(command))
    return commands.every(result => result.success) ? commands.map(result => result.data) : []
  } catch { return [] }
}

export async function saveDraft(matchId: string, round: number, expectedVersion: number, commands: Command[], idempotencyKey: string, onStatus: (status: DraftStatus) => void): Promise<PutDraftResponse | undefined> {
  onStatus('saving')
  try {
    const response = await putDraft(matchId, round, { round, expectedVersion, idempotencyKey, commands })
    onStatus('saved')
    return response
  } catch (error) {
    onStatus(error instanceof ApiError && error.status === 409 ? 'conflict' : 'error')
    return undefined
  }
}

export function loadDraft(matchId: string, companyId: string | undefined, round: number): Command[] {
  const key = storageKey(matchId, companyId, round)
  const current = readDraft(key)
  let hasCurrent = false
  try { hasCurrent = globalThis.sessionStorage?.getItem(key) !== null && globalThis.sessionStorage?.getItem(key) !== undefined } catch { /* Storage can be unavailable. */ }
  if (hasCurrent || companyId === undefined) return current
  const legacyKey = legacyStorageKey(matchId, round)
  const legacy = readDraft(legacyKey)
  if (legacy.length) {
    try {
      globalThis.sessionStorage?.setItem(key, JSON.stringify(legacy))
      globalThis.sessionStorage?.removeItem(legacyKey)
    } catch { /* Storage can be unavailable or full. */ }
  }
  return legacy
}

export function useDraft(matchId: string, round: number, version: number, companyId?: string) {
  const key = storageKey(matchId, companyId, round)
  const [state, setState] = useState<DraftState>(() => ({ commands: loadDraft(matchId, companyId, round), history: [], idempotencyKey: crypto.randomUUID() }))
  const [status, setStatus] = useState<DraftStatus>('idle')
  const [currentVersion, setCurrentVersion] = useState(version)
  const previous = useRef({ key, matchId, companyId, round })
  const lastSave = useRef<{ revisionKey: string; expectedVersion: number; idempotencyKey: string } | null>(null)
  const loadingKey = useRef(false)

  useEffect(() => {
    setCurrentVersion(version)
  }, [version])
  useEffect(() => {
    try {
      const storage = globalThis.sessionStorage
      const prefix = companyId === undefined ? `tc:draft:${matchId}:` : `tc:draft:${matchId}:${companyId}:`
      for (let i = (storage?.length ?? 0) - 1; i >= 0; i--) {
        const storedKey = storage.key(i)
        if (!storedKey?.startsWith(prefix)) continue
        const storedRound = storedKey.slice(prefix.length)
        if (/^\d+$/.test(storedRound) && Number(storedRound) < round) storage.removeItem(storedKey)
      }
    } catch { /* Storage can be unavailable. */ }
  }, [matchId, companyId, round])
  useEffect(() => {
    const old = previous.current
    if (old.key === key) return
    if (old.matchId === matchId && old.companyId === companyId && round > old.round) {
      try { globalThis.sessionStorage?.removeItem(old.key) } catch { /* Storage can be unavailable. */ }
    }
    previous.current = { key, matchId, companyId, round }
    loadingKey.current = true
    setState({ commands: loadDraft(matchId, companyId, round), history: [], idempotencyKey: crypto.randomUUID() })
    setStatus('idle')
  }, [key, matchId, companyId, round])
  useEffect(() => {
    // A key change loads the new draft before persisting its state.
    if (loadingKey.current) { loadingKey.current = false; return }
    try {
      if (state.commands.length) globalThis.sessionStorage?.setItem(key, JSON.stringify(state.commands))
      else globalThis.sessionStorage?.removeItem(key)
    } catch { /* Storage can be unavailable or full. */ }
  }, [key, state.commands])

  const apply = useCallback((action: DraftAction) => {
    setState(current => reduceDraft(current, action))
    setStatus('idle')
  }, [])
  const add = useCallback((command: Command) => apply({ type: 'add', command }), [apply])
  const replace = useCallback((type: Command['type'], targetKey: string, command: Command) => {
    if (command.type !== type) throw new TypeError('Replacement command type must match')
    apply({ type: 'replace', targetKey, command })
  }, [apply])
  const undo = useCallback(() => apply({ type: 'undo' }), [apply])
  const clear = useCallback(() => apply({ type: 'clear' }), [apply])
  const save = useCallback(async () => {
    const previous = lastSave.current
    if (previous?.revisionKey !== state.idempotencyKey || previous.expectedVersion !== currentVersion) {
      lastSave.current = {
        revisionKey: state.idempotencyKey, expectedVersion: currentVersion,
        idempotencyKey: previous?.revisionKey === state.idempotencyKey ? crypto.randomUUID() : state.idempotencyKey,
      }
    }
    const result = await saveDraft(matchId, round, currentVersion, state.commands, lastSave.current!.idempotencyKey, setStatus)
    if (result) setCurrentVersion(result.version)
    return result
  }, [currentVersion, matchId, round, state.commands, state.idempotencyKey])
  const markCommitted = useCallback(() => {
    try { globalThis.sessionStorage?.removeItem(key) } catch { /* Storage can be unavailable. */ }
  }, [key])

  return { commands: state.commands, add, replace, undo, clear, save, markCommitted, status }
}
