import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../../api/client';
import { AnimatePresence, motion } from '../../components/motion';
import { ToastProvider } from '../../components/Toast';
import { ConfirmProvider } from '../../components/ConfirmDialog';
import PatientWelcomePopup from '../../components/patient/PatientWelcomeBanner';
import OverviewPanel from './panels/OverviewPanel';
import DoctorsPanel from './panels/DoctorsPanel';
import PatientsAndBookingPanel from './panels/PatientsAndBookingPanel';
import SlotsPanel from './panels/SlotsPanel';
import AppointmentsPanel from './panels/AppointmentsPanel';
import PrescriptionsPanel from './panels/PrescriptionsPanel';
import PaymentsPanel from './panels/PaymentsPanel';
import PromoCodesPanel from './panels/PromoCodesPanel';
import TicketsPanel from './panels/TicketsPanel';
import ConfigPanel from './panels/ConfigPanel';

const ICONS = {
  overview: 'M4 13h6V4H4v9Zm0 7h6v-5H4v5Zm10 0h6V11h-6v9Zm0-16v5h6V4h-6Z',
  doctors: 'M4 4v5a4 4 0 0 0 8 0V4M8 13v3a4 4 0 0 0 8 0v-2m0 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z',
  patients: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM19 8v6M22 11h-6',
  slots: 'M7 3v3M17 3v3M4 8h16M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z',
  appointments: 'M12 8v5l3 2M4 12a8 8 0 1 1 3.05 6.29M4 12v5m0-5H2m2 5 3.5-1',
  prescriptions: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
  payments: 'M4 19V9m6 10V5m6 14v-7M3 19h18',
  promos: 'M12.6 2.6 21 11a2 2 0 0 1 0 2.8l-6.2 6.2a2 2 0 0 1-2.8 0L2.6 10.6A2 2 0 0 1 2 9.2V3a1 1 0 0 1 1-1h6.2a2 2 0 0 1 1.4.6ZM7 7h.01',
  tickets: 'M3 18v-6a9 9 0 0 1 18 0v6M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3v5ZM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3v5Z',
  config: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z',
  search: 'M21 21l-4.35-4.35M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z',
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
    title: 'Command',
    items: [
      {
        key: 'overview',
        label: 'Overview',
        desc: 'Live KPIs, appointment pipeline & action queue',
        icon: ICONS.overview,
        Component: OverviewPanel,
      },
    ],
  },
  {
    title: 'Clinical Operations',
    items: [
      {
        key: 'patients',
        label: 'Patients & Book',
        desc: 'Register family profiles & schedule visits',
        icon: ICONS.patients,
        badgeKey: 'patients',
        Component: PatientsAndBookingPanel,
      },
      {
        key: 'appointments',
        label: 'Appointments',
        desc: 'Monitor consults, video links, cancellations & Rx',
        icon: ICONS.appointments,
        badgeKey: 'appointments',
        Component: AppointmentsPanel,
      },
      {
        key: 'prescriptions',
        label: 'Prescriptions',
        desc: 'Audit & print signed digital prescriptions',
        icon: ICONS.prescriptions,
        badgeKey: 'prescriptions',
        Component: PrescriptionsPanel,
      },
    ],
  },
  {
    title: 'Provider Network',
    items: [
      {
        key: 'doctors',
        label: 'Doctors',
        desc: 'Onboard specialists, fees & access status',
        icon: ICONS.doctors,
        badgeKey: 'doctors',
        Component: DoctorsPanel,
      },
      {
        key: 'slots',
        label: 'Availability Slots',
        desc: 'Generate schedules & manage clinic/video slots',
        icon: ICONS.slots,
        Component: SlotsPanel,
      },
    ],
  },
  {
    title: 'Billing & Platform',
    items: [
      {
        key: 'payments',
        label: 'Payments',
        desc: 'Revenue ledger, transaction status & CSV export',
        icon: ICONS.payments,
        badgeKey: 'payments',
        Component: PaymentsPanel,
      },
      {
        key: 'promos',
        label: 'Promo Codes',
        desc: 'Discount campaigns, limits & expiry toggles',
        icon: ICONS.promos,
        badgeKey: 'promos',
        Component: PromoCodesPanel,
      },
      {
        key: 'tickets',
        label: 'Support Tickets',
        desc: 'Track and resolve patient & doctor requests',
        icon: ICONS.tickets,
        badgeKey: 'openTickets',
        alertBadge: true,
        Component: TicketsPanel,
      },
      {
        key: 'config',
        label: 'Settings',
        desc: 'OTP security rules & telemedicine policy links',
        icon: ICONS.config,
        Component: ConfigPanel,
      },
    ],
  },
];

