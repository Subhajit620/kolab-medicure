import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api, { apiErrorMessage } from '../../../api/client';
import { AnimatedNumber, motion } from '../../../components/motion';
import { useToast } from '../../../components/Toast';

const STATUS_META = [
  { key: 'CONFIRMED', label: 'Confirmed', bar: 'bg-teal-600', pill: 'bg-teal-50 text-teal-800 border-teal-200' },
  { key: 'COMPLETED', label: 'Completed', bar: 'bg-emerald-500', pill: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  { key: 'PENDING_PAYMENT', label: 'Pending Payment', bar: 'bg-amber-500', pill: 'bg-amber-50 text-amber-800 border-amber-200' },
  { key: 'CANCELLED', label: 'Cancelled', bar: 'bg-rose-500', pill: 'bg-rose-50 text-rose-700 border-rose-200' },
  { key: 'NO_SHOW', label: 'No-Show', bar: 'bg-slate-400', pill: 'bg-slate-100 text-slate-600 border-slate-200' },
];

export default function OverviewPanel({ onNavigate, onMetricsSync }) {
  const toast = useToast();
  const toastRef = useRef(toast);
  const metricsSyncRef = useRef(onMetricsSync);
  toastRef.current = toast;
  metricsSyncRef.current = onMetricsSync;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState({
    patients: [],
    doctors: [],
    appointments: [],
    payments: [],
    prescriptions: [],
    promoCodes: [],
  });

  const loadAll = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    try {
      const results = await Promise.allSettled([
        api.get('/admin/patients'),
        api.get('/admin/doctors'),
        api.get('/admin/appointments'),
        api.get('/admin/payments'),
        api.get('/admin/prescriptions'),
        api.get('/admin/promo-codes'),
        api.get('/admin/partner-applications'),
      ]);

      const next = {
        patients: results[0].status === 'fulfilled' ? results[0].value.data.patients || [] : [],
        doctors: results[1].status === 'fulfilled' ? results[1].value.data.doctors || [] : [],
        appointments: results[2].status === 'fulfilled' ? results[2].value.data.appointments || [] : [],
        payments: results[3].status === 'fulfilled' ? results[3].value.data.payments || [] : [],
        prescriptions: results[4].status === 'fulfilled' ? results[4].value.data.prescriptions || [] : [],
        promoCodes: results[5].status === 'fulfilled' ? results[5].value.data.promoCodes || [] : [],
      };
      const pendingPartnerApps =
        results[6].status === 'fulfilled' ? Number(results[6].value.data.pendingCount || 0) : undefined;
      setData(next);

      metricsSyncRef.current?.({
        patients: next.patients.length,
        doctors: next.doctors.length,
        appointments: next.appointments.length,
        prescriptions: next.prescriptions.length,
        payments: next.payments.length,
        promos: next.promoCodes.filter((p) => p.active).length,
        ...(pendingPartnerApps !== undefined ? { partnerApps: pendingPartnerApps } : {}),
      });

      if (isManual) toastRef.current?.success('Operations dashboard refreshed.');
    } catch (err) {
      toastRef.current?.error(apiErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  const metrics = useMemo(() => {
    const paidPayments = data.payments.filter((p) => ['PAID', 'CAPTURED', 'SUCCESS'].includes(String(p.status || '').toUpperCase()));
    const totalRevenue = paidPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const activeDoctors = data.doctors.filter((d) => d.active !== false).length;
    const confirmedCount = data.appointments.filter((a) => a.status === 'CONFIRMED').length;
    const completedCount = data.appointments.filter((a) => a.status === 'COMPLETED').length;
    const activePromos = data.promoCodes.filter((p) => p.active).length;

    const statusCounts = STATUS_META.map((s) => ({
      ...s,
      count: data.appointments.filter((a) => a.status === s.key).length,
    }));

    const upcomingAppointments = data.appointments
      .filter((a) => a.status === 'CONFIRMED')
      .sort((a, b) => new Date(a.slot?.start || a.createdAt) - new Date(b.slot?.start || b.createdAt))
      .slice(0, 6);

    const recentAppointments = [...data.appointments]
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .slice(0, 6);

    return {
      totalRevenue,
      paidCount: paidPayments.length,
      activeDoctors,
      confirmedCount,
      completedCount,
      activePromos,
      statusCounts,
      upcomingAppointments,
      recentAppointments,
    };
  }, [data]);

  const copyJoinLink = (appt) => {
    const url = `${window.location.origin}/consultation/${appt.id}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    toast.success(`Video link copied for ${appt.patient?.name || 'patient'}`);
  };

  const kpiCards = [
    {
      key: 'payments',
      label: 'Collected Revenue',
      value: Math.round(metrics.totalRevenue),
      prefix: '₹',
      sub: `${metrics.paidCount} paid transaction${metrics.paidCount === 1 ? '' : 's'}`,
      accent: 'from-teal-600 to-emerald-600',
      iconBg: 'bg-teal-50 text-teal-700 border-teal-100',
      icon: 'M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
    },
    {
      key: 'appointments',
      label: 'Total Appointments',
      value: data.appointments.length,
      sub: `${metrics.confirmedCount} active · ${metrics.completedCount} done`,
      accent: 'from-sky-600 to-teal-600',
      iconBg: 'bg-sky-50 text-sky-700 border-sky-100',
      icon: 'M7 3v3M17 3v3M4 8h16M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z',
    },
    {
      key: 'all-patients',
      label: 'Registered Patients',
      value: data.patients.length,
      sub: 'View all family & individual profiles',
      accent: 'from-indigo-600 to-sky-600',
      iconBg: 'bg-indigo-50 text-indigo-700 border-indigo-100',
      icon: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
    },
    {
      key: 'doctors',
      label: 'Verified Doctors',
      value: data.doctors.length,
      sub: `${metrics.activeDoctors} active specialists`,
      accent: 'from-emerald-600 to-teal-600',
      iconBg: 'bg-emerald-50 text-emerald-700 border-emerald-100',
      icon: 'M4 4v5a4 4 0 0 0 8 0V4M8 13v3a4 4 0 0 0 8 0v-2m0 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z',
    },
    {
      key: 'prescriptions',
      label: 'Digital Rx Issued',
      value: data.prescriptions.length,
      sub: 'Signed clinical prescriptions',
      accent: 'from-cyan-600 to-teal-600',
      iconBg: 'bg-cyan-50 text-cyan-700 border-cyan-100',
      icon: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
    },
    {
      key: 'promos',
      label: 'Active Promo Codes',
      value: metrics.activePromos,
      sub: `${data.promoCodes.length} total campaign${data.promoCodes.length === 1 ? '' : 's'}`,
      accent: 'from-amber-500 to-teal-500',
      iconBg: 'bg-amber-50 text-amber-700 border-amber-200',
      icon: 'M12.6 2.6 21 11a2 2 0 0 1 0 2.8l-6.2 6.2a2 2 0 0 1-2.8 0L2.6 10.6A2 2 0 0 1 2 9.2V3a1 1 0 0 1 1-1h6.2a2 2 0 0 1 1.4.6ZM7 7h.01',
    },
  ];

  const quickActions = [
    {
      tab: 'patients',
      title: 'Register & Book',
      desc: 'Add patient or instant consult',
      tone: 'bg-teal-700 text-white hover:bg-teal-800 border-teal-700',
    },
    {
      tab: 'doctors',
      title: 'Onboard Doctor',
      desc: 'Add specialist & credentials',
      tone: 'bg-white text-slate-800 hover:border-teal-300 hover:bg-teal-50/40 border-slate-200/90',
    },
    {
      tab: 'slots',
      title: 'Generate Slots',
      desc: 'Publish weekly availability',
      tone: 'bg-white text-slate-800 hover:border-teal-300 hover:bg-teal-50/40 border-slate-200/90',
    },
    {
      tab: 'promos',
      title: `Promo Codes (${metrics.activePromos})`,
      desc: 'Manage active offers',
      tone: 'bg-white text-slate-800 hover:border-teal-300 hover:bg-teal-50/40 border-slate-200/90',
    },
  ];

  const totalAppts = Math.max(1, data.appointments.length);

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      {/* Executive Welcome Hero + Quick Actions */}
      <section className="card !p-3.5 sm:!p-6 space-y-4 sm:space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-2 rounded-full border border-teal-200/80 bg-teal-50/80 px-2.5 py-0.5 text-[10.5px] sm:text-[11px] font-semibold text-teal-800">
              <span className="h-1.5 w-1.5 rounded-full bg-teal-600 animate-pulse" />
              <span>Live Clinical Operations</span>
            </div>
            <h2 className="text-lg sm:text-2xl font-display font-bold tracking-tight text-slate-900">
              Operations Command Center
            </h2>
            <p className="text-xs sm:text-sm text-slate-500">
              Real-time overview of appointments, doctors, patients, revenue, and promo campaigns.
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadAll(true)}
            disabled={refreshing}
            className="btn-secondary self-start sm:self-center !px-3 !py-1.5 sm:!px-4 sm:!py-2 text-xs shrink-0"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
            >
              <path d="M21 12a9 9 0 1 1-2.64-6.36L21 8" />
              <path d="M21 3v5h-5" />
            </svg>
            <span>{refreshing ? 'Refreshing…' : 'Refresh metrics'}</span>
          </button>
        </div>

        {/* 1-Click Quick Action Tiles (2 in a row on phone, 4 on xl) */}
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-2 sm:gap-2.5">
          {quickActions.map((qa) => (
            <button
              key={qa.tab}
              type="button"
              onClick={() => onNavigate?.(qa.tab)}
              className={`group min-w-0 flex items-center justify-between gap-2 sm:gap-3 rounded-xl border px-3 py-2.5 sm:px-4 sm:py-3 text-left transition-all cursor-pointer shadow-sm ${qa.tone}`}
            >
              <div className="min-w-0 flex-1">
                <div className="text-[12px] sm:text-sm font-semibold truncate leading-snug">{qa.title}</div>
                <div className={`text-[10.5px] sm:text-[11px] truncate mt-0.5 ${qa.tab === 'patients' ? 'text-teal-100' : 'text-slate-500'}`}>
                  {qa.desc}
                </div>
              </div>
              <span className={`text-xs sm:text-sm font-bold transition-transform group-hover:translate-x-0.5 shrink-0 ${qa.tab === 'patients' ? 'text-white' : 'text-teal-700'}`}>
                &rarr;
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* 6 Interactive KPI Cards (2 in a row on phone, 3 on xl) */}
      <div className="grid grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-3.5">
        {kpiCards.map((card, i) => (
          <motion.button
            key={card.key}
            type="button"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: i * 0.04 }}
            onClick={() => onNavigate?.(card.key)}
            className="group relative min-w-0 overflow-hidden rounded-xl border border-white/85 bg-white/90 backdrop-blur-md p-3 sm:p-5 text-left shadow-card ring-1 ring-slate-900/[0.05] hover:ring-teal-500/35 hover:shadow-elevated transition-all cursor-pointer"
          >
            <span className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${card.accent} opacity-75 group-hover:opacity-100 transition-opacity`} />
            <div className="flex items-start justify-between gap-2 sm:gap-3">
              <div className="min-w-0 flex-1 space-y-0.5 sm:space-y-1">
                <p className="text-[11px] sm:text-xs font-medium text-slate-500 leading-tight line-clamp-1">{card.label}</p>
                <div className="text-xl sm:text-3xl font-display font-bold text-slate-900 tabular-nums leading-tight truncate">
                  {loading ? (
                    <span className="inline-block h-6 sm:h-7 w-14 sm:w-16 rounded-md bg-slate-100 animate-pulse" />
                  ) : (
                    <>
                      {card.prefix || ''}
                      <AnimatedNumber value={card.value} />
                    </>
                  )}
                </div>
                <p className="text-[10.5px] sm:text-xs text-slate-500 truncate">{card.sub}</p>
              </div>
              <span className={`flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-lg sm:rounded-xl border ${card.iconBg}`}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 sm:h-5 sm:w-5">
                  <path d={card.icon} />
                </svg>
              </span>
            </div>
          </motion.button>
        ))}
      </div>

      {/* Interactive Analytics + Live Action Queue */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* Left 5 cols: Appointment Pipeline Visual Distribution */}
        <section className="min-w-0 xl:col-span-5 card !p-4 sm:!p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Appointment Pipeline</h3>
              <p className="text-xs text-slate-500">Status distribution across {data.appointments.length} visits</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate?.('appointments')}
              className="text-xs font-semibold text-teal-700 hover:text-teal-800 hover:underline cursor-pointer shrink-0"
            >
              View all &rarr;
            </button>
          </div>

          <div className="space-y-3">
            {metrics.statusCounts.map((row) => {
              const pct = data.appointments.length ? Math.round((row.count / totalAppts) * 100) : 0;
              return (
                <button
                  key={row.key}
                  type="button"
                  onClick={() => onNavigate?.('appointments')}
                  className="w-full text-left group space-y-1.5 cursor-pointer"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 group-hover:text-teal-800 transition-colors">
                      {row.label}
                    </span>
                    <span className="tabular-nums font-semibold text-slate-900">
                      {row.count} <span className="text-slate-400 font-normal">({pct}%)</span>
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                      className={`h-full rounded-full ${row.bar}`}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Doctor Snapshot */}
          <div className="border-t border-slate-100 pt-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">Top Specialists</span>
              <button
                type="button"
                onClick={() => onNavigate?.('doctors')}
                className="text-xs font-medium text-teal-700 hover:underline cursor-pointer"
              >
                Manage roster
              </button>
            </div>
            {data.doctors.length === 0 ? (
              <p className="text-xs text-slate-400">No doctors registered yet.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-1 gap-2">
                {data.doctors.slice(0, 4).map((doc) => (
                  <div
                    key={doc.id}
                    className="min-w-0 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-2.5 py-2 sm:px-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">{doc.name}</div>
                      <div className="text-[10.5px] sm:text-[11px] text-slate-500 truncate">{doc.speciality?.name || 'General'}</div>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                      <span className="font-semibold text-slate-700 tabular-nums">₹{Number(doc.fee || 0).toFixed(0)}</span>
                      <span className={`h-2 w-2 rounded-full ${doc.active !== false ? 'bg-emerald-500' : 'bg-rose-400'}`} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right 7 cols: Interactive Live Visits Queue */}
        <section className="min-w-0 xl:col-span-7 card !p-4 sm:!p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Live Visits Queue</h3>
              <p className="text-xs text-slate-500">Act quickly on upcoming and recent consultations</p>
            </div>

            <span className="inline-flex items-center rounded-lg bg-teal-50 border border-teal-200/80 px-2.5 py-1 text-xs font-semibold text-teal-800 tabular-nums">
              {metrics.upcomingAppointments.length || metrics.recentAppointments.length} visits
            </span>
          </div>

          <div className="space-y-2.5">
            {(metrics.upcomingAppointments.length ? metrics.upcomingAppointments : metrics.recentAppointments).length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 py-10 text-center space-y-2">
                <p className="text-sm font-medium text-slate-600">No appointments booked yet.</p>
                <button
                  type="button"
                  onClick={() => onNavigate?.('patients')}
                  className="btn-primary text-xs"
                >
                  Book first appointment
                </button>
              </div>
            ) : (
              (metrics.upcomingAppointments.length ? metrics.upcomingAppointments : metrics.recentAppointments).map((appt) => {
                const meta = STATUS_META.find((s) => s.key === appt.status) || STATUS_META[4];
                return (
                  <div
                    key={appt.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/50 px-3.5 py-3 hover:bg-white transition-colors"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-slate-900 truncate">
                          {appt.patient?.name || 'Patient'}
                        </span>
                        <span className="text-xs text-slate-400">with</span>
                        <span className="font-medium text-xs sm:text-sm text-teal-800 truncate">
                          {appt.doctor?.name || 'Doctor'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {new Date(appt.slot?.start || appt.createdAt).toLocaleString(undefined, {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}{' '}
                        &middot; {appt.mode === 'VIDEO' ? 'Video' : 'In-clinic'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 flex-wrap sm:justify-end">
                      <span className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${meta.pill}`}>
                        {meta.label}
                      </span>
                      {appt.mode === 'VIDEO' && appt.status === 'CONFIRMED' && (
                        <button
                          type="button"
                          onClick={() => copyJoinLink(appt)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-teal-300 hover:text-teal-800 transition-colors cursor-pointer"
                        >
                          Copy link
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div className="pt-1 text-right">
              <button
                type="button"
                onClick={() => onNavigate?.('appointments')}
                className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
              >
                Open full Appointments Desk &rarr;
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
