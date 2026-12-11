// Screen 4 (Figma "4. Tenant Payment"): pick UPI or cash, submit for owner confirmation.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, getSession, money } from '../api.js';
import { useApiData } from '../hooks.js';
import { BackHeader } from '../components/Headers.jsx';
import Icon from '../components/Icon.jsx';

export default function TenantPayment() {
  const navigate = useNavigate();
  const session = getSession();
  const { data, error, loading } = useApiData(`/tenant/${session.roomId}/home`);
  const [method, setMethod] = useState('upi');
  const [submitError, setSubmitError] = useState('');
  const [busy, setBusy] = useState(false);

  if (loading) return <div className="app loading">Loading…</div>;
  if (error) return <div className="app"><p className="form-error">{error}</p></div>;

  const { room, bill } = data;
  const alreadySubmitted = ['paid', 'awaiting_confirmation'].includes(bill.status);
  const breakdown = ['Rent', ...bill.charges.map((c) => c.label)].join(' + ');

  async function pay() {
    setSubmitError('');
    setBusy(true);
    try {
      await api(`/tenant/${room.id}/pay`, { method: 'POST', body: { method } });
      navigate('/tenant', { replace: true });
    } catch (err) {
      setSubmitError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app">
      <BackHeader
        backTo="/tenant"
        backLabel="Back to home"
        title="Pay rent"
        subtitle={`Room ${room.number} · ${bill.periodLabel}`}
      />

      <div className="stack">
        <section className="card card--roomy summary-row">
          <div className="summary-row__text">
            <p className="label-text muted">Total payable</p>
            <p className="bill-card__sub">{breakdown}</p>
          </div>
          <p className="money-lg" style={{ margin: 0 }}>{money(bill.total)}</p>
        </section>

        <section className="card card--roomy stack" style={{ gap: 16 }}>
          <h2 className="section-title">Choose payment method</h2>

          <div className="method-list" role="radiogroup" aria-label="Payment method">
            <label className={`radio-option${method === 'upi' ? ' radio-option--on' : ''}`} style={{ position: 'relative' }}>
              <input type="radio" name="method" value="upi" checked={method === 'upi'} onChange={() => setMethod('upi')} />
              <span className="method-option__body">
                <Icon name="qr_code_2" size={18} />
                <span className="method-option">
                  <span className="method-option__title">Pay using UPI</span>
                  <span className="method-option__sub">GPay, PhonePe, Paytm, BHIM</span>
                </span>
              </span>
              <span className="radio-dot" />
            </label>

            <label className={`radio-option${method === 'cash' ? ' radio-option--on' : ''}`} style={{ position: 'relative' }}>
              <input type="radio" name="method" value="cash" checked={method === 'cash'} onChange={() => setMethod('cash')} />
              <span className="method-option__body">
                <Icon name="account_balance_wallet" size={18} />
                <span className="method-option">
                  <span className="method-option__title">Pay as cash</span>
                  <span className="method-option__sub">Hand cash directly to the owner for confirmation</span>
                </span>
              </span>
              <span className="radio-dot" />
            </label>
          </div>
        </section>

        {alreadySubmitted && (
          <p className="hint" role="status">Payment for this month is already submitted.</p>
        )}
        {submitError && <p className="form-error" role="alert">{submitError}</p>}

        <button type="button" className="btn" disabled={busy || alreadySubmitted} onClick={pay}>
          Pay {money(bill.total)}
        </button>

        <p className="secure-note">
          <Icon name="verified_user" size={16} />
          256-bit encrypted · Receipt generated instantly
        </p>
      </div>
    </div>
  );
}
