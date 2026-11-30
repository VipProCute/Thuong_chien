import './home.css'

export interface HomeScreenProps {
  onPve(): void
  onPvp(): void
  onSignIn(): void
}

const controlStyle = { minHeight: 'var(--tc-touch)' }

export default function HomeScreen({ onPve, onPvp, onSignIn }: HomeScreenProps) {
  return <main className="tc-home">
    <header className="tc-home__intro">
      <span className="tc-home__mark" aria-hidden="true">TC</span>
      <div><h1 className="tc-home__title">Thương Chiến Online</h1><p className="tc-home__pitch">Điều hành nhà phân phối hàng tiêu dùng trong 12 tuần.</p></div>
    </header>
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
