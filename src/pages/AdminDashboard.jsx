// Screen 7 (Figma "7. Admin Dashboard"): collection summary, quick actions, room tiles.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, money } from '../api.js';
import { useApiData } from '../hooks.js';
import { PageHeader } from '../components/Headers.jsx';
import StatusPill from '../components/StatusPill.jsx';
import NavBar from '../components/NavBar.jsx';
import Icon from '../components/Icon.jsx';

export default function AdminDashboard() {
  const navigate = useNavigate();
  const summary = useApiData('/admin/summary');
  const rooms = useApiData('/admin/rooms');

  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  if (summary.loading || rooms.loading) return <div className="app loading">Loading…</div>;
  const error = summary.error || rooms.error;
  if (error) return <div className="app"><p className="form-error">{error}</p></div>;

  const s = summary.data;
  const list = rooms.data.rooms;
  const monthName = s.periodLabel.split(' ')[0];

  async function addCharge(e) {
    e.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const result = await api('/admin/charges/apply', {
        method: 'POST',
        body: { label, amount: Number(amount) },
      });
      setLabel('');
      setAmount('');
      setMessage(`Charge applied to ${result.applied} ${result.applied === 1 ? 'room' : 'rooms'}${result.skipped ? ` · ${result.skipped} skipped` : ''}.`);
      summary.reload();
      rooms.reload();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  function inviteCode() {
    const vacant = list.find((r) => r.status === 'vacant');
    if (vacant) navigate(`/admin/rooms/${vacant.id}/add-tenant`);
    else window.alert('No vacant rooms right now.');
  }

  return (
    <div className="app">
      <PageHeader eyebrow="Home Rentals · Owner" title={`${monthName} overview`} />

      <div className="stack">
        <div className="summary-grid">
          <article className="card summary-card">
            <span className="summary-card__label">Collected</span>
            <span className="summary-card__value summary-card__value--paid">{money(s.collected)}</span>
            <span className="summary-card__foot">{s.paidCount} of {s.occupied} occupied</span>
          </article>
          <article className="card summary-card">
            <span className="summary-card__label">Pending</span>
            <span className="summary-card__value summary-card__value--due">{money(s.pending)}</span>
            <span className="summary-card__foot">
              {s.pendingCount === 1 ? '1 room remaining' : `${s.pendingCount} rooms remaining`}
            </span>
          </article>
        </div>

        <div className="action-row">
          <form className="add-charge-form" onSubmit={addCharge}>
            <input
              type="text"
              placeholder="Label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              required
            />
            <input
              type="number"
              placeholder="Amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
            <button type="submit" className="action-btn" disabled={busy}>
              <Icon name="add_circle" size={16} />
              {busy ? 'Updating…' : 'Update all rooms'}
            </button>
          </form>
          <button type="button" className="action-btn action-btn--soft" onClick={inviteCode}>
            <Icon name="qr_code_2" size={16} />
            Invite code
          </button>
        </div>
        {message && <p className="global-charge-message" role="status">{message}</p>}

        <section className="list-section">
          <div className="list-section__head">
            <h2 className="section-title">All {s.totalRooms} rooms</h2>
            <span className="hint">{s.vacant} vacant</span>
          </div>

          <div className="room-grid">
            {list.map((room) => {
              const vacant = room.status === 'vacant';
              return (
                <Link
                  key={room.id}
                  to={vacant ? `/admin/rooms/${room.id}/add-tenant` : `/admin/rooms/${room.id}`}
                  className={`room-tile${vacant ? ' room-tile--vacant' : ''}`}
                >
                  <div className="room-tile__head">
                    <span className="room-tile__label">Room {room.number}</span>
                    <StatusPill status={room.status} />
                  </div>
                  {vacant ? (
                    <span className="room-tile__hint">Tap to assign</span>
                  ) : (
                    <span className="room-tile__name">{room.tenantName.split(' ')[0]}</span>
                  )}
                </Link>
              );
            })}
          </div>
        </section>
      </div>

      <NavBar role="admin" />
    </div>
  );
}
