import { useEffect, useState } from 'react';
import api, { apiErrorMessage } from '../../api/client';
import { PatientIcon } from './PatientIcons';

export default function Support() {
  const [channels, setChannels] = useState([]);
  const [categories, setCategories] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [lastTicket, setLastTicket] = useState(null);

  const loadTickets = () =>
    api
      .get('/support/tickets/mine')
      .then((res) => setTickets(res.data.tickets || []))
      .catch(() => {});

  useEffect(() => {
    api
      .get('/support/channels')
      .then((res) => {
        setChannels(res.data.channels || []);
        setCategories(res.data.categories || []);
        setCategory((res.data.categories || [])[0] || '');
      })
      .catch(() => {});
    loadTickets();
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await api.post('/support/tickets', { category, description });
      setLastTicket(res.data.ticket);
      setDescription('');
      await loadTickets();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Help &amp; support</h1>
        <p className="mt-1 text-sm text-slate-500">
          Contact our care desk directly or submit a tracked support ticket.
        </p>
      </header>

      {/* Contact Channels */}
      {channels.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {channels.map((c) => (
            <div key={c.type} className="card !p-4 flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-50 border border-teal-100 text-teal-700">
                <PatientIcon name="phone" className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-500">{c.label}</div>
                <div className="mt-0.5 truncate text-sm font-semibold text-slate-900">{c.value}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Submit Ticket & History */}
      <div className="grid lg:grid-cols-2 gap-6 items-start">
        <form onSubmit={submit} className="card space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900">Submit a support request</h2>
            <p className="text-xs text-slate-500 mt-0.5">Priority clinical tickets are answered within 2 hours.</p>
          </div>

          {lastTicket && (
            <div role="status" className="rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs text-teal-900">
              Ticket <strong>#{lastTicket.reference || lastTicket.ticketNo}</strong> submitted. Our team will follow up shortly.
            </div>
          )}

          {error && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              {error}
            </div>
          )}

          <div>
            <label className="label" htmlFor="support-category">Category</label>
            <select
              id="support-category"
              className="input"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="label" htmlFor="support-description">How can we help?</label>
            <textarea
              id="support-description"
              className="input"
              rows={4}
              required
              placeholder="Describe your booking, prescription, or billing question..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <button type="submit" disabled={busy || !description.trim()} className="btn-primary w-full py-2.5">
            {busy ? 'Submitting…' : 'Submit ticket'}
          </button>
        </form>

        <section className="card space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900">Your tickets</h2>
            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 tabular-nums">
              {tickets.length}
            </span>
          </div>

          {tickets.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">No support tickets submitted yet.</p>
          ) : (
            <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
              {tickets.map((t) => (
                <div key={t.id} className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-teal-800 bg-teal-50 px-2 py-0.5 rounded border border-teal-200/70">
                      #{t.reference || t.ticketNo}
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                        t.status === 'RESOLVED' || t.status === 'CLOSED'
                          ? 'bg-teal-50 text-teal-800'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {t.status}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-slate-800">{t.category}</div>
                  <p className="text-xs text-slate-600 leading-relaxed break-words">{t.description}</p>
                  <div className="text-[11px] text-slate-400 tabular-nums">
                    {new Date(t.createdAt).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
