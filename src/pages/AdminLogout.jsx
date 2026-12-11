import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, clearSession } from '../api.js';
import Icon from '../components/Icon.jsx';
import NavBar from '../components/NavBar.jsx';

export default function AdminLogout({ role = 'admin' }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const portalHome = role === 'admin' ? '/admin' : '/tenant';
  const portalName = role === 'admin' ? 'admin' : 'tenant';

  async function handleLogout() {
    setBusy(true);
    try {
      await api('/logout', { method: 'POST' });
    } catch {
      // The local session is cleared even if the server request fails.
    }
    clearSession();
    navigate('/', { replace: true });
  }

  return (
    <div className="app">
      <main className="stack" style={{ paddingTop: 24 }}>
        <section className="card card--roomy logout-card" aria-labelledby="logout-title">
          <div className="logout-card__icon">
            <Icon name="logout" size={28} />
          </div>
          <h1 id="logout-title" className="title title--sm">Log out</h1>
          <p className="subtitle">Are you sure you want to log out of the {portalName} portal?</p>
          <div className="logout-card__actions">
            <button
              type="button"
              className="btn btn--outline"
              onClick={() => navigate(portalHome, { replace: true })}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn--danger"
              onClick={handleLogout}
              disabled={busy}
            >
              {busy ? 'Logging out…' : 'Log out'}
            </button>
          </div>
        </section>
      </main>
      <NavBar role={role} />
    </div>
  );
}
