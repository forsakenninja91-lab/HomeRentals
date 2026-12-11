// Screen 1 (Figma "1. Login"): tenant/admin tabs, phone + PIN, link to invite-code activation.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, saveSession } from '../api.js';
import Icon from '../components/Icon.jsx';
import { PageFooter } from '../components/Headers.jsx';

export default function Login() {
  const navigate = useNavigate();
  const [role, setRole] = useState('tenant');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const session = await api('/login', { method: 'POST', body: { role, phone, pin } });
      saveSession(session);
      navigate(session.role === 'admin' ? '/admin' : '/tenant', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app auth">
      <div className="brand">
        <div className="brand-mark">
          <Icon name="cottage" size={22} filled />
        </div>
        <h1 className="brand-title">Home Rentals</h1>
        <p className="brand-sub">Shanti Nilaya · 12 Rooms</p>
      </div>

      <section className="card card--roomy" aria-label="Sign in">
        <div className="segmented" role="tablist" aria-label="Sign in as">
          <button
            type="button"
            role="tab"
            aria-selected={role === 'tenant'}
            className={`segmented__tab${role === 'tenant' ? ' segmented__tab--on' : ''}`}
            onClick={() => setRole('tenant')}
          >
            Tenant
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={role === 'admin'}
            className={`segmented__tab${role === 'admin' ? ' segmented__tab--on' : ''}`}
            onClick={() => setRole('admin')}
          >
            Admin
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 24 }}>
          <label className="field">
            <span className="label-text">Phone number</span>
            <input
              className="input"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="+91 98450 72310"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
            />
          </label>

          <label className="field">
            <span className="label-text">PIN</span>
            <div className="input-wrap">
              <Icon name="lock" size={18} />
              <input
                className="input input--icon"
                type="password"
                inputMode="numeric"
                autoComplete="current-password"
                maxLength={6}
                placeholder="Enter 4–6 digit PIN"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                required
              />
            </div>
          </label>

          {error && <p className="form-error" role="alert">{error}</p>}

          <button type="submit" className="btn" disabled={busy}>
            {busy ? 'Signing in…' : 'Log in'}
          </button>

          {/* TODO: confirm from Figma — the Admin tab has no separate frame; it reuses this form. */}
          {role === 'tenant' && (
            <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 4 }}>
              <Link to="/activate" className="btn-link">First time? Use invite code</Link>
            </div>
          )}
        </form>
      </section>

      <PageFooter>Need help signing in? Contact owner Rajeshwar Rao.</PageFooter>
    </div>
  );
}
