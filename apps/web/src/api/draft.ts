import { useCallback, useEffect, useState } from 'react'
import { CommandSchema } from '@tc/contracts'
import type { Command, PutDraftResponse } from '@tc/contracts'
import { ApiError, putDraft } from './client.ts'

export type DraftStatus = 'idle' | 'saving' | 'saved' | 'conflict' | 'error'
type DraftAction = { type: 'add' | 'replace'; command: Command; targetKey?: string } | { type: 'undo' } | { type: 'clear' }
type DraftState = { commands: Command[]; history: Command[][] }

export function commandTargetKey(command: Command): string {
  switch (command.type) {
    case 'SET_PRICE_INDEX': return 'company'
    case 'SET_PRICE': case 'SET_REPLENISHMENT': return command.skuId
    case 'SET_GT_DELIVERY_LIMIT': return `${command.clusterId}:${command.skuId}`
    case 'PLACE_PO': return `${command.supplierId}:${command.skuId}`
    case 'EXPAND_OUTLETS': return command.regionId
    case 'HIRE': case 'LAYOFF': case 'SET_WAGE': return command.role
  }
}

export function reduceDraft(state: DraftState, action: DraftAction): DraftState {
  if (action.type === 'undo') {
    if (!state.history.length) return state
    return { commands: state.history.at(-1)!, history: state.history.slice(0, -1) }
  }
  if (action.type === 'clear') return { commands: [], history: [...state.history, state.commands] }
  const target = action.type === 'replace' && action.targetKey !== undefined ? action.targetKey : commandTargetKey(action.command)
  const found = state.commands.findIndex(command => command.type === action.command.type && commandTargetKey(command) === target)
  const next = [...state.commands]
  if (found < 0) next.push(action.command)
  else next[found] = action.command
  return { commands: next, history: [...state.history, state.commands] }
}

function storageKey(matchId: string, round: number): string { return `tc:draft:${matchId}:${round}` }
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

export async function saveDraft(matchId: string, round: number, expectedVersion: number, commands: Command[], onStatus: (status: DraftStatus) => void): Promise<PutDraftResponse | undefined> {
  onStatus('saving')
  try {
    const response = await putDraft(matchId, round, { round, expectedVersion, idempotencyKey: crypto.randomUUID(), commands })
    onStatus('saved')
    return response
  } catch (error) {
    onStatus(error instanceof ApiError && error.status === 409 ? 'conflict' : 'error')
    return undefined
  }
}

export function useDraft(matchId: string, round: number, version: number) {
  const key = storageKey(matchId, round)
  const [state, setState] = useState<DraftState>(() => ({ commands: readDraft(key), history: [] }))
  const [status, setStatus] = useState<DraftStatus>('idle')
  const [currentVersion, setCurrentVersion] = useState(version)

  useEffect(() => {
    setCurrentVersion(version)
  }, [version])
  useEffect(() => {
    setState({ commands: readDraft(key), history: [] })
    setStatus('idle')
  }, [key])
  useEffect(() => {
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
    const result = await saveDraft(matchId, round, currentVersion, state.commands, setStatus)
    if (result) {
      setCurrentVersion(result.version)
      try { globalThis.sessionStorage?.removeItem(key) } catch { /* Storage can be unavailable. */ }
    }
    return result
  }, [currentVersion, key, matchId, round, state.commands])

  return { commands: state.commands, add, replace, undo, clear, save, status }
}
