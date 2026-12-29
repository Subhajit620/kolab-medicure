import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import api from '../../api/client';
import { AnimatedNumber, AnimatePresence, motion, PageTransition } from '../../components/motion';
import { ToastProvider } from '../../components/Toast';
import { ConfirmProvider } from '../../components/ConfirmDialog';
import PatientWelcomePopup from '../../components/patient/PatientWelcomeBanner';

const ICONS = {
  dashboard: 'M4 13h6V4H4v9Zm0 7h6v-5H4v5Zm10 0h6V11h-6v9Zm0-16v5h6V4h-6Z',
  history: 'M12 8v5l3 2M4 12a8 8 0 1 1 3.05 6.29M4 12v5m0-5H2m2 5 3.5-1',
  calendar: 'M7 3v3M17 3v3M4 8h16M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z',
  finance: 'M4 19V9m6 10V5m6 14v-7M3 19h18',
  patients: 'M17 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M15 3.5a3 3 0 1 1 0 6M9 8.5a3 3 0 1 0 0-6M22 20v-1a3.5 3.5 0 0 0-2.5-3.35',
  profile: 'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm-7 8a7 7 0 0 1 14 0',
  ai: 'M12 3l1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5L12 3Zm7 10 .8 2.2L22 16l-2.2.8L19 19l-.8-2.2L16 16l2.2-.8L19 13Z',
  menu: 'M4 7h16M4 12h16M4 17h16',
  close: 'M6 6l12 12M18 6l-12 12',
};

function Icon({ path, className = 'h-[18px] w-[18px]' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

const NAV_GROUPS = [
  {
    title: 'Clinical Desk',
    links: [
      { to: '/doctor', label: 'Dashboard', desc: 'Live schedule, next patient & requests', end: true, icon: ICONS.dashboard, badgeKey: 'todayAppointments' },
      { to: '/doctor/calendar', label: 'Schedule & Slots', desc: 'Toggle availability & block dates', icon: ICONS.calendar },
      { to: '/doctor/patients', label: 'Your Patients', desc: 'Patient directory, charts & quick Rx', icon: ICONS.patients, badgeKey: 'patientsConsulted' },
      { to: '/doctor/past-appointments', label: 'Past Consultations', desc: 'Completed visit history & Rx audit', icon: ICONS.history },
    ],
  },
  {
    title: 'Practice & Copilot',
    links: [
      { to: '/doctor/finance', label: 'Financial Statements', desc: 'Monthly earnings, payouts & CSV export', icon: ICONS.finance },
      { to: '/doctor/ask-ai', label: 'Clinical AI Copilot', desc: 'Instant evidence-based reference', icon: ICONS.ai },
      { to: '/doctor/profile', label: 'Doctor Profile', desc: 'Public clinician bio, fees & clinic info', icon: ICONS.profile },
    ],
  },
];

const NAV_LINKS = NAV_GROUPS.flatMap((g) => g.links.map((l) => ({ ...l, group: g.title })));

function MiniMetric({ label, value, delay = 0 }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay }}
      className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-2.5 py-2 text-center hover:border-teal-200 hover:bg-teal-50/40 transition-colors"
    >
      <div className="text-base sm:text-lg font-display font-bold tabular-nums text-teal-800 leading-tight">
        <AnimatedNumber value={value ?? 0} />
      </div>
      <div className="text-[10px] font-semibold text-slate-500 mt-0.5 truncate">{label}</div>
    </motion.div>
  );
}

