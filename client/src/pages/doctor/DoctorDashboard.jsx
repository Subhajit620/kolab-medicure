import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api, { apiErrorMessage } from '../../api/client';
import { AnimatedNumber, motion, Reveal, Skeleton } from '../../components/motion';
import { useToast } from '../../components/Toast';
import { useConfirm } from '../../components/ConfirmDialog';
import PrescriptionModal from '../../components/PrescriptionModal';

const JOIN_WINDOW_MINUTES_BEFORE = 15;
const JOIN_WINDOW_MINUTES_AFTER = 120; // 2 hours

function canJoinNow(slotStart) {
  if (!slotStart) return false;
  const now = Date.now();
  const start = new Date(slotStart).getTime();
  return now >= start - JOIN_WINDOW_MINUTES_BEFORE * 60 * 1000 && now <= start + JOIN_WINDOW_MINUTES_AFTER * 60 * 1000;
}

function isMeetingExpired(slotStart) {
  if (!slotStart) return false;
  return Date.now() > new Date(slotStart).getTime() + JOIN_WINDOW_MINUTES_AFTER * 60 * 1000;
}

function minutesUntil(slotStart) {
  return Math.round((new Date(slotStart).getTime() - Date.now()) / 60000);
}

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function initialsOf(name) {
  return (
    (name || '')
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0])
      .join('')
      .toUpperCase() || '?'
  );
}

function formatWhen(date) {
  const d = new Date(date);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const isTomorrow = d.toDateString() === tomorrow.toDateString();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (sameDay) return `Today · ${time}`;
  if (isTomorrow) return `Tomorrow · ${time}`;
  return `${d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} · ${time}`;
}

const ICONS = {
  calendar: 'M7 3v3M17 3v3M4 8h16M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z',
  patients: 'M17 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M15 3.5a3 3 0 1 1 0 6M9 8.5a3 3 0 1 0 0-6M22 20v-1a3.5 3.5 0 0 0-2.5-3.35',
  finance: 'M4 19V9m6 10V5m6 14v-7M3 19h18',
  ai: 'M12 3l1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5L12 3Zm7 10 .8 2.2L22 16l-2.2.8L19 19l-.8-2.2L16 16l2.2-.8L19 13Z',
  video: 'M15 10l4.553-2.276A1 1 0 0 1 21 8.618v6.764a1 1 0 0 1-1.447.894L15 14M5 18h8a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2Z',
  clinic: 'M19 21V5a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5m-4 0h4',
  search: 'M21 21l-4.35-4.35M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z',
  bell: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0',
  check: 'M9 12.5 11 14.5 15.5 9.5M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
};

