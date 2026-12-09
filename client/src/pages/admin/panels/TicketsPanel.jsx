import { useEffect, useMemo, useState } from 'react';
import api, { apiErrorMessage } from '../../../api/client';
import { useToast } from '../../../components/Toast';

export default function TicketsPanel({ onMetricsSync }) {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [resolvingId, setResolvingId] = useState(null);
  const [filter, setFilter] = useState('OPEN'); // 'OPEN' | 'RESOLVED' | 'ALL'
  const [search, setSearch] = useState('');
  const toast = useToast();

  const load = () => {
    setLoading(true);
    api
      .get('/admin/tickets')
      .then((res) => {
        const list = res.data.tickets || [];
        setTickets(list);
        onMetricsSync?.({ openTickets: list.filter((t) => t.status !== 'RESOLVED').length });
      })
      .catch((err) => setError(apiErrorMessage(err)))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const resolve = async (id) => {
    setError('');
    setResolvingId(id);
    try {
      await api.post(`/admin/tickets/${id}/resolve`);
      toast.success('Ticket marked as resolved.');
      load();
    } catch (err) {
      const msg = apiErrorMessage(err);
      setError(msg);
      toast.error(msg);
    } finally {
      setResolvingId(null);
    }
  };

  const openCount = useMemo(() => tickets.filter((t) => t.status !== 'RESOLVED').length, [tickets]);
  const resolvedCount = useMemo(() => tickets.filter((t) => t.status === 'RESOLVED').length, [tickets]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (filter === 'OPEN' && t.status === 'RESOLVED') return false;
      if (filter === 'RESOLVED' && t.status !== 'RESOLVED') return false;
      if (!q) return true;
      return (
        String(t.reference || '').toLowerCase().includes(q) ||
        String(t.category || '').toLowerCase().includes(q) ||
        String(t.description || '').toLowerCase().includes(q) ||
        String(t.account?.mobile || '').toLowerCase().includes(q)
      );
    });
  }, [tickets, filter, search]);

  return (
    <div className="card space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
        <div className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          {[
            { key: 'OPEN', label: `Open (${openCount})` },
            { key: 'RESOLVED', label: `Resolved (${resolvedCount})` },
            { key: 'ALL', label: `All (${tickets.length})` },
          ].map((tabItem) => (
            <button
              key={tabItem.key}
              type="button"
              onClick={() => setFilter(tabItem.key)}
              className={`rounded-lg px-3 py-1.5 transition-colors cursor-pointer ${
                filter === tabItem.key
                  ? 'bg-white text-teal-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tabItem.label}
            </button>
          ))}
        </div>

        <input
          type="text"
          className="input w-full sm:w-64 text-xs !py-1.5"
          placeholder="Search reference, category, phone..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {error && <div className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">{error}</div>}

      {loading ? (
        <p className="py-8 text-center text-sm text-slate-400">Loading support tickets…</p>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 py-10 text-center space-y-1">
          <p className="text-sm font-semibold text-slate-700">
            {filter === 'OPEN' ? 'No open support tickets!' : 'No tickets found.'}
          </p>
          <p className="text-xs text-slate-500">
            {filter === 'OPEN' ? 'All customer inquiries have been resolved.' : 'Try adjusting your filter or search query.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((t) => {
            const isResolved = t.status === 'RESOLVED';
            return (
              <div
                key={t.id}
                className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                  isResolved
                    ? 'border-slate-200/80 bg-slate-50/60'
                    : 'border-amber-200/80 bg-amber-50/25 hover:bg-white'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1.5 break-words">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-teal-800 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-md">
                      #{t.reference}
                    </span>
                    <span className="font-semibold text-slate-800">{t.category}</span>
                    {t.account?.mobile && (
                      <span className="font-mono text-slate-500">&middot; {t.account.mobile}</span>
                    )}
                    {t.createdAt && (
                      <span className="text-slate-400 tabular-nums">
                        &middot; {new Date(t.createdAt).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-700 leading-relaxed">{t.description}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <span
                    className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${
                      isResolved
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {t.status}
                  </span>
                  {!isResolved && (
                    <button
                      type="button"
                      disabled={resolvingId === t.id}
                      className="btn-primary !px-3.5 !py-1.5 text-xs"
                      onClick={() => resolve(t.id)}
                    >
                      {resolvingId === t.id ? 'Resolving…' : 'Mark Resolved'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
