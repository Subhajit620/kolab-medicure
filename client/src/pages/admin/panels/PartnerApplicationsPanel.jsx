import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api, { apiErrorMessage } from '../../../api/client';
import { useToast } from '../../../components/Toast';
import { useConfirm } from '../../../components/ConfirmDialog';

const STATUS_META = {
  PENDING: { label: 'Pending Review', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  REVIEWING: { label: 'Reviewing', cls: 'bg-sky-50 text-sky-800 border-sky-200' },
  APPROVED: { label: 'Approved', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  REJECTED: { label: 'Rejected', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default function PartnerApplicationsPanel({ onNavigate, onMetricsSync }) {
  const toast = useToast();
  const confirm = useConfirm();
  const metricsSyncRef = useRef(onMetricsSync);
  metricsSyncRef.current = onMetricsSync;

  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/partner-applications');
      const list = res.data.applications || [];
      setApplications(list);
      metricsSyncRef.current?.({ partnerApps: list.filter((a) => a.status === 'PENDING').length });
    } catch (err) {
      toast?.error(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(() => ({
    total: applications.length,
    pending: applications.filter((a) => a.status === 'PENDING').length,
    approved: applications.filter((a) => a.status === 'APPROVED').length,
    doctors: applications.filter((a) => a.partnerType === 'Doctor').length,
  }), [applications]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return applications.filter((a) => {
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (a.name || '').toLowerCase().includes(q) ||
        (a.email || '').toLowerCase().includes(q) ||
        (a.mobile || '').toLowerCase().includes(q) ||
        (a.reference || '').toLowerCase().includes(q) ||
        (a.partnerType || '').toLowerCase().includes(q) ||
        (a.city || '').toLowerCase().includes(q) ||
        (a.registrationNo || '').toLowerCase().includes(q)
      );
    });
  }, [applications, statusFilter, search]);

  const updateStatus = async (app, nextStatus) => {
    setBusyId(app.id);
    try {
      await api.patch(`/admin/partner-applications/${app.id}/status`, { status: nextStatus });
      toast?.success(`${app.name} marked as ${STATUS_META[nextStatus]?.label || nextStatus}.`);
      await load();
    } catch (err) {
      toast?.error(apiErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const removeApp = async (app) => {
    const ok = await confirm({
      title: `Delete application ${app.reference}?`,
      message: `Remove partner application from ${app.name} (${app.partnerType})?`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    setBusyId(app.id);
    try {
      await api.delete(`/admin/partner-applications/${app.id}`);
      toast?.success('Application removed.');
      await load();
    } catch (err) {
      toast?.error(apiErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const copyContact = (text, label) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => {});
    toast?.success(`${label} copied`);
  };

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 sm:p-4 shadow-card">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Total Requests</div>
          <div className="mt-1 text-2xl sm:text-3xl font-display font-bold text-slate-900 tabular-nums">{counts.total}</div>
        </div>
        <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-3.5 sm:p-4 shadow-card">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">Pending Review</div>
          <div className="mt-1 text-2xl sm:text-3xl font-display font-bold text-amber-900 tabular-nums">{counts.pending}</div>
        </div>
        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3.5 sm:p-4 shadow-card">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">Approved</div>
          <div className="mt-1 text-2xl sm:text-3xl font-display font-bold text-emerald-900 tabular-nums">{counts.approved}</div>
        </div>
        <div className="rounded-xl border border-sky-200/80 bg-sky-50/50 p-3.5 sm:p-4 shadow-card">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-700">Doctor Applications</div>
          <div className="mt-1 text-2xl sm:text-3xl font-display font-bold text-sky-900 tabular-nums">{counts.doctors}</div>
        </div>
      </div>

      <section className="card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div>
            <h3 className="text-base font-bold text-slate-900">Partner Network Applications ({filtered.length})</h3>
            <p className="text-xs text-slate-500">Requests submitted through &ldquo;Join ArogyaDisha Network&rdquo; on the landing page</p>
          </div>
          <button type="button" onClick={load} className="btn-secondary !py-1.5 !px-3 text-xs self-start sm:self-center">
            ↻ Refresh
          </button>
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {['ALL', 'PENDING', 'REVIEWING', 'APPROVED', 'REJECTED'].map((st) => (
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
                {st === 'ALL' ? 'All' : STATUS_META[st]?.label || st}
              </button>
            ))}
          </div>
          <input
            type="text"
            className="input !py-1.5 text-xs md:w-64"
            placeholder="Search name, ref, email, mobile, city..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {loading ? (
          <div className="py-10 text-center text-sm text-slate-400">Loading partner applications…</div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-10 text-center space-y-1.5">
            <p className="text-sm font-semibold text-slate-700">No partner applications found.</p>
            <p className="text-xs text-slate-500">New submissions from &ldquo;Join ArogyaDisha Network&rdquo; will appear here for review.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((app) => {
              const meta = STATUS_META[app.status] || STATUS_META.PENDING;
              const isBusy = busyId === app.id;
              return (
                <div
                  key={app.id}
                  className="rounded-xl border border-slate-200/85 bg-slate-50/40 hover:bg-white p-4 space-y-3 transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-sky-800 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-md">
                          {app.reference}
                        </span>
                        <span className="text-xs font-bold text-slate-700 bg-white border border-slate-200 px-2 py-0.5 rounded-md">
                          {app.partnerType}
                        </span>
                        <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${meta.cls}`}>
                          {meta.label}
                        </span>
                      </div>
                      <h4 className="text-sm sm:text-base font-bold text-slate-900">{app.name}</h4>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                        <button
                          type="button"
                          onClick={() => copyContact(app.mobile, 'Mobile')}
                          className="font-mono font-semibold hover:text-teal-700 cursor-pointer"
                        >
                          📞 {app.mobile}
                        </button>
                        <button
                          type="button"
                          onClick={() => copyContact(app.email, 'Email')}
                          className="text-sky-700 hover:underline cursor-pointer"
                        >
                          ✉ {app.email}
                        </button>
                        <span>Reg: <strong className="text-slate-800">{app.registrationNo}</strong></span>
                      </div>
                    </div>
                    <div className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                      {formatDate(app.createdAt)}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs bg-white rounded-lg border border-slate-200/70 p-2.5">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Speciality / Service</span>
                      <span className="font-semibold text-slate-800">{app.speciality || '—'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Location</span>
                      <span className="font-semibold text-slate-800">
                        {[app.city, app.state].filter(Boolean).join(', ') || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">
                        {app.partnerType === 'Doctor' ? 'Experience' : 'Details'}
                      </span>
                      <span className="font-semibold text-slate-800">
                        {app.partnerType === 'Doctor' && app.experienceYrs !== null && app.experienceYrs !== undefined
                          ? `${app.experienceYrs} years`
                          : app.notes || '—'}
                      </span>
                    </div>
                  </div>

                  {app.partnerType === 'Doctor' && app.notes && (
                    <p className="text-xs text-slate-600 bg-white/80 border border-slate-200/60 rounded-lg px-3 py-2">
                      {app.notes}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    {app.partnerType === 'Doctor' && (
                      <button
                        type="button"
                        onClick={() => onNavigate?.('doctors')}
                        className="rounded-lg bg-sky-700 hover:bg-sky-800 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        Onboard in Doctors &rarr;
                      </button>
                    )}
                    {app.status !== 'APPROVED' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => updateStatus(app, 'APPROVED')}
                        className="rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        Approve
                      </button>
                    )}
                    {app.status === 'PENDING' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => updateStatus(app, 'REVIEWING')}
                        className="rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 disabled:opacity-50 px-3 py-1.5 text-xs font-semibold text-sky-800 cursor-pointer"
                      >
                        Mark Reviewing
                      </button>
                    )}
                    {app.status !== 'REJECTED' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => updateStatus(app, 'REJECTED')}
                        className="rounded-lg border border-rose-200 bg-white hover:bg-rose-50 disabled:opacity-50 px-3 py-1.5 text-xs font-semibold text-rose-600 cursor-pointer"
                      >
                        Reject
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => removeApp(app)}
                      className="rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-50 px-2.5 py-1.5 text-xs font-semibold text-slate-600 cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