function Icon({ path, className = 'h-[18px] w-[18px]' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

const TABS = [
  { key: 'today', label: 'Today' },
  { key: 'next30', label: 'Next 30 Days' },
  { key: 'prescriptions', label: 'Prescriptions' },
  { key: 'requests', label: 'New Requests' },
];

const QUICK_ACTIONS = [
  { to: '/doctor/calendar', title: 'Schedule & Slots', desc: 'Toggle availability or block days', icon: ICONS.calendar },
  { to: '/doctor/patients', title: 'Patient Directory', desc: 'Open charts & issue e-Rx', icon: ICONS.patients },
  { to: '/doctor/finance', title: 'Finance & Earnings', desc: 'Monthly revenue & CSV export', icon: ICONS.finance },
  { to: '/doctor/ask-ai', title: 'Clinical AI Copilot', desc: 'Fast reference & drug checks', icon: ICONS.ai },
];

const STATUS_BADGE = {
  CONFIRMED: 'bg-teal-50 text-teal-800 border-teal-200',
  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  PENDING_PAYMENT: 'bg-amber-50 text-amber-800 border-amber-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CANCELLED: 'bg-rose-50 text-rose-700 border-rose-200',
};

function NextUpSpotlight({ appt, loading }) {
  if (loading) {
    return (
      <div className="card !p-5 flex items-center gap-4">
        <Skeleton className="h-12 w-12 rounded-xl" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3.5 w-40" />
          <Skeleton className="h-3 w-56" />
        </div>
        <Skeleton className="h-9 w-28 rounded-lg" />
      </div>
    );
  }

  if (!appt) {
    return (
      <Reveal className="card !p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-teal-100 bg-gradient-to-r from-teal-50/75 via-white to-white">
        <div className="flex items-center gap-3.5">
          <div className="h-11 w-11 rounded-xl bg-teal-100/80 text-teal-700 flex items-center justify-center shrink-0">
            <Icon path={ICONS.check} className="h-6 w-6" />
          </div>
          <div>
            <div className="font-display font-bold text-slate-900">Schedule Clear</div>
            <div className="text-xs sm:text-sm text-slate-500">
              No upcoming consultations queued right now. Manage your availability slots anytime.
            </div>
          </div>
        </div>
        <Link to="/doctor/calendar" className="btn-secondary text-xs self-start sm:self-center shrink-0">
          Manage Slots &rarr;
        </Link>
      </Reveal>
    );
  }

  const mins = minutesUntil(appt.slot.start);
  const expired = appt.mode === 'VIDEO' && isMeetingExpired(appt.slot.start);
  const liveNow = canJoinNow(appt.slot.start) && !expired;

  return (
    <Reveal className="relative overflow-hidden rounded-2xl p-5 sm:p-6 bg-gradient-to-r from-slate-900 via-slate-800 to-teal-950 text-white border border-teal-500/25 shadow-elevated">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
          <div className="h-12 w-12 rounded-xl bg-teal-500/20 border border-teal-400/35 text-teal-200 flex items-center justify-center shrink-0 font-display font-bold text-base">
            {initialsOf(appt.patient.name)}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-teal-300">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-70" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
              </span>
              <span>
                {expired
                  ? 'Session Window Elapsed'
                  : liveNow
                  ? 'Ready to Join Now'
                  : `Next Consultation${mins > 0 && mins <= 90 ? ` · in ${mins} min` : ''}`}
              </span>
              {appt.isFollowUp && (
                <span className="rounded-full bg-amber-400/20 border border-amber-300/30 px-2 py-0.5 text-[10px] text-amber-200">
                  Follow-Up
                </span>
              )}
            </div>
            <h2 className="font-display font-bold text-lg sm:text-xl text-white truncate">
              {appt.patient.name}
            </h2>
            <div className="text-xs sm:text-sm text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>{formatWhen(appt.slot.start)}</span>
              <span>&middot;</span>
              <span className="inline-flex items-center gap-1 text-teal-200 font-medium">
                <Icon path={appt.mode === 'VIDEO' ? ICONS.video : ICONS.clinic} className="h-3.5 w-3.5" />
                {appt.mode === 'VIDEO' ? 'Video Consultation' : 'In-Clinic Visit'}
              </span>
              {appt.symptoms && (
                <>
                  <span>&middot;</span>
                  <span className="text-slate-300 truncate max-w-md">{appt.symptoms}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col min-[380px]:flex-row items-stretch min-[380px]:items-center gap-2 w-full lg:w-auto shrink-0">
          <Link
            to={`/doctor/appointments/${appt.id}`}
            className="btn bg-white/10 text-white hover:bg-white/20 border border-white/15 !px-3.5 !py-2.5 text-xs sm:text-sm flex-1 lg:flex-initial justify-center"
          >
            Open Chart
          </Link>
          {appt.mode === 'VIDEO' && (
            expired ? (
              <span className="rounded-lg bg-white/15 px-3.5 py-2.5 text-xs font-semibold text-slate-200 text-center">
                Time Over (2h)
              </span>
            ) : (
              <Link
                to={`/consultation/${appt.id}?role=DOCTOR`}
                className="btn bg-emerald-500 text-white hover:bg-emerald-400 !px-3.5 !py-2.5 text-xs sm:text-sm font-bold flex-1 lg:flex-initial justify-center shadow-sm"
              >
                <Icon path={ICONS.video} className="h-4 w-4 shrink-0" />
                <span>Join Video Call</span>
              </Link>
            )
          )}
        </div>
      </div>
    </Reveal>
  );
}

export default function DoctorDashboard() {
  const navigate = useNavigate();
  const [scope, setScope] = useState('today');
  const [modeFilter, setModeFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [appointments, setAppointments] = useState([]);
  const [selectedPrescription, setSelectedPrescription] = useState(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [summary, setSummary] = useState(null);
  const [nextUp, setNextUp] = useState(null);
  const [nextUpLoading, setNextUpLoading] = useState(true);
  const [actionBusyId, setActionBusyId] = useState(null);
  const [, forceTick] = useState(0);

  const toast = useToast();
  const confirm = useConfirm();

  const loadAppointments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/doctor/appointments', { params: { scope } });
      setAppointments(res.data.appointments || []);
    } catch {
      setAppointments([]);
    } finally {
      setLoading(false);
    }
  }, [scope]);

  const loadMeta = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const [sumRes, reqRes, upRes] = await Promise.allSettled([
        api.get('/doctor/summary'),
        api.get('/doctor/appointments', { params: { scope: 'requests' } }),
        api.get('/doctor/appointments', { params: { scope: 'upcoming' } }),
      ]);
      if (sumRes.status === 'fulfilled') setSummary(sumRes.value.data);
      if (reqRes.status === 'fulfilled') setPendingCount((reqRes.value.data.appointments || []).length);
      if (upRes.status === 'fulfilled') setNextUp(upRes.value.data.appointments?.[0] || null);
      if (isManual) {
        await loadAppointments();
        toast.success('Clinical schedule synced.');
      }
    } finally {
      setNextUpLoading(false);
      setRefreshing(false);
    }
  }, [loadAppointments, toast]);

  useEffect(() => {
    loadAppointments();
  }, [loadAppointments]);

  useEffect(() => {
    loadMeta(false);
    const id = setInterval(() => loadMeta(false), 60000);
    return () => clearInterval(id);
  }, [loadMeta]);

  useEffect(() => {
    const id = setInterval(() => forceTick((n) => n + 1), 30000);
    return () => clearInterval(id);
  }, []);

  const handleReject = async (id) => {
    const ok = await confirm({
      title: 'Reject this appointment request?',
      message: 'This will cancel the booking, release the time slot for other patients, and initiate any refund required.',
      confirmLabel: 'Reject Request',
      danger: true,
    });
    if (!ok) return;

    setActionBusyId(id);
    try {
      const res = await api.post(`/doctor/appointments/${id}/reject`, { reason: 'Doctor unavailable' });
      const show = ['pending', 'manual', 'failed'].includes(res.data.refundStatus) ? toast.info : toast.success;
      show(res.data.message);
      loadAppointments();
      loadMeta(false);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setActionBusyId(null);
    }
  };

  const filteredAppointments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return appointments.filter((a) => {
      if (modeFilter !== 'ALL' && a.mode !== modeFilter) return false;
      if (!q) return true;
      return (
        (a.patient?.name || '').toLowerCase().includes(q) ||
        (a.symptoms || '').toLowerCase().includes(q) ||
        (a.status || '').toLowerCase().includes(q)
      );
    });
  }, [appointments, modeFilter, search]);

  const profile = summary?.profile;
  const counters = summary?.counters || {};
  const firstName = useMemo(() => (profile?.name || '').replace(/^Dr\.?\s*/i, '').split(' ')[0], [profile]);
  const todayFormatted = useMemo(
    () => new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }),
    []
  );

  const kpis = [
    {
      label: "Today's Visits",
      value: counters.todayAppointments ?? 0,
      sub: 'Scheduled for today',
      accent: 'from-teal-600 to-emerald-600',
      iconBg: 'bg-teal-50 text-teal-700 border-teal-100',
      icon: ICONS.calendar,
      onClick: () => setScope('today'),
    },
    {
      label: 'This Month',
      value: counters.consultsThisMonth ?? 0,
      sub: 'Consultations completed',
      accent: 'from-sky-600 to-teal-600',
      iconBg: 'bg-sky-50 text-sky-700 border-sky-100',
      icon: ICONS.finance,
      onClick: () => navigate('/doctor/finance'),
    },
    {
      label: 'Total Patients',
      value: counters.patientsConsulted ?? 0,
      sub: 'Under your care',
      accent: 'from-indigo-600 to-sky-600',
      iconBg: 'bg-indigo-50 text-indigo-700 border-indigo-100',
      icon: ICONS.patients,
      onClick: () => navigate('/doctor/patients'),
    },
    {
      label: 'New Requests',
      value: pendingCount,
      sub: pendingCount > 0 ? 'Awaiting confirmation' : 'Inbox clear',
      accent: pendingCount > 0 ? 'from-amber-500 to-orange-500' : 'from-emerald-500 to-teal-500',
      iconBg: pendingCount > 0 ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-emerald-50 text-emerald-700 border-emerald-100',
      icon: ICONS.bell,
      onClick: () => setScope('requests'),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Executive Greeting Hero */}
      <section className="card !p-5 sm:!p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 rounded-full border border-teal-200/80 bg-teal-50/80 px-2.5 py-0.5 text-[11px] font-semibold text-teal-800">
              <span className="h-1.5 w-1.5 rounded-full bg-teal-600 animate-pulse" />
              <span>{todayFormatted}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-slate-900">
              {greeting()}{firstName ? `, Dr. ${firstName}` : ''}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              {profile?.speciality ? `${profile.speciality} · ` : ''}Manage consultations, patient charts, prescriptions, and slots from one desk.
            </p>
          </div>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => loadMeta(true)}
            className="btn-secondary self-start sm:self-center text-xs shrink-0"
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
            <span>{refreshing ? 'Syncing…' : 'Sync Schedule'}</span>
          </button>
        </div>

        {/* 4 Interactive Clinical KPI Cards */}
        <div className="grid grid-cols-1 min-[380px]:grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3">
          {kpis.map((card, i) => (
            <motion.button
              key={card.label}
              type="button"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: i * 0.04 }}
              onClick={card.onClick}
              className="group relative overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/60 hover:bg-white p-3.5 sm:p-4 text-left transition-all hover:border-teal-300 hover:shadow-card cursor-pointer min-w-0"
            >
              <span className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${card.accent} opacity-75 group-hover:opacity-100`} />
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] sm:text-xs font-medium text-slate-500 truncate">{card.label}</p>
                  <div className="text-xl sm:text-2xl font-display font-bold text-slate-900 tabular-nums mt-0.5">
                    <AnimatedNumber value={card.value} />
                  </div>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">{card.sub}</p>
                </div>
                <span className={`flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl border ${card.iconBg}`}>
                  <Icon path={card.icon} className="h-4 w-4" />
                </span>
              </div>
            </motion.button>
          ))}
        </div>
      </section>

      {/* Next Up Spotlight */}
      <NextUpSpotlight appt={nextUp} loading={nextUpLoading} />

      {/* Quick Action Launchpad */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
        {QUICK_ACTIONS.map((qa) => (
          <Link
            key={qa.to}
            to={qa.to}
            className="group flex items-center justify-between gap-3 rounded-xl border border-white/85 ring-1 ring-slate-900/[0.05] bg-white/90 hover:bg-white hover:ring-teal-500/35 px-4 py-3 shadow-card transition-all"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 border border-teal-100 text-teal-700 group-hover:bg-teal-700 group-hover:text-white transition-colors">
                <Icon path={qa.icon} className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">{qa.title}</div>
                <div className="text-[11px] text-slate-500 truncate">{qa.desc}</div>
              </div>
            </div>
            <span className="text-sm font-bold text-teal-700 transition-transform group-hover:translate-x-0.5 shrink-0">&rarr;</span>
          </Link>
        ))}
      </div>

      {/* Interactive Schedule & Appointments Desk */}
      <section className="card !p-0 overflow-hidden">
        {/* Toolbar: Scope Tabs + Search + Mode Filter */}
        <div className="p-4 sm:p-5 border-b border-slate-100 space-y-3.5">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="grid grid-cols-2 sm:inline-flex rounded-xl bg-slate-100 p-1 gap-1 sm:gap-0 self-start w-full sm:w-auto">
              {TABS.map((t) => {
                const isActive = scope === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setScope(t.key)}
                    className={`relative px-3 py-1.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      isActive ? 'text-teal-900' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="doctor-dashboard-scope-pill"
                        className="absolute inset-0 bg-white rounded-lg shadow-sm ring-1 ring-slate-900/[0.06]"
                        transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                      />
                    )}
                    <span className="relative">{t.label}</span>
                    {t.key === 'requests' && pendingCount > 0 && (
                      <span className="relative rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {pendingCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold self-start">
                {[
                  { key: 'ALL', label: 'All' },
                  { key: 'VIDEO', label: 'Video' },
                  { key: 'IN_CLINIC', label: 'Clinic' },
                ].map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setModeFilter(m.key)}
                    className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                      modeFilter === m.key ? 'bg-white text-teal-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="relative flex-1 sm:w-56">
                <Icon path={ICONS.search} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  className="input !pl-8 !py-1.5 text-xs"
                  placeholder="Search patient or symptoms..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
            <span className="font-semibold text-slate-700">
              {scope === 'today'
                ? "Today's Consultation Queue"
                : scope === 'next30'
                ? 'Upcoming Schedule (Next 30 Days)'
                : scope === 'prescriptions'
                ? 'Prescriptions Issued'
                : 'Incoming Appointment Requests'}
            </span>
            {!loading && (
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-600 tabular-nums">
                {filteredAppointments.length} {filteredAppointments.length === 1 ? 'visit' : 'visits'}
              </span>
            )}
          </div>
        </div>

        {/* Appointment List / Table */}
        {loading ? (
          <div className="p-5 space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-3">
                <Skeleton className="h-9 w-9 rounded-lg" />
                <Skeleton className="h-4 flex-1 max-w-[12rem]" />
                <Skeleton className="hidden sm:block h-4 w-28" />
                <Skeleton className="h-8 w-24 rounded-lg ml-auto shrink-0" />
              </div>
            ))}
          </div>
        ) : filteredAppointments.length === 0 ? (
          <div className="p-10 flex flex-col items-center text-center gap-2 text-slate-400">
            <Icon path={ICONS.calendar} className="h-10 w-10 text-slate-200" />
            <p className="text-sm font-medium text-slate-600">
              {search || modeFilter !== 'ALL'
                ? 'No appointments match your current filter.'
                : scope === 'today'
                ? 'No appointments scheduled for today.'
                : scope === 'next30'
                ? 'No upcoming appointments in the next 30 days.'
                : scope === 'prescriptions'
                ? 'No prescriptions recorded in this view.'
                : 'No pending appointment requests.'}
            </p>
            {(search || modeFilter !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setModeFilter('ALL');
                }}
                className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile & Small Tablet Cards (< md) */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredAppointments.map((a) => {
                const joinable = a.mode === 'VIDEO' && a.status === 'CONFIRMED' && canJoinNow(a.slot.start);
                const isBusy = actionBusyId === a.id;
                const badgeCls = STATUS_BADGE[a.status] || 'bg-slate-100 text-slate-600 border-slate-200';

                return (
                  <div key={a.id} className="p-4 space-y-3 hover:bg-slate-50/70 transition-colors">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="h-9 w-9 shrink-0 rounded-xl bg-teal-50 border border-teal-100 text-teal-800 flex items-center justify-center text-xs font-bold">
                          {initialsOf(a.patient.name)}
                        </span>
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 text-sm truncate">{a.patient.name}</div>
                          <div className="text-xs text-slate-500 tabular-nums">{formatWhen(a.slot.start)}</div>
                        </div>
                      </div>
                      <span className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold shrink-0 ${badgeCls}`}>
                        {a.status}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2">
                      <span className="font-semibold inline-flex items-center gap-1.5 text-slate-700">
                        <Icon path={a.mode === 'VIDEO' ? ICONS.video : ICONS.clinic} className="h-3.5 w-3.5 text-teal-700" />
                        <span>{a.mode === 'VIDEO' ? 'Video Call' : 'In-Clinic'}</span>
                        {a.isFollowUp && (
                          <span className="rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] text-amber-800">
                            Follow-Up
                          </span>
                        )}
                      </span>
                      {a.symptoms && <span className="text-slate-500 truncate max-w-full">{a.symptoms}</span>}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {(a.status === 'PENDING' || a.status === 'PENDING_PAYMENT') && (
                        <button
                          type="button"
                          onClick={() => handleReject(a.id)}
                          disabled={isBusy}
                          className="btn-secondary !px-3 !py-1.5 text-xs text-rose-600 hover:bg-rose-50 border-rose-200"
                        >
                          Reject
                        </button>
                      )}

                      {a.status === 'CONFIRMED' && a.mode === 'VIDEO' && (
                        isMeetingExpired(a.slot.start) ? (
                          <span className="text-xs text-slate-400 font-medium px-2.5 py-1.5 bg-slate-100 rounded-lg">
                            Time Over
                          </span>
                        ) : (
                          <Link
                            to={`/consultation/${a.id}?role=DOCTOR`}
                            className="btn-primary !px-3.5 !py-1.5 text-xs flex-1 justify-center"
                          >
                            {joinable && (
                              <span className="relative flex h-2 w-2">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
                                <span className="relative inline-flex rounded-full h-2 w-2 bg-white" />
                              </span>
                            )}
                            <Icon path={ICONS.video} className="h-3.5 w-3.5" />
                            <span>Join Call</span>
                          </Link>
                        )
                      )}

                      {a.prescription && (
                        <button
                          type="button"
                          onClick={() => setSelectedPrescription(a)}
                          className="rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                        >
                          ℞ View Rx
                        </button>
                      )}

                      <Link
                        to={`/doctor/appointments/${a.id}`}
                        className="btn-secondary !px-3 !py-1.5 text-xs"
                      >
                        Chart &rarr;
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Clinical Table (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[680px] text-sm">
                <thead className="bg-slate-50/80 text-slate-400 text-left text-xs uppercase tracking-wider border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Schedule</th>
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Patient</th>
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Mode</th>
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Status</th>
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAppointments.map((a) => {
                    const joinable = a.mode === 'VIDEO' && a.status === 'CONFIRMED' && canJoinNow(a.slot.start);
                    const isBusy = actionBusyId === a.id;
                    const badgeCls = STATUS_BADGE[a.status] || 'bg-slate-100 text-slate-600 border-slate-200';

                    return (
                      <tr key={a.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-4 py-3 whitespace-nowrap font-medium text-slate-700 tabular-nums">
                          {formatWhen(a.slot.start)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <span className="h-8 w-8 shrink-0 rounded-lg bg-teal-50 border border-teal-100 text-teal-800 flex items-center justify-center text-xs font-bold">
                              {initialsOf(a.patient.name)}
                            </span>
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900">{a.patient.name}</div>
                              {a.symptoms && (
                                <div className="text-xs text-slate-400 truncate max-w-[210px]">{a.symptoms}</div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                            <Icon path={a.mode === 'VIDEO' ? ICONS.video : ICONS.clinic} className="h-3.5 w-3.5 text-teal-700" />
                            <span>{a.mode === 'VIDEO' ? 'Video' : 'Clinic'}</span>
                            {a.isFollowUp && (
                              <span className="rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] text-amber-800 ml-1">
                                Follow-Up
                              </span>
                            )}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${badgeCls}`}>
                            {a.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            {(a.status === 'PENDING' || a.status === 'PENDING_PAYMENT') && (
                              <button
                                type="button"
                                onClick={() => handleReject(a.id)}
                                disabled={isBusy}
                                className="btn-secondary !px-2.5 !py-1 text-xs text-rose-600 hover:bg-rose-50 border-rose-200"
                              >
                                Reject
                              </button>
                            )}

                            {a.status === 'CONFIRMED' && a.mode === 'VIDEO' && (
                              isMeetingExpired(a.slot.start) ? (
                                <span className="text-xs text-slate-400 font-medium px-2 py-1 bg-slate-100 rounded-md">
                                  Time Over
                                </span>
                              ) : (
                                <Link
                                  to={`/consultation/${a.id}?role=DOCTOR`}
                                  className="btn-primary !px-3 !py-1.5 text-xs"
                                >
                                  {joinable && (
                                    <span className="relative flex h-2 w-2">
                                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
                                      <span className="relative inline-flex rounded-full h-2 w-2 bg-white" />
                                    </span>
                                  )}
                                  <span>Join Call</span>
                                </Link>
                              )
                            )}

                            {a.prescription && (
                              <button
                                type="button"
                                onClick={() => setSelectedPrescription(a)}
                                className="rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-2.5 py-1 text-xs font-semibold cursor-pointer"
                                title="View / Print Digital Prescription Slip"
                              >
                                ℞ View Rx
                              </button>
                            )}

                            <Link
                              to={`/doctor/appointments/${a.id}`}
                              className="rounded-lg border border-slate-200 bg-white hover:border-teal-300 hover:text-teal-800 px-2.5 py-1 text-xs font-semibold text-slate-700 transition-colors"
                            >
                              Chart
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <PrescriptionModal
        isOpen={!!selectedPrescription}
        onClose={() => setSelectedPrescription(null)}
        appointment={selectedPrescription}
        doctor={profile}
      />
    </div>
  );
}
