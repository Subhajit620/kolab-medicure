import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import api from '../../api/client';
import { AnimatedNumber, motion, PageTransition } from '../../components/motion';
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
      { to: '/doctor', label: 'Dashboard', end: true, icon: ICONS.dashboard },
      { to: '/doctor/calendar', label: 'Update Calendar', icon: ICONS.calendar },
      { to: '/doctor/patients', label: 'Your Patients', icon: ICONS.patients },
      { to: '/doctor/past-appointments', label: 'Past Consultations', icon: ICONS.history },
    ],
  },
  {
    title: 'Practice & AI',
    links: [
      { to: '/doctor/finance', label: 'Financial Statements', icon: ICONS.finance },
      { to: '/doctor/ask-ai', label: 'Ask Gen AI', icon: ICONS.ai },
      { to: '/doctor/profile', label: 'Doctor Profile', icon: ICONS.profile },
    ],
  },
];

const NAV_LINKS = NAV_GROUPS.flatMap((g) => g.links);

function Counter({ label, value, delay, compact = false }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay }}
      className={`rounded-xl bg-slate-50/80 border border-slate-200/80 transition-all hover:border-emerald-200 hover:bg-emerald-50/30 ${
        compact ? 'px-2 py-2 text-center flex flex-col justify-between' : 'px-3 py-2.5 flex items-center justify-between'
      }`}
    >
      <div className="text-[11px] font-semibold text-slate-500 leading-tight">{label}</div>
      <div className={`${compact ? 'text-lg sm:text-xl mt-0.5' : 'text-lg'} font-display font-bold tabular-nums text-emerald-700`}>
        <AnimatedNumber value={value} />
      </div>
    </motion.div>
  );
}

