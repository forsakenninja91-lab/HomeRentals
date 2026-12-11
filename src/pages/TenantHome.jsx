// Screen 3 (Figma "3. Tenant Home"): rent card, latest notice, tenant nav.
import { useNavigate } from 'react-router-dom';
import { getSession, money, firstName, shortDay } from '../api.js';
import { useApiData } from '../hooks.js';
import { PageHeader } from '../components/Headers.jsx';
import StatusPill from '../components/StatusPill.jsx';
import NavBar from '../components/NavBar.jsx';
import Icon from '../components/Icon.jsx';

export default function TenantHome() {
  const navigate = useNavigate();
  const session = getSession();
  const { data, error, loading } = useApiData(`/tenant/${session.roomId}/home`);

  if (loading) return <div className="app loading">Loading…</div>;
  if (error) return <div className="app"><p className="form-error">{error}</p></div>;

  const { room, bill, latestNotice } = data;
  const submitted = bill.status === 'awaiting_confirmation';
  const paid = bill.status === 'paid';

  return (
    <div className="app">
      <PageHeader
        eyebrow="Home Rentals"
        title={`Hi, ${firstName(room.tenantName)}`}
        right={<span className="room-pill">Room {room.number}</span>}
      />

      <div className="stack">
        <article className="card card--roomy rent-card">
          <div className="rent-card__head">
            <div className="rent-card__meta">
              <p className="label-text muted">{bill.periodLabel} rent</p>
              <p className="money-lg" style={{ margin: 0 }}>{money(bill.total)}</p>
            </div>
            {paid ? (
              <StatusPill status="paid" />
            ) : bill.status === 'overdue' ? (
              <StatusPill status="overdue" />
            ) : (
              <StatusPill status="due" label={`Due ${shortDay(bill.dueDate)}`} />
            )}
          </div>

          <div className="rent-card__divider">
            <div className="line-row">
              <span className="line-row__label">Monthly rent</span>
              <span className="line-row__value">{money(bill.rent)}</span>
            </div>
            {bill.charges.map((c) => (
              <div className="line-row" key={c.id}>
                <span className="line-row__label">{c.label}</span>
                <span className="line-row__value">{money(c.amount)}</span>
              </div>
            ))}
          </div>

          <button
            type="button"
            className="btn"
            disabled={paid || submitted || !bill.published}
            onClick={() => navigate('/tenant/pay')}
          >
            {paid ? 'Paid' : submitted ? 'Payment submitted' : !bill.published ? 'Waiting for rent submission' : 'Pay now'}
          </button>
        </article>

        {latestNotice && (
          <article className="card notice-card">
            <div className="notice-card__head">
              <span className="notice-card__title">
                <Icon name="campaign" size={18} />
                Latest notice
              </span>
              <span className="muted-small">{shortDay(latestNotice.created_at.slice(0, 10))}</span>
            </div>
            <p className="notice-card__body">{latestNotice.body}</p>
          </article>
        )}
      </div>

      <NavBar role="tenant" />
    </div>
  );
}
