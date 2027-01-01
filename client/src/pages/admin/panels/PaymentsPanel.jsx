import { useEffect, useMemo, useState } from 'react';
import api, { apiErrorMessage } from '../../../api/client';
import { useToast } from '../../../components/Toast';

const STATUS_BADGE = {
  PAID: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CAPTURED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  SUCCESS: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CREATED: 'bg-amber-50 text-amber-700 border-amber-200',
  PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  REFUNDED: 'bg-sky-50 text-sky-700 border-sky-200',
  FAILED: 'bg-rose-50 text-rose-700 border-rose-200',
};

function exportCsv(rows) {
  const header = ['Date', 'Patient', 'Doctor', 'Amount (INR)', 'Promo Code', 'Status'];
  const lines = [
    header.join(','),
    ...rows.map((p) =>
      [
        new Date(p.createdAt || Date.now()).toLocaleDateString(),
        p.appointment?.patient?.name || '',
        p.appointment?.doctor?.name || '',
        Number(p.amount || 0).toFixed(2),
        p.promo?.code || '',
        p.status || '',
      ]
        .map((val) => `"${String(val).replace(/"/g, '""')}"`)
        .join(',')
    ),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `arogyadisha-payments-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function PaymentsPanel() {
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const toast = useToast();

  useEffect(() => {
    setLoading(true);
    api
      .get('/admin/payments')
      .then((res) => setPayments(res.data.payments || []))
      .catch((err) => setError(apiErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  const summary = useMemo(() => {
    const paid = payments.filter((p) => ['PAID', 'CAPTURED', 'SUCCESS'].includes(String(p.status || '').toUpperCase()));
    const pending = payments.filter((p) => ['CREATED', 'PENDING'].includes(String(p.status || '').toUpperCase()));
    const refunded = payments.filter((p) => String(p.status || '').toUpperCase() === 'REFUNDED');
    return {
      totalCollected: paid.reduce((sum, p) => sum + Number(p.amount || 0), 0),
      paidCount: paid.length,
      pendingCount: pending.length,
      refundedAmount: refunded.reduce((sum, p) => sum + Number(p.amount || 0), 0),
    };
  }, [payments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      const st = String(p.status || '').toUpperCase();
      if (statusFilter === 'PAID' && !['PAID', 'CAPTURED', 'SUCCESS'].includes(st)) return false;
      if (statusFilter === 'PENDING' && !['CREATED', 'PENDING'].includes(st)) return false;
      if (statusFilter !== 'ALL' && statusFilter !== 'PAID' && statusFilter !== 'PENDING' && st !== statusFilter) return false;
      if (!q) return true;
      return (
        (p.appointment?.patient?.name || '').toLowerCase().includes(q) ||
        (p.appointment?.doctor?.name || '').toLowerCase().includes(q) ||
        (p.promo?.code || '').toLowerCase().includes(q)
      );
    });
  }, [payments, search, statusFilter]);

  return (
    <div className="space-y-4">
      {/* Live Revenue KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="card !p-4 space-y-1">
          <div className="text-xs font-medium text-slate-500">Total Collected</div>
          <div className="text-2xl font-display font-bold text-teal-800 tabular-nums">
            ₹{summary.totalCollected.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </div>
          <div className="text-xs text-slate-500">{summary.paidCount} completed payment{summary.paidCount === 1 ? '' : 's'}</div>
        </div>
        <div className="card !p-4 space-y-1">
          <div className="text-xs font-medium text-slate-500">Pending Payments</div>
          <div className="text-2xl font-display font-bold text-amber-600 tabular-nums">{summary.pendingCount}</div>
          <div className="text-xs text-slate-500">Awaiting checkout completion</div>
        </div>
        <div className="card !p-4 space-y-1">
          <div className="text-xs font-medium text-slate-500">Refunded Volume</div>
          <div className="text-2xl font-display font-bold text-slate-800 tabular-nums">
            ₹{summary.refundedAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </div>
          <div className="text-xs text-slate-500">Cancelled &amp; reversed visits</div>
        </div>
      </div>

      {/* Main Ledger Card */}
      <div className="card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {['ALL', 'PAID', 'PENDING', 'REFUNDED', 'FAILED'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  statusFilter === st
                    ? 'bg-teal-700 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                }`}
              >
                {st === 'ALL' ? `All (${payments.length})` : st}
              </button>
            ))}
          </div>

          <div className="flex flex-col min-[380px]:flex-row items-stretch min-[380px]:items-center gap-2 w-full sm:w-auto">
            <input
              type="text"
              className="input flex-1 min-w-0 sm:w-52 text-xs !py-1.5"
              placeholder="Search patient, doctor, promo..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={() => {
                exportCsv(filtered);
                toast.success('Payments CSV exported.');
              }}
              className="btn-secondary !py-1.5 !px-3 text-xs shrink-0 whitespace-nowrap"
            >
              Export CSV
            </button>
          </div>
        </div>

        {error && <div className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">{error}</div>}

        {loading ? (
          <p className="py-8 text-center text-sm text-slate-400">Loading payment ledger…</p>
        ) : filtered.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-400">No payments match your current filter.</p>
        ) : (
          <>
            {/* Mobile Payment Cards (< md) */}
            <div className="md:hidden space-y-2.5">
              {filtered.map((p) => {
                const st = String(p.status || '').toUpperCase();
                return (
                  <div key={p.id} className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-900 truncate">
                          {p.appointment?.patient?.name || '—'}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {p.appointment?.doctor?.name || '—'}
                        </div>
                      </div>
                      <span className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold shrink-0 ${STATUS_BADGE[st] || 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                        {p.status}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70 text-xs">
                      <span className="font-bold text-slate-900 tabular-nums">
                        ₹{Number(p.amount || 0).toFixed(2)}
                      </span>
                      {p.promo?.code ? (
                        <span className="rounded bg-teal-50 border border-teal-200 px-2 py-0.5 font-mono text-[11px] font-semibold text-teal-800">
                          {p.promo.code}
                        </span>
                      ) : (
                        <span className="text-slate-400">No promo</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[580px] text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wider text-slate-400 border-b border-slate-200 bg-slate-50/70">
                    <th className="px-3 py-2.5 whitespace-nowrap">Patient</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Doctor</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Amount</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Promo</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((p) => {
                    const st = String(p.status || '').toUpperCase();
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-3 py-3 font-medium text-slate-900 whitespace-nowrap">
                          {p.appointment?.patient?.name || '—'}
                        </td>
                        <td className="px-3 py-3 text-slate-700 whitespace-nowrap">
                          {p.appointment?.doctor?.name || '—'}
                        </td>
                        <td className="px-3 py-3 font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                          ₹{Number(p.amount || 0).toFixed(2)}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          {p.promo?.code ? (
                            <span className="rounded bg-teal-50 border border-teal-200 px-2 py-0.5 font-mono text-xs font-semibold text-teal-800">
                              {p.promo.code}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <span className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${STATUS_BADGE[st] || 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                            {p.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
