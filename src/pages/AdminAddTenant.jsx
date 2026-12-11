// Screen 9 (Figma "9. Admin Add Tenant"): create a single-use invite code for a vacant room.
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, shortDay } from '../api.js';
import { useApiData } from '../hooks.js';
import { BackHeader } from '../components/Headers.jsx';
import StatusPill from '../components/StatusPill.jsx';
import Icon from '../components/Icon.jsx';

export default function AdminAddTenant() {
  const { id } = useParams();
  const { data, error, loading } = useApiData(`/admin/rooms/${id}`);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [invite, setInvite] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  if (loading) return <div className="app loading">Loading…</div>;
  if (error) return <div className="app"><p className="form-error">{error}</p></div>;

  const { room } = data;

  async function createInvite(e) {
    e.preventDefault();
    setMessage('');
    setBusy(true);
    try {
      const result = await api(`/admin/rooms/${room.id}/invite`, { method: 'POST', body: { name, phone } });
      setInvite(result);
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  // Opens WhatsApp with the invite code pre-filled for the tenant.
  function shareOnWhatsApp() {
    const digits = phone.replace(/\D/g, '');
    const text = `Your invite code for Room ${invite.roomNumber} is ${invite.code}. Use it on the Home Rentals app to activate your account. It expires in 48 hours.`;
    window.open(`https://wa.me/${digits}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  }

  return (
    <div className="app">
      <BackHeader
        backTo="/admin"
        backLabel="Back to rooms"
        title="Add tenant"
        subtitle={`Room ${room.number} · ${room.tenantName ? 'Occupied' : 'Currently vacant'}`}
        right={<StatusPill status="vacant" />}
      />

      <div className="stack">
        <form className="card card--roomy stack" style={{ gap: 16 }} onSubmit={createInvite}>
          <label className="field">
            <span className="label-text">Tenant full name</span>
            <input
              className="input"
              placeholder="e.g., Nikhil Sharma"
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </label>
          <label className="field">
            <span className="label-text">Phone number</span>
            <input
              className="input"
              type="tel"
              inputMode="tel"
              placeholder="+91 97412 88304"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
            />
          </label>
          {message && <p className="form-error" role="alert">{message}</p>}
          <button type="submit" className="btn" disabled={busy || Boolean(room.tenantName)}>
            {busy ? 'Creating…' : 'Create invite code'}
          </button>
        </form>

        {invite && (
          <section className="card card--roomy invite-box">
            <div className="invite-box__head">
              <p className="label-text muted">6-digit invite code for Room {invite.roomNumber}</p>
              <p className="hint">Valid for 48 hours · Single use</p>
              <p className="hint">Expires {shortDay(invite.expiresAt.slice(0, 10))}</p>
            </div>
            <div className="invite-code" aria-label={`Invite code ${invite.code}`}>{invite.code}</div>
            <button type="button" className="btn btn-whatsapp" onClick={shareOnWhatsApp}>
              <Icon name="chat" size={18} />
              Share on WhatsApp
            </button>
          </section>
        )}
      </div>
    </div>
  );
}
