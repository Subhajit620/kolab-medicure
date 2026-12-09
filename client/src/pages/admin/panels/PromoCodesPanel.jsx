import { useEffect, useState } from 'react';
import api, { apiErrorMessage } from '../../../api/client';
import { useToast } from '../../../components/Toast';

const DISCOUNT_PRESETS = [10, 20, 30, 50, 100];

export default function PromoCodesPanel({ onMetricsSync }) {
  const [promoCodes, setPromoCodes] = useState([]);
  const [form, setForm] = useState({ code: '', discountPct: '', maxUses: '', expiry: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [togglingId, setTogglingId] = useState(null);
  const toast = useToast();

  const load = () =>
    api
      .get('/admin/promo-codes')
      .then((res) => {
        const list = res.data.promoCodes || [];
        setPromoCodes(list);
        onMetricsSync?.({ promos: list.filter((p) => p.active).length });
      })
      .catch((err) => setError(apiErrorMessage(err)));

  useEffect(() => {
    load();
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.post('/admin/promo-codes', {
        code: form.code.trim().toUpperCase(),
        discountPct: Number(form.discountPct),
        maxUses: form.maxUses ? Number(form.maxUses) : undefined,
        expiry: new Date(form.expiry).toISOString(),
      });
      toast.success(`Promo code ${form.code.trim().toUpperCase()} created!`);
      setForm({ code: '', discountPct: '', maxUses: '', expiry: '' });
      load();
    } catch (err) {
      const msg = apiErrorMessage(err);
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (p) => {
    setError('');
    setTogglingId(p.id);
    try {
      await api.put(`/admin/promo-codes/${p.id}`, { active: !p.active });
      toast.success(`${p.code} is now ${!p.active ? 'Active' : 'Paused'}.`);
      load();
    } catch (err) {
      const msg = apiErrorMessage(err);
      setError(msg);
      toast.error(msg);
    } finally {
      setTogglingId(null);
    }
  };

  const nowMs = Date.now();

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Create Promo Card */}
      <div className="min-w-0 xl:col-span-5 card space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-base font-semibold text-slate-900">Create Promo Code</h2>
          <p className="text-xs text-slate-500 mt-0.5">Launch instant discount campaigns for patient bookings.</p>
        </div>

        <form onSubmit={submit} className="space-y-3.5">
          <div>
            <label className="label">Promo Code *</label>
            <input
              className="input font-mono uppercase tracking-wider font-semibold"
              placeholder="e.g. CARE20"
              required
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
            />
          </div>

          <div className="space-y-2">
            <label className="label">Discount Percentage (%) *</label>
            <div className="flex flex-wrap gap-1.5">
              {DISCOUNT_PRESETS.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setForm({ ...form, discountPct: String(pct) })}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    Number(form.discountPct) === pct
                      ? 'border-teal-700 bg-teal-700 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <input
                className="input"
                type="number"
                min="1"
                max="100"
                placeholder="Custom %"
                required
                value={form.discountPct}
                onChange={(e) => setForm({ ...form, discountPct: e.target.value })}
              />
              <input
                className="input"
                type="number"
                min="1"
                placeholder="Max uses (optional)"
                value={form.maxUses}
                onChange={(e) => setForm({ ...form, maxUses: e.target.value })}
              />
            </div>
          </div>

          <div>
            <label className="label">Expiry Date *</label>
            <input
              className="input"
              type="date"
              required
              value={form.expiry}
              onChange={(e) => setForm({ ...form, expiry: e.target.value })}
            />
          </div>

          {error && <div className="text-xs sm:text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">{error}</div>}
          <button className="btn-primary w-full py-2.5" disabled={busy}>
            {busy ? 'Creating…' : 'Create Promo Code'}
          </button>
        </form>
      </div>

      {/* Promo Codes Directory */}
      <div className="min-w-0 xl:col-span-7 card space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Active &amp; Past Campaigns ({promoCodes.length})</h2>
            <p className="text-xs text-slate-500 mt-0.5">Click a status pill to activate or pause a code instantly.</p>
          </div>
        </div>

        {promoCodes.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-400">No promo codes created yet.</p>
        ) : (
          <div className="space-y-2.5">
            {promoCodes.map((p) => {
              const expired = p.expiry && new Date(p.expiry).getTime() < nowMs;
              return (
                <div
                  key={p.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/60 px-4 py-3 hover:bg-white transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900 bg-white border border-slate-200 px-2.5 py-0.5 rounded-lg">
                        {p.code}
                      </span>
                      <span className="rounded-md bg-teal-50 border border-teal-200 px-2 py-0.5 text-xs font-bold text-teal-800">
                        {p.discountPct}% OFF
                      </span>
                      {expired && (
                        <span className="rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                          Expired
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 tabular-nums">
                      <span>Expires {new Date(p.expiry).toLocaleDateString()}</span>
                      {p.maxUses ? (
                        <span>
                          &middot; Used {p.usedCount || 0} / {p.maxUses}
                        </span>
                      ) : (
                        <span>&middot; Unlimited uses ({p.usedCount || 0} used)</span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={togglingId === p.id}
                    onClick={() => toggleActive(p)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer shrink-0 self-end sm:self-center disabled:opacity-50 ${
                      p.active
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                        : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                    }`}
                  >
                    {togglingId === p.id ? 'Updating…' : p.active ? '● Active' : '○ Paused'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