const ALL_TABS = NAV_GROUPS.flatMap((g) => g.items.map((item) => ({ ...item, group: g.title })));

export default function AdminDashboard() {
  const [tab, setTab] = useState('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [navSearch, setNavSearch] = useState('');
  const [panelRefreshKey, setPanelRefreshKey] = useState(0);
  const [counts, setCounts] = useState({});

  const active = useMemo(() => ALL_TABS.find((t) => t.key === tab) || ALL_TABS[0], [tab]);
  const ActiveComponent = active?.Component;

  const syncSidebarCounts = useCallback(async () => {
    try {
      const results = await Promise.allSettled([
        api.get('/admin/patients'),
        api.get('/admin/doctors'),
        api.get('/admin/appointments'),
        api.get('/admin/prescriptions'),
        api.get('/admin/payments'),
        api.get('/admin/promo-codes'),
        api.get('/admin/tickets'),
      ]);
      setCounts({
        patients: results[0].status === 'fulfilled' ? (results[0].value.data.patients || []).length : undefined,
        doctors: results[1].status === 'fulfilled' ? (results[1].value.data.doctors || []).length : undefined,
        appointments: results[2].status === 'fulfilled' ? (results[2].value.data.appointments || []).length : undefined,
        prescriptions: results[3].status === 'fulfilled' ? (results[3].value.data.prescriptions || []).length : undefined,
        payments: results[4].status === 'fulfilled' ? (results[4].value.data.payments || []).length : undefined,
        promos: results[5].status === 'fulfilled' ? (results[5].value.data.promoCodes || []).filter((p) => p.active).length : undefined,
        openTickets: results[6].status === 'fulfilled' ? (results[6].value.data.tickets || []).filter((t) => t.status !== 'RESOLVED').length : undefined,
      });
    } catch {
      // ignore passive badge fetch failure
    }
  }, []);

  useEffect(() => {
    if (tab !== 'overview' && Object.keys(counts).length === 0) {
      syncSidebarCounts();
    }
  }, [tab, counts, syncSidebarCounts]);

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

  // Auto-close mobile drawer when switching to desktop / desktop-on-phone viewport (>= 920px)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 920px)');
    const onChange = (e) => {
      if (e.matches) setMobileMenuOpen(false);
    };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const selectTab = useCallback((key) => {
    setTab(key);
    setMobileMenuOpen(false);
    setNavSearch('');
  }, []);

  const handleMetricsSync = useCallback((nextCounts) => {
    setCounts((prev) => ({ ...prev, ...nextCounts }));
  }, []);

  const filteredGroups = useMemo(() => {
    const q = navSearch.trim().toLowerCase();
    if (!q) return NAV_GROUPS;
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.desc.toLowerCase().includes(q) ||
          group.title.toLowerCase().includes(q)
      ),
    })).filter((g) => g.items.length > 0);
  }, [navSearch]);

  const renderBadge = (item, isActive) => {
    if (!item.badgeKey) return null;
    const val = counts[item.badgeKey];
    if (val === undefined || val === null) return null;
    if (item.alertBadge && val === 0) return null;

    return (
      <span
        className={`ml-auto rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums shrink-0 ${
          item.alertBadge
            ? 'bg-amber-500 text-white shadow-sm'
            : isActive
            ? 'bg-teal-100 text-teal-800'
            : 'bg-slate-100 text-slate-600'
        }`}
      >
        {val}
      </span>
    );
  };

  return (
    <ToastProvider>
      <ConfirmProvider>
        <PatientWelcomePopup role="ADMIN" name="Admin" />

        <div
          className={`grid grid-cols-1 ${
            collapsed
              ? 'min-[920px]:grid-cols-[78px_minmax(0,1fr)]'
              : 'min-[920px]:grid-cols-[224px_minmax(0,1fr)] lg:grid-cols-[248px_minmax(0,1fr)] xl:grid-cols-[268px_minmax(0,1fr)]'
          } gap-4 lg:gap-5 xl:gap-6 items-start transition-all duration-300`}
        >
          {/* Mobile & Tablet Web-Style Top Bar + Horizontal Module Strip (< 920px) */}
          <div className="min-[920px]:hidden space-y-2.5 min-w-0">
            <div className="rounded-xl border border-white/85 bg-white/90 backdrop-blur-md shadow-card ring-1 ring-slate-900/[0.06] px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-9 w-9 shrink-0 rounded-xl bg-gradient-to-br from-teal-700 to-emerald-600 text-white flex items-center justify-center shadow-sm">
                    <Icon path={active.icon} className="h-[18px] w-[18px]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-teal-700 leading-none truncate">
                      Admin Console &middot; {active.group}
                    </p>
                    <h1 className="mt-1 text-sm sm:text-base font-display font-bold text-slate-900 leading-none truncate">
                      {active.label}
                    </h1>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  aria-expanded={mobileMenuOpen}
                  aria-label="Open admin navigation menu"
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-800 transition-colors shrink-0 cursor-pointer"
                >
                  <Icon path={ICONS.menu} className="h-4 w-4" />
                  <span>Menu</span>
                  {counts.openTickets > 0 && (
                    <span className="ml-0.5 rounded-full bg-amber-400 px-1.5 text-[10px] font-extrabold text-slate-950">
                      {counts.openTickets}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Clean Horizontal Web Navigation Strip */}
            <nav aria-label="Admin modules" className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {ALL_TABS.map((t) => {
                const isActive = tab === t.key;
                const badgeVal = t.badgeKey ? counts[t.badgeKey] : undefined;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => selectTab(t.key)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-teal-700 text-white border-teal-700 shadow-sm'
                        : 'bg-white/90 text-slate-700 border-white/80 hover:bg-white hover:text-teal-800'
                    }`}
                  >
                    <Icon path={t.icon} className={`h-3.5 w-3.5 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                    <span>{t.label}</span>
                    {t.alertBadge && badgeVal > 0 && (
                      <span className="rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-white">
                        {badgeVal}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Mobile Slide-Over Web Sidebar Drawer (< 920px) */}
          <AnimatePresence>
            {mobileMenuOpen && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Admin navigation drawer"
                className="fixed inset-0 z-50 flex min-[920px]:hidden"
              >
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.22 }}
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
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white shadow-sm">
                        <Icon path={ICONS.overview} className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-teal-700">ArogyaDisha</p>
                        <p className="truncate text-sm font-bold text-slate-900">Admin Control Desk</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMobileMenuOpen(false)}
                      aria-label="Close admin menu"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                    >
                      <Icon path={ICONS.close} className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Quick Module Filter */}
                  <div className="border-b border-slate-100 bg-slate-50/70 px-3.5 py-2.5 shrink-0">
                    <div className="relative">
                      <Icon path={ICONS.search} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                      <input
                        type="text"
                        value={navSearch}
                        onChange={(e) => setNavSearch(e.target.value)}
                        placeholder="Jump to module..."
                        className="input !pl-8 !py-2 text-xs"
                      />
                    </div>
                  </div>

                  {/* Grouped Scrollable Links */}
                  <nav className="flex-1 overflow-y-auto overscroll-contain px-3 py-3 space-y-4">
                    {filteredGroups.map((group) => (
                      <div key={group.title} className="space-y-1">
                        <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          {group.title}
                        </p>
                        {group.items.map((item) => {
                          const isActive = tab === item.key;
                          return (
                            <button
                              key={item.key}
                              type="button"
                              onClick={() => selectTab(item.key)}
                              className={`w-full flex min-h-[48px] items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors cursor-pointer ${
                                isActive
                                  ? 'bg-teal-50 text-teal-950 ring-1 ring-teal-200/80'
                                  : 'text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <span
                                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                                  isActive
                                    ? 'border-teal-700 bg-teal-700 text-white'
                                    : 'border-slate-200 bg-white text-slate-500'
                                }`}
                              >
                                <Icon path={item.icon} className="h-4 w-4" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className={`block truncate text-sm leading-tight ${isActive ? 'font-semibold text-teal-950' : 'font-medium text-slate-900'}`}>
                                  {item.label}
                                </span>
                                <span className="mt-0.5 block truncate text-[11px] text-slate-500">
                                  {item.desc}
                                </span>
                              </span>
                              {renderBadge(item, isActive)}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </nav>
                </motion.aside>
              </div>
            )}
          </AnimatePresence>

          {/* Desktop Clinical Executive Sidebar (920px+ including Desktop-on-Phone) */}
          <aside className="hidden min-[920px]:flex flex-col rounded-2xl border border-white/85 ring-1 ring-slate-900/[0.06] bg-white/88 backdrop-blur-md shadow-card p-3 space-y-3.5 min-[920px]:sticky min-[920px]:top-20 min-[920px]:max-h-[calc(100dvh-6rem)] min-[920px]:overflow-y-auto">
            {/* Console Brand Header */}
            <div className={`rounded-xl bg-gradient-to-br from-slate-900 via-slate-800 to-teal-950 text-white ${collapsed ? 'p-2 flex justify-center' : 'p-3.5'} flex items-center gap-3`}>
              <div className="h-9 w-9 shrink-0 rounded-xl bg-teal-500/20 border border-teal-400/35 text-teal-300 flex items-center justify-center">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" className="h-[18px] w-[18px]">
                  <path d="M12 2 3 7v6c0 5 4 8.5 9 9 5-.5 9-4 9-9V7l-9-5Z" />
                </svg>
              </div>
              {!collapsed && (
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span className="text-[10px] font-bold uppercase tracking-wider text-teal-300">Operations</span>
                  </div>
                  <h1 className="text-sm font-display font-bold text-white leading-tight truncate">
                    Admin Console
                  </h1>
                </div>
              )}
            </div>

            {/* Quick Module Filter (Desktop) */}
            {!collapsed && (
              <div className="relative">
                <Icon path={ICONS.search} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={navSearch}
                  onChange={(e) => setNavSearch(e.target.value)}
                  placeholder="Find module..."
                  className="input !pl-8 !py-1.5 text-xs bg-slate-50/70"
                />
              </div>
            )}

            {/* Grouped Navigation */}
            <nav aria-label="Admin navigation" className="flex-1 space-y-3.5">
              {filteredGroups.map((group, gi) => (
                <div key={group.title} className={gi > 0 ? 'border-t border-slate-100 pt-3' : ''}>
                  {!collapsed && (
                    <p className="px-2.5 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {group.title}
                    </p>
                  )}
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const isActive = tab === item.key;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => selectTab(item.key)}
                          title={collapsed ? item.label : undefined}
                          className={`group relative w-full ${
                            collapsed ? 'justify-center px-2' : 'px-2.5'
                          } py-2 rounded-xl text-[13px] font-medium text-left transition-colors cursor-pointer flex items-center gap-2.5 ${
                            isActive
                              ? 'bg-teal-50/90 text-teal-950 font-semibold'
                              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                          }`}
                        >
                          {isActive && (
                            <motion.span
                              layoutId="admin-nav-indicator"
                              className="absolute left-0 top-1.5 bottom-1.5 w-[3px] bg-teal-700 rounded-r-full"
                              transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                            />
                          )}
                          <Icon
                            path={item.icon}
                            className={`h-[17px] w-[17px] shrink-0 transition-colors ${
                              isActive ? 'text-teal-700' : 'text-slate-400 group-hover:text-slate-600'
                            }`}
                          />
                          {!collapsed && (
                            <>
                              <span className="truncate">{item.label}</span>
                              {renderBadge(item, isActive)}
                            </>
                          )}
                        </button>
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

          {/* Main Interactive Workspace Column */}
          <div className="min-w-0 w-full space-y-4">
            {/* Contextual Module Header Bar (shown on non-overview modules for clear navigation context) */}
            {tab !== 'overview' && (
              <div className="rounded-xl border border-white/85 ring-1 ring-slate-900/[0.05] bg-white/85 backdrop-blur-md px-4 sm:px-5 py-3.5 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 border border-teal-100 text-teal-700">
                    <Icon path={active.icon} className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                      <button
                        type="button"
                        onClick={() => selectTab('overview')}
                        className="hover:text-teal-700 transition-colors cursor-pointer"
                      >
                        Overview
                      </button>
                      <span>/</span>
                      <span>{active.group}</span>
                    </div>
                    <h2 className="text-base sm:text-lg font-display font-bold text-slate-900 truncate">
                      {active.label}
                    </h2>
                    <p className="text-xs text-slate-500 truncate">{active.desc}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={() => {
                      setPanelRefreshKey((k) => k + 1);
                      syncSidebarCounts();
                    }}
                    className="btn-secondary !py-1.5 !px-3 text-xs"
                  >
                    ↻ Sync
                  </button>
                  <button
                    type="button"
                    onClick={() => selectTab('overview')}
                    className="btn-ghost !py-1.5 !px-3 text-xs"
                  >
                    &larr; Overview
                  </button>
                </div>
              </div>
            )}

            {/* Smooth Animated Active Module */}
            <AnimatePresence mode="wait">
              <motion.div
                key={`${tab}-${panelRefreshKey}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className="w-full min-w-0"
              >
                {ActiveComponent && (
                  <ActiveComponent
                    onNavigate={selectTab}
                    onMetricsSync={handleMetricsSync}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </ConfirmProvider>
    </ToastProvider>
  );
}
