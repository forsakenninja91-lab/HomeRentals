// Screen 10 (Figma "10. Admin Billing"): pending payments (mark paid / confirm) and paid list.
import { useState } from 'react';
import { api, money, firstName, shortDay } from '../api.js';
import { useApiData } from '../hooks.js';
import { PageHeader } from '../components/Headers.jsx';
import StatusPill from '../components/StatusPill.jsx';
import NavBar from '../components/NavBar.jsx';
import Icon from '../components/Icon.jsx';

export default function AdminBilling() {
  const { data, error, loading, reload } = useApiData('/admin/billing');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [roomId, setRoomId] = useState('');
  const [adjustMode, setAdjustMode] = useState('subtract');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustNote, setAdjustNote] = useState('');

  if (loading) return <div className="app loading">Loading…</div>;
  if (error) return <div className="app"><p className="form-error">{error}</p></div>;

  async function run(action, okMessage) {
    setMessage('');
    setBusy(true);
    try {
      await action();
      if (okMessage) setMessage(okMessage);
      reload();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  const toggleStatus = (row, status) =>
    run(
      () => api(`/admin/billing/${row.roomId}/status`, { method: 'POST', body: { status } }),
      `Room ${row.number} marked ${status}.`,
    );
  const issueNext = () =>
    run(async () => {
      const r = await api('/admin/billing/issue', { method: 'POST' });
      setMessage(`Issued bills for ${r.count} rooms.`);
    }, '');
  const saveAdjustment = () => run(async () => {
    if (!roomId) throw new Error('Select a room.');
    const amount = Number(adjustAmount);
    if (!Number.isInteger(amount) || amount <= 0) throw new Error('Enter a valid amount.');
    await api('/admin/billing/adjustment', {
      method: 'POST',
      body: { roomId: Number(roomId), mode: adjustMode, amount, note: adjustNote },
    });
    setAdjustAmount('');
    setAdjustNote('');
    setRoomId('');
    setMessage(adjustMode === 'subtract' ? 'Installment deducted from the total due.' : 'Additional due added.');
  }, '');
  const respondToPayment = (row, response) =>
    run(
      () => api(`/admin/billing/${row.roomId}/payment-response`, { method: 'POST', body: { response } }),
      response === 'received'
        ? `Room ${row.number} payment marked received.`
        : `Room ${row.number} payment marked not received.`,
    );

  return (
    <div className="app">
      <PageHeader eyebrow={data.periodLabel} title="Monthly billing" />

      <div className="stack">
        <button type="button" className="btn" disabled={busy} onClick={issueNext}>
          <Icon name="receipt_long" size={18} />
          Issue next month’s bills
        </button>

        {message && <p className="hint" role="status">{message}</p>}

        <section className="list-section">
          <div className="list-section__head">
            <h2 className="section-title">Pending payments</h2>
            <span className="hint">{data.pending.length} {data.pending.length === 1 ? 'room' : 'rooms'}</span>
          </div>

          {data.pending.length === 0 && <p className="empty">Nothing pending this month.</p>}
          {data.pending.map((row) => {
            const awaiting = Boolean(row.method);
            return (
              <article className="card billing-card" key={row.roomId}>
                <div className="billing-card__body">
                  <div className="billing-card__head">
                    <span className="billing-card__name">Room {row.number} · {firstName(row.tenantName)}</span>
                    <StatusPill status={row.status === 'overdue' ? 'overdue' : 'due'} />
                  </div>
                  <p className="money-md" style={{ margin: 0 }}>{money(row.total)}</p>
                  {row.previousDue > 0 && <p className="hint">Includes {money(row.previousDue)} from previous unpaid bills</p>}
                  {row.charges?.length > 0 && (
                    <p className="hint">Charges: {row.charges.map((charge) => `${charge.label} (${money(charge.amount)})`).join(', ')}</p>
                  )}
                  {awaiting && <p className="hint">Paid via {row.method === 'upi' ? 'UPI' : 'cash'}, awaiting confirmation</p>
                  }
                </div>
                {awaiting ? (
                  <div className="payment-response-actions">
                    <button
                      type="button"
                      className="btn btn--sm btn--green"
                      disabled={busy}
                      onClick={() => respondToPayment(row, 'received')}
                    >
                      Received
                    </button>
                    <button
                      type="button"
                      className="btn btn--sm btn--outline"
                      disabled={busy}
                      onClick={() => respondToPayment(row, 'not_received')}
                    >
                      Not received
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn btn--sm"
                    style={{ width: 'auto' }}
                    disabled={busy}
                    onClick={() => toggleStatus(row, 'paid')}
                  >
                    Mark paid
                  </button>
                )}
              </article>
            );
          })}
        </section>

        <section className="list-section">
          <div className="list-section__head">
            <h2 className="section-title">Paid this month</h2>
            <span className="hint">{data.paid.length} {data.paid.length === 1 ? 'room' : 'rooms'}</span>
          </div>

          {data.paid.map((row) => (
            <article className="card billing-card" key={row.roomId}>
              <div className="billing-card__body">
                <span className="billing-card__name">Room {row.number} · {firstName(row.tenantName)}</span>
                <span className="hint">{money(row.total)} · Paid {row.paidOn ? shortDay(row.paidOn) : ''}</span>
              </div>
              <button
                type="button"
                className="btn btn--sm btn--outline"
                disabled={busy}
                onClick={() => toggleStatus(row, 'unpaid')}
              >
                Mark unpaid
              </button>
            </article>
          ))}
        </section>

        <section className="list-section">
          <div className="list-section__head">
            <h2 className="section-title">Adjust remaining dues</h2>
          </div>

          <div className="card">
            <div className="stack">
              <select value={roomId} onChange={(e) => setRoomId(e.target.value)} className="select">
                <option value="">Select a room</option>
                {data.rooms.map((room) => (
                  <option key={room.id} value={room.id}>{`Room ${room.number} · ${firstName(room.tenantName)}`}</option>
                ))}
              </select>

              <div className="charge-header-grid">
                <select value={adjustMode} onChange={(e) => setAdjustMode(e.target.value)} className="select">
                  <option value="subtract">Subtract / installment</option>
                  <option value="add">Add remaining dues</option>
                </select>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  placeholder="Amount"
                  value={adjustAmount}
                  onChange={(e) => setAdjustAmount(e.target.value.replace(/\D/g, ''))}
                  className="input"
                />
              </div>

              <input
                type="text"
                placeholder="Note (optional)"
                value={adjustNote}
                onChange={(e) => setAdjustNote(e.target.value)}
                className="input"
              />

              <button type="button" className="btn btn--sm" disabled={busy} onClick={saveAdjustment}>
                <Icon name={adjustMode === 'subtract' ? 'remove' : 'add'} />
                {adjustMode === 'subtract' ? 'Subtract from dues' : 'Add to dues'}
              </button>
            </div>
          </div>
        </section>
      </div>

      <NavBar role="admin" />
    </div>
  );
}
