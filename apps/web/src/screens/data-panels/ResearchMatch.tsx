import { useEffect, useState } from 'react'
import { EmptyState, ErrorState, LoadingState } from '@tc/ui'
import { researchPanelData } from '../../api/research.ts'
import type { ScreenProps } from '../types.ts'
import DataPanels, { type HistoryWindow } from './index.tsx'

export type ResearchMatchProps = ScreenProps & {
  onBack?: () => void
  onOpenShop?: () => void
  onOpenEffects?: () => void
}

export default function ResearchMatch(props: ResearchMatchProps) {
  const { state } = props.view
  const [selectedWindow, setSelectedWindow] = useState<HistoryWindow>(state.research?.windowWeeks ?? 0)
  const [retry, setRetry] = useState<'idle' | 'loading' | 'error'>('idle')
  const refresh = () => {
    if (retry === 'loading') return
    setRetry('loading')
    void props.refresh().then(() => setRetry('idle'), () => setRetry('error'))
  }
  const header = <div className="tc-page__head"><div><h1 className="tc-page__title">DMS · Dữ liệu và dự báo</h1><p className="tc-page__sub">Chỉ dữ liệu công ty bạn và thông tin công khai; không có thông tin ngầm.</p></div></div>
  const back = props.onBack && <button type="button" className="tc-btn tc-btn--ghost" onClick={props.onBack}>Quay lại điều hành</button>
  let data: ReturnType<typeof researchPanelData> | null = null
  let invalid = false
  if (state.research && props.content.tech) {
    try {
      if (props.companyId !== state.company.id) throw new Error('Foreign research owner')
      data = researchPanelData(state, props.content.tech, selectedWindow)
    } catch { invalid = true }
  }
  useEffect(() => {
    if (data) setRetry('idle')
  }, [state.research, props.content.tech, props.companyId])
  return <div className="tc-page tc-data-screen tc-stack">
    {back}
    {retry === 'loading' ? <>{header}<LoadingState title="Đang tải dữ liệu nghiên cứu" /></>
      : retry === 'error' ? <>{header}<ErrorState title="Không tải được dữ liệu nghiên cứu" text="Sổ cái và lệnh nháp vẫn được giữ. Thử đọc lại trạng thái máy chủ." onRetry={refresh} /></>
        : invalid ? <>{header}<ErrorState title="Dữ liệu không hợp lệ" text="Không hiển thị lịch sử chưa xác thực, của công ty khác hoặc chưa đóng tuần." onRetry={refresh} /></>
          : !state.research ? <>{header}<EmptyState title="Dữ liệu nghiên cứu chưa hoạt động trong trận này" text="Máy chủ không cung cấp state.research. Không dùng dữ liệu minh họa thay thế." /></>
            : !data ? <>{header}<EmptyState title="Chưa có danh mục công nghệ" text="Chưa có cấu hình công khai để hiển thị hiệu ứng DWH, BI và Forecast." /></>
              : <DataPanels {...data} onWindowChange={window => {
                if (window <= (state.research?.windowWeeks ?? 0)) setSelectedWindow(window)
              }} onRetry={refresh} onOpenShop={props.onOpenShop} onOpenEffects={props.onOpenEffects} />}
  </div>
}
