import type { OwnerMatchState } from '@tc/contracts'
import { riskCommandLabel, riskProps, type RiskDraftSync } from '../../api/risk.ts'
import type { useDraft } from '../../api/draft.ts'
import type { PublicContent } from '../types.ts'
import RiskScreen from './index.tsx'
import { Action, Empty, Notice, Panel } from './presentation.tsx'

export default function RiskMatch(props: {
  state: OwnerMatchState; content: PublicContent; draft: ReturnType<typeof useDraft>; sync: RiskDraftSync
  lockedReason?: string; onRetry(): void; onBack(): void; onOpenChannels?: () => void; onOpenTech?: () => void
}) {
  const p = riskProps({ ...props, onOpenChannels: props.onOpenChannels ?? props.onBack })
  return <div className="tc-page tc-risk-screen tc-stack">
    {!props.state.risk ? <><button type="button" className="tc-btn" onClick={props.onBack}>← Về điều hành</button><Empty title="Rủi ro không hoạt động trong trận này">Không có dữ liệu sự cố, thẻ hay bảo hiểm; không hiển thị số minh họa.</Empty></>
      : !props.content.risk ? <Notice title="Chưa có nội dung rủi ro" danger><button type="button" className="tc-btn" onClick={props.onRetry}>Thử lại</button></Notice>
      : <RiskScreen {...p.props} onOpenChannels={props.state.channels ? props.onOpenChannels : undefined} />}
    {props.state.risk && <section id="risk-draft" tabIndex={-1} aria-label="Lệnh nháp rủi ro">
      <Panel title="Lệnh nháp rủi ro" sub="Dùng chung thứ tự lệnh với các màn hình điều hành; tiền và hợp đồng do máy chủ xác nhận.">
        {p.error && <Notice title="Chưa xác thực bản nháp rủi ro" danger><p>{p.error}</p><button type="button" className="tc-btn" onClick={props.onRetry}>Thử lại</button></Notice>}
        {p.rejections.map((row, index) => <Notice key={index} title={riskCommandLabel(row.command as Parameters<typeof riskCommandLabel>[0], props.state, props.content)} danger>{row.reason}</Notice>)}
        {p.rows.map(row => <div className="tc-row tc-row--between tc-row--wrap" key={row.index}><span>{row.index + 1}. {row.label}</span><Action id={`risk-remove-${row.index}`} reason={p.undoReason} onClick={() => p.onRemove(row.index)}>Bỏ lệnh {row.index + 1}</Action></div>)}
        {!p.rows.length && <Empty title="Chưa có lệnh nháp rủi ro" />}
        <Action id="risk-undo" reason={p.undoReason || (!p.canUndo ? 'Chưa có thay đổi để hoàn tác.' : undefined)} onClick={p.onUndo}>Hoàn tác thay đổi cuối</Action>
      </Panel>
    </section>}
  </div>
}
