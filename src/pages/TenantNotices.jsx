// Screen 6 (Figma "6. Tenant Notices"): raise a repair request + owner announcements.
import { useRef, useState } from 'react';
import { api, getSession, shortDay } from '../api.js';
import { useApiData } from '../hooks.js';
import { PageHeader } from '../components/Headers.jsx';
import NavBar from '../components/NavBar.jsx';
import Icon from '../components/Icon.jsx';

export default function TenantNotices() {
  const session = getSession();
  const { data, error, loading } = useApiData(`/tenant/${session.roomId}/notices`);
  const { data: home } = useApiData(`/tenant/${session.roomId}/home`);
  const textareaRef = useRef(null);
  const [description, setDescription] = useState('');
  const [photoName, setPhotoName] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function sendRequest(e) {
    e.preventDefault();
    setMessage('');
    setBusy(true);
    try {
      // Photo is not uploaded yet. TODO: store the optional photo once the storage plan is decided.
      await api(`/tenant/${session.roomId}/requests`, { method: 'POST', body: { description } });
      setDescription('');
      setPhotoName('');
      setMessage('Request sent to the owner.');
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="app loading">Loading…</div>;
  if (error) return <div className="app"><p className="form-error">{error}</p></div>;

  const roomNumber = home?.room?.number ?? '';

  return (
    <div className="app">
      <PageHeader
        eyebrow={`${home?.property?.name ?? 'Shanti Nilaya'} · Room ${roomNumber}`}
        title="Notices & requests"
      />

      <div className="stack">
        <button type="button" className="btn" onClick={() => textareaRef.current?.focus()}>
          <Icon name="build" size={18} />
          Raise a request
        </button>

        <form className="card request-card" onSubmit={sendRequest}>
          <div className="request-card__head">
            <p className="section-title" style={{ fontSize: 16, lineHeight: '22px' }}>New repair request</p>
            <span className="muted-small" style={{ fontWeight: 400 }}>Room {roomNumber}</span>
          </div>

          <label className="field" style={{ gap: 6 }}>
            <span className="label-text">Describe the issue</span>
            <textarea
              ref={textareaRef}
              className="textarea"
              placeholder="e.g., Bathroom tap is leaking..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={1000}
              required
            />
          </label>

          <label className="dropzone">
            <Icon name="add_a_photo" size={18} />
            <span>Upload photo (optional)</span>
            {photoName && <span className="dropzone__file">{photoName}</span>}
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setPhotoName(e.target.files?.[0]?.name ?? '')}
            />
          </label>

          {/* TODO: confirm from Figma — the frame has no submit button; this minimal one is needed to send the request. */}
          <button type="submit" className="btn" disabled={busy || !description.trim()}>
            {busy ? 'Sending…' : 'Send request'}
          </button>
          {message && <p className="hint" role="status">{message}</p>}
        </form>

        <section className="list-section">
          <h2 className="section-title">From the owner</h2>
          {data.notices.map((n) => (
            <article className="card owner-notice" key={n.id}>
              <div className="owner-notice__head">
                <h3 className="owner-notice__title">{n.title}</h3>
                <span className="owner-notice__date">{shortDay(n.created_at.slice(0, 10))}</span>
              </div>
              <p className="owner-notice__body">{n.body}</p>
            </article>
          ))}
        </section>
      </div>

      <NavBar role="tenant" />
    </div>
  );
}