export default function DoctorLayout() {
  const [summary, setSummary] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () => api.get('/doctor/summary').then((res) => { if (alive) setSummary(res.data); }).catch(() => {});
    load();
    const interval = setInterval(load, 60000);
    return () => { alive = false; clearInterval(interval); };
  }, []);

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
        <div className={`grid grid-cols-1 ${collapsed ? 'lg:grid-cols-[78px_1fr]' : 'lg:grid-cols-[270px_1fr]'} gap-5 lg:gap-7 items-start transition-all duration-300`}>
          {/* Mobile / Tablet Compact Header + Horizontal Nav (< lg) */}
          <div className="lg:hidden space-y-3 min-w-0">
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative h-10 w-10 shrink-0">
                    <div className="relative h-10 w-10 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-600 text-white flex items-center justify-center font-display font-bold text-sm shadow-sm">
                      {initials || 'Dr'}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 text-sm sm:text-base truncate">
                      {summary?.profile?.name || 'Doctor'}
                    </div>
                    <div className="text-xs text-emerald-700 font-medium truncate">
                      {summary?.profile?.speciality || ''}
                      {summary?.profile?.registrationNo ? ` · Reg. ${summary.profile.registrationNo}` : ''}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setMobileMenuOpen((v) => !v)}
                  aria-expanded={mobileMenuOpen}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 text-xs font-semibold shrink-0 cursor-pointer"
                  aria-label="Toggle Doctor Menu"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-4 w-4">
                    {mobileMenuOpen ? (
                      <path d="M18 6 6 18M6 6l12 12" />
                    ) : (
                      <path d="M4 6h16M4 12h16M4 18h16" />
                    )}
                  </svg>
                  <span>{mobileMenuOpen ? 'Close' : 'Menu'}</span>
                </button>
              </div>

              {/* 3-Column Compact Live Counters on Mobile/Tablet */}
              <div className="grid grid-cols-3 gap-2">
                <Counter compact label="Today" value={summary?.counters?.todayAppointments} delay={0} />
                <Counter compact label="This Month" value={summary?.counters?.consultsThisMonth} delay={0.05} />
                <Counter compact label="Patients" value={summary?.counters?.patientsConsulted} delay={0.1} />
              </div>

              {/* Expandable Mobile Full Grouped Menu */}
              {mobileMenuOpen && (
                <nav aria-label="Doctor menu" className="space-y-3 pt-3 border-t border-slate-100 max-h-[60dvh] overflow-y-auto">
                  {NAV_GROUPS.map((group) => (
                    <div key={group.title} className="space-y-1">
                      <div className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {group.title}
                      </div>
                      {group.links.map((l) => (
                        <NavLink
                          key={l.to}
                          to={l.to}
                          end={l.end}
                          onClick={() => setMobileMenuOpen(false)}
                          className={({ isActive }) =>
                            `flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm font-medium transition-colors ${
                              isActive
                                ? 'bg-emerald-600 text-white shadow-xs font-semibold'
                                : 'text-slate-700 hover:bg-slate-100'
                            }`
                          }
                        >
                          <Icon path={l.icon} className="h-[18px] w-[18px] shrink-0" />
                          <span>{l.label}</span>
                        </NavLink>
                      ))}
                    </div>
                  ))}
                </nav>
              )}
            </div>

            {/* Horizontal Scrollable Pill Nav Bar */}
            {!mobileMenuOpen && (
              <nav className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1 no-scrollbar">
                {NAV_LINKS.map((l) => (
                  <NavLink
                    key={l.to}
                    to={l.to}
                    end={l.end}
                    className={({ isActive }) =>
                      `shrink-0 flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all whitespace-nowrap ${
                        isActive
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-white text-slate-600 border-slate-200/80 hover:bg-slate-50'
                      }`
                    }
                  >
                    <Icon path={l.icon} className="h-4 w-4 shrink-0" />
                    <span>{l.label}</span>
                  </NavLink>
                ))}
              </nav>
            )}
          </div>

          {/* Desktop Modern SaaS Sidebar (lg+) */}
          <aside className="hidden lg:flex flex-col bg-white rounded-2xl border border-slate-200/80 shadow-card p-3.5 space-y-4 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto">
            {/* Doctor Profile Card */}
            <div className={`rounded-xl bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 text-white ${collapsed ? 'p-2 flex flex-col items-center' : 'p-3.5'} relative overflow-hidden`}>
              <div className="flex items-center gap-3 w-full">
                <div className="h-10 w-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 flex items-center justify-center font-display font-bold text-sm shrink-0">
                  {initials || 'Dr'}
                </div>
                {!collapsed && (
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">Clinician Desk</span>
                    </div>
                    <div className="font-bold text-sm text-white truncate mt-0.5">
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
                  <span>Medical Reg.</span>
                  <span className="font-mono font-semibold text-emerald-300">{summary.profile.registrationNo}</span>
                </div>
              )}
            </div>

            {/* Live Counters */}
            {!collapsed && (
              <div className="grid grid-cols-1 gap-1.5">
                <Counter label="Today's Visits" value={summary?.counters?.todayAppointments} delay={0} />
                <Counter label="This Month" value={summary?.counters?.consultsThisMonth} delay={0.05} />
                <Counter label="Total Patients" value={summary?.counters?.patientsConsulted} delay={0.1} />
              </div>
            )}

            {/* Grouped Navigation */}
            <div className="space-y-4 flex-1">
              {NAV_GROUPS.map((group) => (
                <div key={group.title} className="space-y-1">
                  {!collapsed && (
                    <div className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {group.title}
                    </div>
                  )}
                  <nav className="flex flex-col gap-0.5">
                    {group.links.map((l) => (
                      <NavLink
                        key={l.to}
                        to={l.to}
                        end={l.end}
                        title={collapsed ? l.label : undefined}
                        className={({ isActive }) =>
                          `group relative ${collapsed ? 'justify-center px-2' : 'px-3'} py-2.5 rounded-xl text-[13px] font-medium transition-all flex items-center ${
                            isActive
                              ? 'text-emerald-900 bg-emerald-50/90 font-semibold'
                              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                          }`
                        }
                      >
                        {({ isActive }) => (
                          <>
                            {isActive && (
                              <motion.span
                                layoutId="doctor-nav-indicator"
                                className="absolute left-0 top-2 bottom-2 w-1 bg-emerald-600 rounded-r-full"
                                transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                              />
                            )}
                            <span className={`relative flex items-center ${collapsed ? 'justify-center' : 'gap-2.5'} truncate`}>
                              <Icon
                                path={l.icon}
                                className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                                  isActive ? 'text-emerald-600' : 'text-slate-400 group-hover:text-slate-600'
                                }`}
                              />
                              {!collapsed && <span className="truncate">{l.label}</span>}
                            </span>
                          </>
                        )}
                      </NavLink>
                    ))}
                  </nav>
                </div>
              ))}
            </div>

            {/* Collapse Toggle */}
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
                {!collapsed && <span>Collapse Sidebar</span>}
              </button>
            </div>
          </aside>

          <div className="min-w-0 w-full">
            <PageTransition>
              <Outlet />
            </PageTransition>
          </div>
        </div>
      </ConfirmProvider>
    </ToastProvider>
  );
}
