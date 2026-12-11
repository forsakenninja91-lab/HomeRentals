// Screen 5 (Figma "5. Tenant Bills"): past paid bills with receipt download.
import { getSession, money, firstName, shortDay, METHOD_LABEL, download } from '../api.js';
import { useApiData } from '../hooks.js';
import { PageHeader } from '../components/Headers.jsx';
import StatusPill from '../components/StatusPill.jsx';
import NavBar from '../components/NavBar.jsx';
import Icon from '../components/Icon.jsx';
import { useState } from 'react';

export default function TenantBills() {
  const session = getSession();
  const { data, error, loading } = useApiData(`/tenant/${session.roomId}/bills`);
  const [downloadError, setDownloadError] = useState('');

  async function getReceipt(bill) {
    setDownloadError('');
    try {
      await download(`/tenant/${session.roomId}/receipts/${bill.period}`, `receipt-${data.room.number}-${bill.period}.txt`);
    } catch (err) {
      setDownloadError(err.message);
    }
  }

  if (loading) return <div className="app loading">Loading…</div>;
  if (error) return <div className="app"><p className="form-error">{error}</p></div>;

  return (
    <div className="app">
      <PageHeader
        eyebrow={`Room ${data.room.number} · ${firstName(data.room.tenantName)}`}
        title="Past bills"
      />

      <div className="stack">
        {data.bills.length === 0 && <p className="empty">No paid bills yet.</p>}

        {data.bills.map((bill) => (
          <article className="card bill-card" key={bill.period}>
            <div className="bill-card__head">
              <div className="rent-card__meta">
                <p className="bill-card__title">{bill.periodLabel}</p>
                <p className="bill-card__sub">
                  Paid on {shortDay(bill.paidOn)} via {METHOD_LABEL[bill.method] || 'owner confirmation'}
                </p>
              </div>
              <StatusPill status="paid" />
            </div>
            <div className="bill-card__foot">
              <p className="money-md" style={{ margin: 0 }}>{money(bill.total)}</p>
              <button type="button" className="btn btn--tint btn--sm" onClick={() => getReceipt(bill)}>
                <Icon name="download" size={16} />
                Download receipt
              </button>
            </div>
          </article>
        ))}

        {downloadError && <p className="form-error" role="alert">{downloadError}</p>}
      </div>

      <NavBar role="tenant" />
    </div>
  );
}
