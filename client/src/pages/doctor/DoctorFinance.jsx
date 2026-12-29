import { useCallback, useEffect, useState } from 'react';
import api from '../../api/client';
import { AnimatedNumber, Reveal } from '../../components/motion';
import { useToast } from '../../components/Toast';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function currentYear() {
  return new Date().getFullYear();
}
function currentMonth() {
  return new Date().getMonth() + 1;
}

function downloadConsultsCsv(consults, label) {
  const rows = [
    ['Date', 'Patient', 'Service', 'Fee (INR)'],
    ...consults.map((c) => [new Date(c.date).toLocaleDateString(), c.patient, c.service, c.fee]),
  ];
  const csv = rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `arogyadisha-consults-${label}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function DoctorFinance() {
  const [year, setYear] = useState(currentYear());
  const [month, setMonth] = useState(currentMonth());
  const [consults, setConsults] = useState([]);
  const [summary, setSummary] = useState({ totalEarnings: 0, consultCount: 0 });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const toast = useToast();

  const years = Array.from({ length: 5 }, (_, i) => currentYear() - i);

  const loadPeriod = useCallback(async (y, m) => {
    setLoading(true);
    setError('');
    try {
      const [mRes, sRes] = await Promise.all([
        api.get('/doctor/finance/monthly', { params: { year: y, month: m } }),
        api.get('/doctor/finance/summary', { params: { year: y, month: m } }),
      ]);
      setConsults(mRes.data.consults || []);
      setSummary(sRes.data || { totalEarnings: 0, consultCount: 0 });
    } catch (err) {
      setError(err?.response?.data?.error?.message || 'Could not load financial statement.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPeriod(year, month);
  }, [year, month, loadPeriod]);

  const stepMonth = (delta) => {
    let nextM = month + delta;
    let nextY = year;
    if (nextM < 1) {
      nextM = 12;
      nextY -= 1;
    } else if (nextM > 12) {
      nextM = 1;
      nextY += 1;
    }
    setYear(nextY);
    setMonth(nextM);
  };

  const periodLabel = `${MONTHS[month - 1]} ${year}`;
  const periodSlug = `${MONTHS[month - 1]}-${year}`;
  const avgFee = summary.consultCount > 0 ? Math.round(Number(summary.totalEarnings || 0) / summary.consultCount) : 0;

  return (
    <div className="space-y-5">
      {/* Period Selector Toolbar */}
      <div className="card !p-3.5 sm:!p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:flex items-center gap-1.5 sm:gap-2 w-full sm:w-auto min-w-0">
          <button
            type="button"
            onClick={() => stepMonth(-1)}
            className="btn-secondary !px-2.5 !py-1.5 text-xs shrink-0"
            aria-label="Previous month"
          >
            &larr;
          </button>
          <select
            className="input !py-1.5 text-xs sm:text-sm min-w-0 w-full sm:w-36"
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            aria-label="Select month"
          >
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
          <select
            className="input !py-1.5 text-xs sm:text-sm w-20 sm:w-24 shrink-0"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            aria-label="Select year"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => stepMonth(1)}
            className="btn-secondary !px-2.5 !py-1.5 text-xs shrink-0"
            aria-label="Next month"
          >
            &rarr;
          </button>
        </div>

        <button
          type="button"
          disabled={consults.length === 0}
          onClick={() => {
            downloadConsultsCsv(consults, periodSlug);
            toast.success(`Exported ${periodLabel} statement CSV.`);
          }}
          className="btn-primary !py-2 !px-4 text-xs w-full sm:w-auto shrink-0"
        >
          Download CSV Statement
        </button>
      </div>

      {error && (
        <div className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-4 py-3">
          {error}
        </div>
      )}

      {/* 3 Financial KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Reveal className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-slate-800 to-teal-950 text-white p-5 shadow-elevated border border-teal-500/25">
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-300">Total Earnings</p>
          <div className="text-3xl font-display font-bold tabular-nums text-white mt-1.5">
            &#8377;<AnimatedNumber value={Math.round(Number(summary.totalEarnings || 0))} />
          </div>
          <p className="text-xs text-slate-300 mt-1">{periodLabel}</p>
        </Reveal>

        <Reveal delay={0.05} className="card !p-5 flex flex-col justify-between">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Paid Consultations</p>
          <div className="text-3xl font-display font-bold tabular-nums text-slate-900 mt-1.5">
            <AnimatedNumber value={summary.consultCount || 0} />
          </div>
          <p className="text-xs text-slate-500 mt-1">Settled video &amp; clinic visits</p>
        </Reveal>

        <Reveal delay={0.1} className="card !p-5 flex flex-col justify-between">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Avg. Fee / Visit</p>
          <div className="text-3xl font-display font-bold tabular-nums text-teal-800 mt-1.5">
            &#8377;<AnimatedNumber value={avgFee} />
          </div>
          <p className="text-xs text-slate-500 mt-1">Across {periodLabel}</p>
        </Reveal>
      </div>

      {/* Monthly Itemized Ledger */}
      <section className="card !p-0 overflow-hidden">
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-100">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900">Consultations Ledger &middot; {periodLabel}</h3>
            <p className="text-xs text-slate-500">{consults.length} recorded consultation{consults.length === 1 ? '' : 's'}</p>
          </div>
        </div>

        {loading ? (
          <p className="p-8 text-center text-sm text-slate-400">Loading financial statement…</p>
        ) : consults.length === 0 ? (
          <p className="p-10 text-center text-sm text-slate-400">No paid consultations recorded for {periodLabel}.</p>
        ) : (
          <>
            {/* Mobile Cards (< md) */}
            <div className="md:hidden divide-y divide-slate-100">
              {consults.map((c, i) => (
                <div key={i} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-slate-900 truncate">{c.patient}</div>
                    <div className="text-xs text-slate-500 truncate">
                      {new Date(c.date).toLocaleDateString()} &middot; {c.service}
                    </div>
                  </div>
                  <div className="font-bold text-sm text-teal-800 tabular-nums shrink-0">
                    &#8377;{Number(c.fee).toLocaleString('en-IN')}
                  </div>
                </div>
              ))}
              <div className="p-4 bg-slate-50/90 flex items-center justify-between text-sm font-bold text-slate-900">
                <span>Total ({periodLabel})</span>
                <span className="text-teal-800 tabular-nums">
                  &#8377;{consults.reduce((sum, c) => sum + Number(c.fee), 0).toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {/* Desktop Table (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <thead className="bg-slate-50/80 text-slate-400 text-left text-xs uppercase tracking-wider border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Date</th>
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Patient</th>
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Service</th>
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap text-right">Fee</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {consults.map((c, i) => (
                    <tr key={i} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3 whitespace-nowrap tabular-nums text-slate-600">
                        {new Date(c.date).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{c.patient}</td>
                      <td className="px-4 py-3 text-slate-600">{c.service}</td>
                      <td className="px-4 py-3 tabular-nums whitespace-nowrap text-right font-semibold text-slate-900">
                        &#8377;{Number(c.fee).toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 bg-slate-50/80 font-bold text-slate-900">
                    <td className="px-4 py-3" colSpan={3}>
                      Total ({periodLabel})
                    </td>
                    <td className="px-4 py-3 tabular-nums whitespace-nowrap text-right text-teal-800">
                      &#8377;{consults.reduce((sum, c) => sum + Number(c.fee), 0).toLocaleString('en-IN')}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