export default function DoctorLayout() {
  const location = useLocation();
  const [summary, setSummary] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .get('/doctor/summary')
        .then((res) => {
          if (alive) setSummary(res.data);
        })
        .catch(() => {});
    load();
    const interval = setInterval(load, 60000);
    return () => {
      alive = false;
      clearInterval(interval);
    };
  }, []);

  // Lock body scroll & close mobile drawer on Escape
  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [mobileMenuOpen]);

  // Close mobile drawer on route change or when switching to desktop / desktop-on-phone viewport (>= 920px)
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 920px)');
    const onChange = (e) => {
      if (e.matches) setMobileMenuOpen(false);
    };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const activeLink = useMemo(() => {
    const exact = NAV_LINKS.find((l) => l.to === location.pathname);
    if (exact) return exact;
    if (location.pathname.startsWith('/doctor/appointments/')) {
      return { label: 'Consultation Chart', desc: 'Patient intake, vitals, clinical notes & e-Prescription', group: 'Clinical Desk', icon: ICONS.dashboard };
    }
    if (location.pathname.startsWith('/doctor/patients/')) {
      return { label: 'Patient Medical Record', desc: 'Longitudinal visits, prescriptions & lab documents', group: 'Clinical Desk', icon: ICONS.patients };
    }
    return NAV_LINKS[0];
  }, [location.pathname]);

  const isDashboardHome = location.pathname === '/doctor' || location.pathname === '/doctor/';

  const initials = (summary?.profile?.name || 'Dr')
    .replace(/^Dr\.?\s*/i, '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

  return (
    <ToastProvider>
      <ConfirmProvider>
        <PatientWelcomePopup role="DOCTOR" name={summary?.profile?.name} />

        <div
          className={`grid grid-cols-1 ${
            collapsed
              ? 'min-[920px]:grid-cols-[78px_minmax(0,1fr)]'
              : 'min-[920px]:grid-cols-[232px_minmax(0,1fr)] lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[276px_minmax(0,1fr)]'
          } gap-4 lg:gap-5 xl:gap-6 items-start transition-all duration-300`}
        >
          {/* Mobile & Tablet Web-Style Top Bar + Horizontal Module Strip (< 920px) */}
          <div className="min-[920px]:hidden space-y-2.5 min-w-0">
            <div className="rounded-xl border border-white/85 bg-white/90 backdrop-blur-md shadow-card ring-1 ring-slate-900/[0.06] px-3.5 py-3 space-y-3">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="relative h-10 w-10 shrink-0 rounded-xl bg-gradient-to-br from-teal-700 to-emerald-600 text-white flex items-center justify-center font-display font-bold text-sm shadow-sm">
                    {initials || 'Dr'}
                    <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-white" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-teal-700 leading-none truncate">
                      {summary?.profile?.speciality || 'Clinician Desk'}
                      {summary?.profile?.registrationNo ? ` · ${summary.profile.registrationNo}` : ''}
                    </p>
                    <h1 className="mt-1 text-sm sm:text-base font-display font-bold text-slate-900 leading-none truncate">
                      {summary?.profile?.name || 'Doctor Portal'}
                    </h1>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  aria-expanded={mobileMenuOpen}
                  aria-label="Open doctor navigation menu"
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-800 transition-colors shrink-0 cursor-pointer"
                >
                  <Icon path={ICONS.menu} className="h-4 w-4" />
                  <span>Menu</span>
                </button>
              </div>

              {/* Compact Live Counters */}
              <div className="grid grid-cols-3 gap-2">
                <MiniMetric label="Today" value={summary?.counters?.todayAppointments} delay={0} />
                <MiniMetric label="This Month" value={summary?.counters?.consultsThisMonth} delay={0.04} />
                <MiniMetric label="Patients" value={summary?.counters?.patientsConsulted} delay={0.08} />
              </div>
            </div>

            {/* Clean Horizontal Web Pill Strip */}
            <nav aria-label="Doctor sections" className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {NAV_LINKS.map((l) => (
                <NavLink
                  key={l.to}
                  to={l.to}
                  end={l.end}
                  className={({ isActive }) =>
                    `inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors ${
                      isActive
                        ? 'bg-teal-700 text-white border-teal-700 shadow-sm'
                        : 'bg-white/90 text-slate-700 border-white/80 hover:bg-white hover:text-teal-800'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon path={l.icon} className={`h-3.5 w-3.5 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                      <span>{l.label}</span>
                    </>
                  )}
                </NavLink>
              ))}
            </nav>
          </div>

          {/* Mobile Slide-Over Web Sidebar Drawer (< 920px) */}
          <AnimatePresence>
            {mobileMenuOpen && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Doctor navigation drawer"
                className="fixed inset-0 z-50 flex min-[920px]:hidden"
              >
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  onClick={() => setMobileMenuOpen(false)}
                  className="fixed inset-0 bg-sky-950/30 backdrop-blur-[2px]"
                />
                <motion.aside
                  initial={{ x: '-100%' }}
                  animate={{ x: 0 }}
                  exit={{ x: '-100%' }}
                  transition={{ type: 'spring', stiffness: 360, damping: 34 }}
                  className="relative z-10 flex h-[100dvh] w-[min(86vw,330px)] flex-col bg-white shadow-2xl border-r border-slate-200"
                >
                  <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-[#F0F9FF] to-white px-4 py-3.5 shrink-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white font-display font-bold text-sm shadow-sm">
                        {initials || 'Dr'}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-teal-700">Clinician Desk</p>
                        <p className="truncate text-sm font-bold text-slate-900">
                          {summary?.profile?.name || 'Doctor Portal'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMobileMenuOpen(false)}
                      aria-label="Close doctor menu"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                    >
                      <Icon path={ICONS.close} className="h-4 w-4" />
                    </button>
                  </div>

                  <nav className="flex-1 overflow-y-auto overscroll-contain px-3 py-3 space-y-4">
                    {NAV_GROUPS.map((group) => (
                      <div key={group.title} className="space-y-1">
                        <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          {group.title}
                        </p>
                        {group.links.map((l) => (
                          <NavLink
                            key={l.to}
                            to={l.to}
                            end={l.end}
                            onClick={() => setMobileMenuOpen(false)}
                            className={({ isActive }) =>
                              `w-full flex min-h-[48px] items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
                                isActive
                                  ? 'bg-teal-50 text-teal-950 ring-1 ring-teal-200/80'
                                  : 'text-slate-700 hover:bg-slate-50'
                              }`
                            }
                          >
                            {({ isActive }) => (
                              <>
                                <span
                                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                                    isActive
                                      ? 'border-teal-700 bg-teal-700 text-white'
                                      : 'border-slate-200 bg-white text-slate-500'
                                  }`}
                                >
                                  <Icon path={l.icon} className="h-4 w-4" />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className={`block truncate text-sm leading-tight ${isActive ? 'font-semibold text-teal-950' : 'font-medium text-slate-900'}`}>
                                    {l.label}
                                  </span>
                                  <span className="mt-0.5 block truncate text-[11px] text-slate-500">
                                    {l.desc}
                                  </span>
                                </span>
                              </>
                            )}
                          </NavLink>
                        ))}
                      </div>
                    ))}
                  </nav>
                </motion.aside>
              </div>
            )}
          </AnimatePresence>

          {/* Desktop Clinical Executive Sidebar (920px+ including Desktop-on-Phone) */}
          <aside className="hidden min-[920px]:flex flex-col rounded-2xl border border-white/85 ring-1 ring-slate-900/[0.06] bg-white/88 backdrop-blur-md shadow-card p-3 space-y-3.5 min-[920px]:sticky min-[920px]:top-20 min-[920px]:max-h-[calc(100dvh-6rem)] min-[920px]:overflow-y-auto">
            {/* Clinician Identity Card */}
            <Link
              to="/doctor/profile"
              className={`group block rounded-xl bg-gradient-to-br from-slate-900 via-slate-800 to-teal-950 text-white ${
                collapsed ? 'p-2 flex justify-center' : 'p-3.5'
              } transition-shadow hover:shadow-elevated`}
            >
              <div className="flex items-center gap-3 w-full">
                <div className="relative h-10 w-10 rounded-xl bg-teal-500/20 border border-teal-400/35 text-teal-200 flex items-center justify-center font-display font-bold text-sm shrink-0">
                  {initials || 'Dr'}
                  <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-slate-900" />
                </div>
                {!collapsed && (
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-teal-300">Clinician Desk</span>
                    </div>
                    <div className="font-display font-bold text-sm text-white truncate mt-0.5">
                      {summary?.profile?.name || 'Doctor'}
                    </div>
                    <div className="text-[11px] text-slate-300 truncate">
                      {summary?.profile?.speciality || 'Specialist'}
                    </div>
                  </div>
                )}
              </div>
              {!collapsed && summary?.profile?.registrationNo && (
                <div className="mt-2.5 pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-slate-300">
                  <span>Reg. No.</span>
                  <span className="font-mono font-semibold text-teal-200">{summary.profile.registrationNo}</span>
                </div>
              )}
            </Link>

            {/* Compact 3-Metric Clinical Pulse Grid */}
            {!collapsed && (
              <div className="grid grid-cols-3 gap-1.5">
                <MiniMetric label="Today" value={summary?.counters?.todayAppointments} delay={0} />
                <MiniMetric label="Month" value={summary?.counters?.consultsThisMonth} delay={0.04} />
                <MiniMetric label="Patients" value={summary?.counters?.patientsConsulted} delay={0.08} />
              </div>
            )}

            {/* Grouped Navigation */}
            <nav aria-label="Doctor navigation" className="flex-1 space-y-3.5">
              {NAV_GROUPS.map((group, gi) => (
                <div key={group.title} className={gi > 0 ? 'border-t border-slate-100 pt-3' : ''}>
                  {!collapsed && (
                    <p className="px-2.5 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {group.title}
                    </p>
                  )}
                  <div className="space-y-0.5">
                    {group.links.map((l) => {
                      const badgeVal = l.badgeKey ? summary?.counters?.[l.badgeKey] : undefined;
                      return (
                        <NavLink
                          key={l.to}
                          to={l.to}
                          end={l.end}
                          title={collapsed ? l.label : undefined}
                          className={({ isActive }) =>
                            `group relative w-full ${
                              collapsed ? 'justify-center px-2' : 'px-2.5'
                            } py-2 rounded-xl text-[13px] font-medium transition-colors flex items-center gap-2.5 ${
                              isActive
                                ? 'bg-teal-50/90 text-teal-950 font-semibold'
                                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                            }`
                          }
                        >
                          {({ isActive }) => (
                            <>
                              {isActive && (
                                <motion.span
                                  layoutId="doctor-nav-indicator"
                                  className="absolute left-0 top-1.5 bottom-1.5 w-[3px] bg-teal-700 rounded-r-full"
                                  transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                                />
                              )}
                              <Icon
                                path={l.icon}
                                className={`h-[17px] w-[17px] shrink-0 transition-colors ${
                                  isActive ? 'text-teal-700' : 'text-slate-400 group-hover:text-slate-600'
                                }`}
                              />
                              {!collapsed && (
                                <>
                                  <span className="truncate">{l.label}</span>
                                  {badgeVal > 0 && (
                                    <span
                                      className={`ml-auto rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums shrink-0 ${
                                        isActive ? 'bg-teal-100 text-teal-800' : 'bg-slate-100 text-slate-600'
                                      }`}
                                    >
                                      {badgeVal}
                                    </span>
                                  )}
                                </>
                              )}
                            </>
                          )}
                        </NavLink>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>

            {/* Collapse Sidebar Toggle */}
            <div className="pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setCollapsed((c) => !c)}
                className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-medium text-slate-500 hover:text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
                title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={`h-4 w-4 transition-transform ${collapsed ? 'rotate-180' : ''}`}
                >
                  <path d="m15 18-6-6 6-6" />
                </svg>
                {!collapsed && <span>Collapse</span>}
              </button>
            </div>
          </aside>

          {/* Main Clinical Workspace */}
          <div className="min-w-0 w-full space-y-4">
            {/* Contextual Sub-Page Header Bar */}
            {!isDashboardHome && (
              <div className="rounded-xl border border-white/85 ring-1 ring-slate-900/[0.05] bg-white/85 backdrop-blur-md px-4 sm:px-5 py-3.5 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 border border-teal-100 text-teal-700">
                    <Icon path={activeLink.icon} className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                      <Link to="/doctor" className="hover:text-teal-700 transition-colors">
                        Dashboard
                      </Link>
                      <span>/</span>
                      <span>{activeLink.group}</span>
                    </div>
                    <h2 className="text-base sm:text-lg font-display font-bold text-slate-900 truncate">
                      {activeLink.label}
                    </h2>
                    <p className="text-xs text-slate-500 truncate">{activeLink.desc}</p>
                  </div>
                </div>
                <Link to="/doctor" className="btn-ghost !py-1.5 !px-3 text-xs self-end sm:self-center shrink-0">
                  &larr; Dashboard
                </Link>
              </div>
            )}

            <PageTransition>
              <Outlet />
            </PageTransition>
          </div>
        </div>
      </ConfirmProvider>
    </ToastProvider>
  );
}
