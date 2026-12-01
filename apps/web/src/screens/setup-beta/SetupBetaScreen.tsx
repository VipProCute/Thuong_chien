import { useEffect, useRef, useState } from 'react'
import type { StartMatchRequest } from '@tc/contracts'
import { startMatch } from '../../api/client.ts'
import type { ScreenProps } from '../types.ts'
import SetupBeta from './index.tsx'
import { setupBetaFacts } from './selectors.ts'
import { isReadyShortcut } from '../setup/selectors.ts'

export default function SetupBetaScreen({ view: { state }, content, refresh }: ScreenProps) {
  const yourPick = state.room?.yourPick
  const [regionId, setRegionId] = useState<string | null>(yourPick?.regionId ?? (state.room ? null : state.company.regionId))
  const [categoryId, setCategoryId] = useState<string | null>(yourPick?.categoryId ?? (state.room ? null : state.company.categoryId))
  const [touched, setTouched] = useState(false)
  const [submitted, setSubmitted] = useState<StartMatchRequest | null>(yourPick ?? null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ message: string; refreshOnly: boolean } | null>(null)
  const inFlight = useRef(false)
  const facts = setupBetaFacts(content)
  useEffect(() => {
    if (yourPick && !touched) {
      setRegionId(yourPick.regionId)
      setCategoryId(yourPick.categoryId)
      setSubmitted(yourPick)
    }
  }, [yourPick?.regionId, yourPick?.categoryId, touched])
  const submit = async (selection: StartMatchRequest) => {
    if (inFlight.current || state.phase !== 'SETUP'
      || !content.regions.some(region => region.id === selection.regionId && region.open)
      || !content.categories.some(category => category.id === selection.categoryId)
      || facts.industryLocks[selection.regionId]?.[selection.categoryId]) return
    inFlight.current = true
    setPending(true)
    setError(null)
    let accepted = false
    try {
      await startMatch(state.matchId, selection)
      accepted = true
      setSubmitted(selection)
      await refresh()
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Vui lòng thử lại.'
      setError({ message: accepted ? `Đã gửi lựa chọn nhưng chưa cập nhật được trận đấu. ${message}` : `Không thể gửi lựa chọn. ${message}`, refreshOnly: accepted })
    } finally { inFlight.current = false; setPending(false) }
  }
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.isComposing && isReadyShortcut(event) && regionId && categoryId) {
        event.preventDefault()
        void submit({ regionId, categoryId })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })
  const retry = async () => {
    if (!error?.refreshOnly) {
      if (regionId && categoryId) await submit({ regionId, categoryId })
      return
    }
    if (inFlight.current) return
    inFlight.current = true
    setPending(true)
    try { await refresh(); setError(null) }
    catch (cause) { setError({ message: cause instanceof Error ? cause.message : 'Không thể cập nhật trận đấu. Vui lòng thử lại.', refreshOnly: true }) }
    finally { inFlight.current = false; setPending(false) }
  }
  return <SetupBeta content={content} {...facts} selectedRegionId={regionId} selectedIndustryId={categoryId}
    pending={pending} submitted={Boolean(state.room && submitted?.regionId === regionId && submitted?.categoryId === categoryId)}
    submitError={error?.message} onRetrySubmit={() => { void retry() }}
    confirmLockReason={state.phase !== 'SETUP' ? 'Đã kết thúc chọn khu và ngành' : undefined}
    onSelectRegion={id => { if (!inFlight.current) { setTouched(true); setRegionId(id); setError(null) } }}
    onSelectIndustry={id => { if (!inFlight.current) { setTouched(true); setCategoryId(id); setError(null) } }}
    onConfirm={selection => { void submit(selection) }} />
}
