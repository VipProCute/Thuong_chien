import { Icon } from '../../icons.tsx'

export type ReadyButtonProps = { state: 'idle' | 'confirmed' | 'locked'; onToggle: () => void }
export function ReadyButton({ state, onToggle }: ReadyButtonProps) {
  return <button type="button" className={`tc-ready tc-ready--${state}`} disabled={state === 'locked'} aria-disabled={state === 'locked' || undefined} aria-pressed={state === 'locked' ? undefined : state === 'confirmed'} onClick={onToggle}><Icon name={state === 'locked' ? 'lock' : 'check'}/><span className="tc-ready__label">{state === 'idle' ? 'Sẵn sàng' : state === 'confirmed' ? 'Đã sẵn sàng' : 'Đã chốt lệnh'}</span>{state === 'idle' ? <kbd className="tc-kbd tc-ready__hint">Enter</kbd> : state === 'confirmed' ? <span className="tc-ready__hint">Bấm để hủy</span> : null}</button>
}
