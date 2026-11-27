import { useEffect } from 'react'

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== 'function') return false
  const element = target as HTMLElement
  return !!element.closest('input, textarea, select') || !!element.isContentEditable
}
export type Shortcuts = Partial<Record<'1' | '2' | '3' | 'm' | 'Enter' | 'Escape', () => void>>
export function useShortcuts(shortcuts: Shortcuts) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.isComposing || isTypingTarget(event.target)) return
      const key = event.key.toLowerCase() === 'm' ? 'm' : event.key as keyof Shortcuts
      const action = shortcuts[key as keyof Shortcuts]
      if (action) { event.preventDefault(); action() }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [shortcuts])
}
