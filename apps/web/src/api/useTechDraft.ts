import { useEffect, useRef, useState } from 'react'
import type { OwnerMatchState, PutDraftResponse } from '@tc/contracts'
import { ApiError, getDraftPreview } from './client.ts'
import type { useDraft } from './draft.ts'

type Draft = ReturnType<typeof useDraft>
type Preview = {
  scope: string
  base: string
  commands: Draft['commands']
  attempt: number
  state: OwnerMatchState | null
  rejected: PutDraftResponse['rejected']
  error: string | null
}

export function useTechDraft(state: OwnerMatchState | null, draft: Draft, locked: boolean) {
  const enabled = Boolean((state?.tech || state?.channels || state?.sector) && state?.phase === 'PREPARE' && !locked)
  const scope = `${state?.matchId}:${state?.company.id}:${state?.round}`
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Preview | null>(null)
  const queue = useRef(Promise.resolve())
  const { commands, save } = draft
  // Other PvP seats saving drafts change the shared version, not this owner's cash or board.
  const base = JSON.stringify([state?.tech, state?.channels, state?.sector, state?.dms, state?.erp, state?.hrms, state?.company, state?.inventoryLots])
  const fresh = result?.scope === scope && result.base === base && result.commands === commands && result.attempt === attempt

  useEffect(() => {
    if (!enabled || !state || fresh) return
    let active = true
    // Serialize PUTs even if an operational edit or PvP poll supersedes an in-flight preview.
    queue.current = queue.current.then(async () => {
      if (!active) return
      let rejected: PutDraftResponse['rejected'] = []
      try {
        let failure: unknown
        const saved = await save(cause => { failure = cause })
        if (!saved) throw failure ?? new Error('Không thể lưu bản nháp. Tải lại trạng thái rồi thử lại; các lệnh vẫn được giữ để hoàn tác.')
        rejected = saved.rejected
        if (!active) return
        const preview = (await getDraftPreview(state.matchId, state.round)).state
        if (preview.matchId !== state.matchId || preview.round !== state.round || preview.phase !== 'PREPARE'
          || preview.company.id !== state.company.id || preview.version !== saved.version
          || (state.tech && !preview.tech) || (state.channels && !preview.channels)
          || (state.sector && !preview.sector)
          || (state.dms && !preview.dms) || (state.erp && !preview.erp) || (state.hrms && !preview.hrms)) {
          throw new Error('Trạng thái đã thay đổi. Tải lại để xem cửa hàng mới nhất.')
        }
        if (active) setResult({ scope, base, commands, attempt, state: preview, rejected, error: null })
      } catch (error) {
        if (active) setResult({ scope, base, commands, attempt, state: null, rejected,
          error: error instanceof ApiError && error.status === 409
            ? `Bản nháp xung đột: phiên bản đã cũ. ${error.message}`
            : error instanceof Error ? error.message : 'Không tải được bản nháp công nghệ.' })
      }
    })
    return () => { active = false }
  }, [enabled, scope, base, commands, attempt])

  return {
    state: enabled && fresh ? result?.state ?? null : null,
    rejected: enabled && fresh ? result?.rejected ?? [] : [],
    error: enabled && fresh ? result?.error ?? null : null,
    pending: enabled && !fresh,
    retry: () => setAttempt(value => value + 1),
  }
}
