import { Outlet, Link, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { getUser, clearSession } from './api.js';

export default function App() {
  const [, tick] = useState(0);
  const nav = useNavigate();
  const user = getUser();

  window.refreshAuth = () => tick((x) => x + 1);

  return (
    <div className="layout">
      <header className="header">
        <div className="container header-inner">
          <Link to="/" className="logo">elan<span>.az</span></Link>
          <nav className="nav">
            {user ? (
              <>
                <Link to="/sevimliler" className="nav-link">❤ Sevimlilər</Link>
                <Link to="/elanlarim" className="nav-link">Elanlarım</Link>
                <button className="nav-link btn-logout" onClick={() => { clearSession(); tick((x) => x + 1); nav('/'); }}>
                  Çıxış
                </button>
              </>
            ) : (
              <Link to="/auth" className="nav-link">Giriş</Link>
            )}
            <Link to="/yeni" className="btn btn-primary">+ Yeni elan</Link>
          </nav>
        </div>
      </header>
      <main className="container main">
        <Outlet />
      </main>
      <footer className="footer">
        <div className="container">elan.az — pulsuz elanlar saytı</div>
      </footer>
    </div>
  );
}
