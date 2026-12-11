// Screen 8 (Figma "8. Admin Room Detail"): rent, charges, total due, room actions.
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, money } from '../api.js';
import { useApiData } from '../hooks.js';
import { BackHeader } from '../components/Headers.jsx';
import StatusPill from '../components/StatusPill.jsx';
import NavBar from '../components/NavBar.jsx';

export default function AdminRoomDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, error, loading, reload } = useApiData(`/admin/rooms/${id}`);
  const [rent, setRent] = useState(null);
  const [newLabel, setNewLabel] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  if (loading) return <div className="app loading">Loading…</div>;
  if (error) return <div className="app"><p className="form-error">{error}</p></div>;

  const { room, bill, periodLabel } = data;
  const monthName = periodLabel.split(' ')[0];
  const occupied = Boolean(room.tenantName);
  const currentRent = rent ?? String(room.rent);

  // Run an action, show its error or success message, then refresh the room.
  async function run(action, okMessage = '') {
    setMessage('');
    setBusy(true);
    try {
      await action();
      if (okMessage) setMessage(okMessage);
      setRent(null);
      reload();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  const saveRent = () => run(() => api(`/admin/rooms/${room.id}/rent`, { method: 'PUT', body: { rent: Number(currentRent) } }), 'Draft rent saved.');
  const publishRent = () => run(() => api(`/admin/rooms/${room.id}/publish`, { method: 'POST' }), `Rent submitted to Room ${room.number} for ${monthName}.`);
  const addCharge = (e) => {
    e.preventDefault();
    run(async () => {
      await api(`/admin/rooms/${room.id}/charges`, { method: 'POST', body: { label: newLabel, amount: Number(newAmount) } });
      setNewLabel('');
      setNewAmount('');
    }, 'Charge added.');
  };
  const removeCharge = (chargeId) => run(() => api(`/admin/charges/${chargeId}`, { method: 'DELETE' }), 'Charge removed.');
  const markPaid = () => run(() => api(`/admin/rooms/${room.id}/mark-paid`, { method: 'POST' }), 'Marked as paid.');
  const toggleOverdue = () => run(
    () => api(`/admin/rooms/${room.id}/flag-overdue`, { method: 'POST' }),
    bill.status === 'overdue' ? 'Overdue flag removed.' : 'Flagged as overdue.',
  );
  const toggleSuspend = () => run(() => api(`/admin/rooms/${room.id}/suspend`, { method: 'POST' }),
    room.suspended ? 'Login restored.' : 'Login suspended.');

  async function removeTenant() {
    if (!window.confirm(`Remove ${room.tenantName} from Room ${room.number}?`)) return;
    setBusy(true);
    try {
      await api(`/admin/rooms/${room.id}/remove-tenant`, { method: 'POST' });
      navigate('/admin', { replace: true });
    } catch (err) {
      setMessage(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="app">
      <BackHeader
        backTo="/admin"
        backLabel="Back to rooms"
        title={`Room ${room.number}`}
        subtitle={occupied ? `${room.tenantName} · ${room.phone ?? 'No phone yet'}` : 'Currently vacant'}
        right={<StatusPill status={room.status} />}
      />

      <div className="stack">
        <section className="card" style={{ padding: 17 }}>
          <label className="field">
            <span className="label-text">Monthly rent (₹)</span>
            <div className="rent-edit">
              <input
                className="input"
                inputMode="numeric"
                value={currentRent}
                disabled={bill?.published}
                onChange={(e) => setRent(e.target.value.replace(/\D/g, ''))}
              />
              <button type="button" className="btn btn--tint btn--sm" disabled={busy || bill?.published} onClick={saveRent}>
                Save draft
              </button>
            </div>
          </label>
          {occupied && bill && (
            <>
              <p className="hint" style={{ marginTop: 10 }}>
                {bill.published
                  ? `Submitted to the tenant for ${periodLabel}.`
                  : `Draft only — not visible to the tenant for ${periodLabel}.`}
              </p>
              <button
                type="button"
                className="btn btn--sm"
                disabled={busy || bill.status === 'paid' || bill.status === 'awaiting_confirmation'}
                onClick={publishRent}
              >
                {bill.published ? 'Re-submit rent for this month' : 'Submit rent to tenant'}
              </button>
            </>
          )}
        </section>

        {occupied && bill && (
          <section className="card stack" style={{ gap: 12 }}>
            <h2 className="section-title">{monthName} charges</h2>

            {bill.charges.length === 0 && <p className="hint">No extra charges this month.</p>}
            {bill.charges.map((c) => (
              <div className="charge-row" key={c.id}>
                <div>
                  <p className="charge-row__label">{c.label}</p>
                  <p className="charge-row__amount">{money(c.amount)}</p>
                </div>
                <button type="button" className="btn btn--ghost-danger" disabled={busy || bill.published} onClick={() => removeCharge(c.id)}>
                  Remove
                </button>
              </div>
            ))}

            <form className="charge-add" onSubmit={addCharge}>
              <input
                className="input"
                placeholder="Charge name"
                value={newLabel}
                maxLength={60}
                disabled={bill.published}
                onChange={(e) => setNewLabel(e.target.value)}
                required
              />
              <input
                className="input"
                inputMode="numeric"
                placeholder="₹"
                value={newAmount}
                disabled={bill.published}
                onChange={(e) => setNewAmount(e.target.value.replace(/\D/g, ''))}
                required
              />
              <button type="submit" className="btn btn--tint btn--sm" disabled={busy || bill.published}>
                Add charge
              </button>
            </form>

            <div className="total-row">
              <span className="label-text" style={{ fontSize: 16, lineHeight: '22px' }}>Total due</span>
              <span className="money-md" style={{ margin: 0 }}>{money(bill.total)}</span>
            </div>
          </section>
        )}

        {message && <p className="hint" role="status">{message}</p>}

        {occupied && (
          <section className="actions-stack">
            <button type="button" className="btn" disabled={busy || bill?.status === 'paid'} onClick={markPaid}>
              Mark paid
            </button>
            <div className="actions-split">
              <button
                type="button"
                className={`btn btn--sm ${bill.status === 'overdue' ? 'btn--outline' : 'btn--soft'}`}
                style={{ width: '100%' }}
                disabled={busy || bill.status === 'paid' || bill.status === 'awaiting_confirmation'}
                onClick={toggleOverdue}
              >
                {bill.status === 'overdue' ? 'Remove overdue flag' : 'Flag overdue'}
              </button>
              <button type="button" className="btn btn--outline btn--sm" style={{ width: '100%' }} disabled={busy} onClick={toggleSuspend}>
                {room.suspended ? 'Restore login' : 'Suspend login'}
              </button>
            </div>
            <button type="button" className="btn btn--danger" disabled={busy} onClick={removeTenant}>
              Remove tenant
            </button>
          </section>
        )}
      </div>

      <NavBar role="admin" />
    </div>
  );
}
