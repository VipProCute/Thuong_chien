import type { MyMatch } from '../../api/client.ts'
import './home.css'

export interface HomeScreenProps {
  onPve(): void
  onPvp(): void
  onSignIn(): void
  matches?: MyMatch[] | null
  matchesLoading?: boolean
  matchesFailed?: boolean
  onRetryMatches?(): void
}

const controlStyle = { minHeight: 'var(--tc-touch)' }
const phaseLabel: Record<MyMatch['phase'], string> = {
  SETUP: 'Chọn khu', PREPARE: 'Chuẩn bị', LOCKED: 'Đã chốt', RESOLVING: 'Đang chạy', REPORT: 'Báo cáo', FINISHED: 'Kết thúc',
}

function relativeTime(updatedAt: number, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - updatedAt) / 60_000))
  if (minutes < 1) return 'Vừa xong'
  if (minutes < 60) return `${minutes} phút trước`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} giờ trước`
  const days = Math.floor(hours / 24)
  return `${days} ngày trước`
}

function MatchRow({ match }: { match: MyMatch }) {
  return <li className="tc-home__match">
    <div className="tc-home__match-info">
      <strong>{match.mode === 'STANDARD_PVE' ? 'Chơi với máy' : 'Chơi nhiều người'}</strong>
      <span>Tuần {Math.max(1, match.round)}/12 · {phaseLabel[match.phase]}</span>
      <time dateTime={new Date(match.updatedAt).toISOString()}>{relativeTime(match.updatedAt)}</time>
    </div>
    <a className="tc-btn tc-btn--primary tc-home__continue" href={`?match=${encodeURIComponent(match.matchId)}`}>Tiếp tục</a>
  </li>
}

function ContinueMatches({ matches, loading }: { matches?: MyMatch[] | null; loading: boolean }) {
  if (loading) return <section className="tc-home__matches" aria-label="Tiếp tục trận" aria-busy="true"><h2 className="tc-home__matches-title">Tiếp tục trận</h2><div className="tc-home__skeleton" role="status"><span /><span /><i /></div></section>
  if (!matches?.length) return null
  const unfinished = matches.filter(match => match.phase !== 'FINISHED').slice(0, 5)
  const finished = matches.filter(match => match.phase === 'FINISHED')
  if (!unfinished.length && !finished.length) return null
  return <section className="tc-home__matches" aria-label="Các trận của bạn">
    {unfinished.length > 0 && <><h2 className="tc-home__matches-title">Tiếp tục trận</h2><ul className="tc-home__match-list">{unfinished.map(match => <MatchRow key={match.matchId} match={match} />)}</ul></>}
    {finished.length > 0 && <details className="tc-home__finished"><summary>Xem trận đã xong ({finished.length})</summary><ul className="tc-home__match-list">{finished.map(match => <MatchRow key={match.matchId} match={match} />)}</ul></details>}
  </section>
}

export default function HomeScreen({ onPve, onPvp, onSignIn, matches, matchesLoading = false, matchesFailed = false, onRetryMatches }: HomeScreenProps) {
  return <main className="tc-home">
    <header className="tc-home__intro">
      <span className="tc-home__mark" aria-hidden="true">TC</span>
      <div><h1 className="tc-home__title">Thương Chiến Online</h1><p className="tc-home__pitch">Điều hành nhà phân phối hàng tiêu dùng trong 12 tuần.</p></div>
    </header>
    {matchesFailed && !matchesLoading ? <section className="tc-home__matches" aria-label="Các trận của bạn"><h2 className="tc-home__matches-title">Tiếp tục trận</h2><p role="alert">Không tải được danh sách trận. Vui lòng thử lại.</p><button type="button" className="tc-btn" style={controlStyle} onClick={onRetryMatches}>Thử lại</button></section> : <ContinueMatches matches={matches} loading={matchesLoading} />}
    <section className="tc-home__choices" aria-label="Chọn cách chơi">
      <article className="tc-card tc-card--primary tc-home__card">
        <header className="tc-card__head"><div><h2 className="tc-card__title">Chơi với máy</h2><p className="tc-card__sub">1 người + 3 NPC</p></div><span className="tc-home__icon" aria-hidden="true">↗</span></header>
        <div className="tc-card__body tc-stack"><p>Điều hành doanh nghiệp của bạn và cạnh tranh với các nhà phân phối do máy điều khiển.</p><button type="button" className="tc-btn tc-btn--primary tc-btn--block" style={controlStyle} onClick={onPve}>Bắt đầu chơi</button></div>
      </article>
      <article className="tc-card tc-home__card">
        <header className="tc-card__head"><div><h2 className="tc-card__title">Chơi nhiều người</h2><p className="tc-card__sub">2–8 người · mã mời</p></div><span className="tc-home__icon tc-home__icon--blue" aria-hidden="true">⌘</span></header>
        <div className="tc-card__body tc-stack"><p>Tạo phòng hoặc tham gia bạn bè bằng mã mời. Ghế trống sẽ do NPC đảm nhận.</p><button type="button" className="tc-btn tc-btn--block" style={controlStyle} onClick={onPvp}>Vào phòng chơi</button></div>
      </article>
      <article className="tc-card tc-home__card tc-home__card--signin">
        <header className="tc-card__head"><div><h2 className="tc-card__title">Đăng nhập</h2><p className="tc-card__sub">Đăng nhập bằng email, không cần mật khẩu</p></div></header>
        <div className="tc-card__body tc-stack"><p className="tc-home__muted">Không bắt buộc khi chơi thử</p><button type="button" className="tc-btn tc-btn--ghost tc-btn--block" style={controlStyle} onClick={onSignIn}>Đăng nhập</button></div>
      </article>
    </section>
    <footer className="tc-home__foot">Thương Chiến Online <span aria-hidden="true">·</span> Một tuần, một quyết định.</footer>
  </main>
}
