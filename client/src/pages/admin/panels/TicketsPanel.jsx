import { useEffect, useState } from 'react';
import api, { apiErrorMessage } from '../../../api/client';

export default function TicketsPanel() {
  const [tickets, setTickets] = useState([]);
  const [error, setError] = useState('');
  const [resolvingId, setResolvingId] = useState(null);

  const load = () =>
    api.get('/admin/tickets')
      .then((res) => setTickets(res.data.tickets || []))
      .catch((err) => setError(apiErrorMessage(err)));
  useEffect(() => { load(); }, []);

  const resolve = async (id) => {
    setError('');
    setResolvingId(id);
    try {
      await api.post(`/admin/tickets/${id}/resolve`);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setResolvingId(null);
    }
  };

  return (
    <div className="card">
      <h2 className="font-semibold mb-3">Support tickets ({tickets.length})</h2>
      {error && <div className="text-sm text-red-600 mb-3">{error}</div>}
      <div className="space-y-2">
        {tickets.map((t) => (
          <div key={t.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm border-b border-slate-100 pb-2.5">
            <div className="min-w-0 flex-1 break-words">
              <span className="font-mono">{t.reference}</span> — {t.category} — {t.account?.mobile}
              <div className="text-slate-400">{t.description}</div>
            </div>
            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              <span className={`badge ${t.status === 'RESOLVED' ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700'}`}>{t.status}</span>
              {t.status !== 'RESOLVED' && (
                <button
                  disabled={resolvingId === t.id}
                  className="text-brand-600 text-xs font-medium disabled:opacity-50"
                  onClick={() => resolve(t.id)}
                >
                  {resolvingId === t.id ? 'Resolving…' : 'Resolve'}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
