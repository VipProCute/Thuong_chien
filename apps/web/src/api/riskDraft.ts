import { useEffect, useRef, useState } from 'react'
import type { OwnerMatchState, PutDraftResponse } from '@tc/contracts'
import { getDraftPreview } from './client.ts'
import type { useDraft } from './draft.ts'
import type { RiskDraftSync } from './risk.ts'

// The shared preview covers tech/channels/sector; only risk-only matches need this queue.
export function useRiskDraft(state: OwnerMatchState | null, draft: ReturnType<typeof useDraft>, locked: boolean, shared: RiskDraftSync & { retry(): void }) {
  const enabled = !!(state?.risk && !state.tech && !state.channels && !state.sector && state.phase === 'PREPARE' && !locked)
  const scope = `${state?.matchId}:${state?.company.id}:${state?.round}`
  const base = JSON.stringify([state?.risk, state?.company, state?.inventoryLots])
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<(RiskDraftSync & { scope: string; base: string; commands: typeof draft.commands; attempt: number }) | null>(null)
  const queue = useRef(Promise.resolve())
  const { commands, save } = draft
  const fresh = result?.scope === scope && result.base === base && result.commands === commands && result.attempt === attempt
  useEffect(() => {
    if (!enabled || !state || fresh) return
    let active = true
    queue.current = queue.current.then(async () => {
      if (!active) return
      let rejected: PutDraftResponse['rejected'] = []
      try {
        let failure: unknown
        const saved = await save(cause => { failure = cause })
        if (!saved) throw failure ?? new Error('Không thể lưu bản nháp rủi ro.')
        rejected = saved.rejected
        if (!active) return
        const preview = (await getDraftPreview(state.matchId, state.round)).state
        if (preview.matchId !== state.matchId || preview.company.id !== state.company.id || preview.round !== state.round
          || preview.phase !== 'PREPARE' || preview.version !== saved.version || !preview.risk) throw new Error('Trạng thái đã thay đổi. Tải lại để kiểm tra rủi ro.')
        if (active) setResult({ scope, base, commands, attempt, state: preview, rejected, error: null, pending: false })
      } catch (cause) {
        if (active) setResult({ scope, base, commands, attempt, state: null, rejected, pending: false,
          error: cause instanceof Error ? cause.message : 'Không tải được bản nháp rủi ro.' })
      }
    })
    return () => { active = false }
  }, [enabled, scope, base, commands, attempt])
  if (state?.tech || state?.channels || state?.sector) {
    if (state.risk && shared.state && !shared.state.risk) return { ...shared, state: null, error: 'Bản xem trước thiếu dữ liệu rủi ro. Tải lại để thử lại.' }
    return shared
  }
  return {
    state: enabled && fresh ? result?.state ?? null : null,
    pending: enabled && !fresh,
    error: enabled && fresh ? result?.error ?? null : null,
    rejected: enabled && fresh ? result?.rejected ?? [] : [],
    retry: () => setAttempt(value => value + 1),
  }
}
