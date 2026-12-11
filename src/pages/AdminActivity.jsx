// Screen 11 (Figma "11. Admin Activity"): flagged events, invite codes, audit log.
import { stamp } from '../api.js';
import { useApiData } from '../hooks.js';
import { PageHeader } from '../components/Headers.jsx';
import StatusPill from '../components/StatusPill.jsx';
import NavBar from '../components/NavBar.jsx';
import Icon from '../components/Icon.jsx';

export default function AdminActivity() {
  const { data, error, loading } = useApiData('/admin/activity');

  if (loading) return <div className="app loading">Loading…</div>;
  if (error) return <div className="app"><p className="form-error">{error}</p></div>;

  const { flagged, invites, audit } = data;

  return (
    <div className="app">
      <PageHeader eyebrow="Security & logs" title="Activity" />

      <div className="stack" style={{ gap: 24 }}>
        <section className="list-section">
          <h2 className="section-title">Flagged activity</h2>
          {flagged.length === 0 && <p className="hint">Nothing flagged.</p>}
          {flagged.map((f) => (
            <article className="flag-card" key={f.id}>
              <Icon name="warning" size={18} filled />
              <div className="stack" style={{ gap: 4 }}>
                <p className="flag-card__title">{f.text}</p>
                <p className="flag-card__text">{f.detail} · {stamp(f.created_at)}</p>
              </div>
            </article>
          ))}
        </section>

        <section className="list-section">
          <h2 className="section-title">Invite codes</h2>
          <div className="card">
            {invites.length === 0 && <p className="hint">No invite codes yet.</p>}
            {invites.map((i) => (
              <div className="code-row" key={i.code}>
                <div className="stack" style={{ gap: 4 }}>
                  <span className="code-row__code">{i.code}</span>
                  <span className="code-row__sub">Room {i.roomNumber} · {i.tenantName}</span>
                </div>
                <StatusPill status={i.status.toLowerCase()} />
              </div>
            ))}
          </div>
        </section>

        <section className="list-section">
          <h2 className="section-title">Audit log</h2>
          <div className="card">
            {audit.map((a) => (
              <div className="log-row" key={a.id}>
                <span className="log-row__text">{a.text}</span>
                <span className="log-row__time">{stamp(a.created_at)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <NavBar role="admin" />
    </div>
  );
}
