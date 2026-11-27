import type { KeyboardEvent } from 'react'
import { Icon, type IconName } from '../../icons.tsx'

export type AppTab = 'dms' | 'erp' | 'hrms'
export type AppTabsProps = { active: AppTab; onChange: (tab: AppTab) => void; alerts?: Partial<Record<AppTab, boolean>> }
const tabs: { id: AppTab; icon: IconName; label: string }[] = [{ id: 'dms', icon: 'chart', label: 'DMS' }, { id: 'erp', icon: 'cash', label: 'ERP' }, { id: 'hrms', icon: 'users', label: 'HRMS' }]
function Tabs({ active, onChange, alerts, bottom = false }: AppTabsProps & { bottom?: boolean }) {
  function navigate(event: KeyboardEvent<HTMLDivElement | HTMLElement>) {
    const index = tabs.findIndex(tab => tab.id === active)
    const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1
    if (next < 0) return
    event.preventDefault()
    onChange(tabs[next]!.id)
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus()
  }
  const items = tabs.map((tab, i) => <button type="button" key={tab.id} className={bottom ? 'tc-bottomnav__item' : 'tc-tab'} role="tab" aria-selected={active === tab.id} tabIndex={active === tab.id ? 0 : -1} onClick={() => onChange(tab.id)}><Icon name={tab.icon}/><span>{tab.label}</span>{!bottom && <kbd className="tc-kbd tc-tab__key" title={`Phím tắt ${i + 1}`}>{i + 1}</kbd>}{alerts?.[tab.id] && <span className={bottom ? 'tc-bottomnav__dot' : 'tc-tab__dot'} role="img" aria-label="Có cảnh báo"/>}</button>)
  return bottom ? <nav className="tc-bottomnav" role="tablist" aria-label="Ứng dụng điều hành" onKeyDown={navigate}>{items}</nav> : <div className="tc-tabs" role="tablist" aria-label="Ứng dụng điều hành" onKeyDown={navigate}>{items}</div>
}
export function AppTabs(props: AppTabsProps) { return <Tabs {...props}/> }
export function BottomTabBar(props: AppTabsProps) { return <Tabs {...props} bottom/> }
