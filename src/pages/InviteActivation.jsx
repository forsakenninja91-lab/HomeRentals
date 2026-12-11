// Screen 2 (Figma "2. Invite Code Activation"): first-time tenant sets phone, invite code and PIN.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, saveSession } from '../api.js';
import { BackHeader } from '../components/Headers.jsx';

export default function InviteActivation() {
  const navigate = useNavigate();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const session = await api('/activate', { method: 'POST', body: { phone, code, pin } });
      saveSession(session);
      navigate('/tenant', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app">
      <BackHeader backTo="/" backLabel="Back to login" title="Activate account" subtitle="First-time tenant setup" />

      <section className="card card--roomy stack" style={{ gap: 16 }}>
        <p className="invite-note">
          Enter the 6-digit invite code shared by your landlord and choose a personal PIN to sign in.
        </p>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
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
            <span className="label-text">6-digit invite code</span>
            <input
              className="input input--mono"
              inputMode="numeric"
              maxLength={6}
              placeholder="482917"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              required
            />
            <span className="hint">Sent via WhatsApp or SMS when your room was assigned</span>
          </label>

          <label className="field">
            <span className="label-text">Choose a 4 to 6 digit PIN</span>
            <div className="input-wrap">
              {/* Figma uses a numeric-keypad icon in this field. */}
              <span className="material-symbols-outlined" style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-2)', pointerEvents: 'none' }}>
                pin
              </span>
              <input
                className="input input--icon"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={6}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                required
              />
            </div>
            <span className="hint">Use numbers only; easy for you to remember</span>
          </label>

          {error && <p className="form-error" role="alert">{error}</p>}

          <button type="submit" className="btn" disabled={busy}>
            {busy ? 'Activating…' : 'Activate account'}
          </button>
        </form>
      </section>
    </div>
  );
}
