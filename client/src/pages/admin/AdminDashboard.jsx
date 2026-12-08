import { useState } from 'react';
import { motion } from '../../components/motion';
import { ToastProvider } from '../../components/Toast';
import { ConfirmProvider } from '../../components/ConfirmDialog';
import PatientWelcomePopup from '../../components/patient/PatientWelcomeBanner';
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
  doctors: 'M17 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M15 3.5a3 3 0 1 1 0 6M9 8.5a3 3 0 1 0 0-6M22 20v-1a3.5 3.5 0 0 0-2.5-3.35',
  patients: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM19 8v6M22 11h-6',
  slots: 'M7 3v3M17 3v3M4 8h16M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z',
  appointments: 'M12 8v5l3 2M4 12a8 8 0 1 1 3.05 6.29M4 12v5m0-5H2m2 5 3.5-1',
  prescriptions: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
  payments: 'M4 19V9m6 10V5m6 14v-7M3 19h18',
  promos: 'M12.6 2.6 21 11a2 2 0 0 1 0 2.8l-6.2 6.2a2 2 0 0 1-2.8 0L2.6 10.6A2 2 0 0 1 2 9.2V3a1 1 0 0 1 1-1h6.2a2 2 0 0 1 1.4.6ZM7 7h.01',
  tickets: 'M3 18v-6a9 9 0 0 1 18 0v6M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3v5ZM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3v5Z',
  config: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z',
};

function Icon({ path, className = 'h-[18px] w-[18px]' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

const TABS = [
  { key: 'patients', label: 'Patients & Book', icon: ICONS.patients, Component: PatientsAndBookingPanel },
  { key: 'doctors', label: 'Doctors', icon: ICONS.doctors, Component: DoctorsPanel },
  { key: 'slots', label: 'Slots', icon: ICONS.slots, Component: SlotsPanel },
  { key: 'appointments', label: 'Appointments', icon: ICONS.appointments, Component: AppointmentsPanel },
  { key: 'prescriptions', label: 'Prescriptions', icon: ICONS.prescriptions, Component: PrescriptionsPanel },
  { key: 'payments', label: 'Payments', icon: ICONS.payments, Component: PaymentsPanel },
  { key: 'promos', label: 'Promo Codes', icon: ICONS.promos, Component: PromoCodesPanel },
  { key: 'tickets', label: 'Support Tickets', icon: ICONS.tickets, Component: TicketsPanel },
  { key: 'config', label: 'Settings', icon: ICONS.config, Component: ConfigPanel },
];

export default function AdminDashboard() {
  const [tab, setTab] = useState('patients');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const active = TABS.find((t) => t.key === tab);
  const Active = active?.Component;

  const selectTab = (key) => {
    setTab(key);
    setMobileMenuOpen(false);
  };

  return (
    <ToastProvider>
      <ConfirmProvider>
        <PatientWelcomePopup role="ADMIN" name="Admin" />
        <div className={`grid grid-cols-1 ${collapsed ? 'lg:grid-cols-[78px_1fr]' : 'lg:grid-cols-[220px_1fr] xl:grid-cols-[260px_1fr]'} gap-5 xl:gap-7 items-start transition-all duration-300`}>
          {/* Mobile & Tablet Header + Horizontal Scrollable Tab Strip (< lg) */}
          <div className="lg:hidden space-y-2.5 min-w-0">
            <div className="bg-white rounded-2xl shadow-card border border-slate-200/80 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-9 w-9 shrink-0 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-600 text-white flex items-center justify-center shadow-sm">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="h-4.5 w-4.5">
                      <path d="M12 2 3 7v6c0 5 4 8.5 9 9 5-.5 9-4 9-9V7l-9-5Z" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <h1 className="text-[16px] font-display font-bold text-slate-900 leading-tight truncate">
                      Admin Control Desk
                    </h1>
                    <div className="text-xs text-emerald-700 font-bold truncate">
                      {active?.label}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setMobileMenuOpen((v) => !v)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-4 w-4">
                    {mobileMenuOpen ? (
                      <path d="M18 6 6 18M6 6l12 12" />
                    ) : (
                      <path d="M4 6h16M4 12h16M4 18h16" />
                    )}
                  </svg>
                  <span>Modules</span>
                </button>
              </div>

              {mobileMenuOpen && (
                <nav aria-label="Admin modules" className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-3 border-t border-slate-100 max-h-[60dvh] overflow-y-auto">
                  {TABS.map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => selectTab(t.key)}
                      className={`flex items-center gap-2.5 px-3 py-2.5 min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold text-left transition-colors cursor-pointer ${
                        tab === t.key
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'bg-slate-50/70 text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <Icon path={t.icon} className="h-4 w-4 shrink-0" />
                      <span className="truncate">{t.label}</span>
                    </button>
                  ))}
                </nav>
              )}
            </div>

            {/* Fast Horizontal Scrollable Pill Strip on Mobile/Tablet */}
            {!mobileMenuOpen && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                {TABS.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => selectTab(t.key)}
                    className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                      tab === t.key
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50'
                    }`}
                  >
                    <Icon path={t.icon} className="h-3.5 w-3.5 shrink-0" />
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Desktop Modern SaaS Sidebar (lg+) */}
          <motion.aside
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="hidden lg:flex flex-col bg-white rounded-2xl shadow-card border border-slate-200/80 p-3.5 space-y-4 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto"
          >
            {/* Admin Header Badge */}
            <div className={`rounded-xl bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 text-white ${collapsed ? 'p-2 flex flex-col items-center' : 'p-3.5'} flex items-center gap-3`}>
              <div className="h-9 w-9 shrink-0 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shadow-xs">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="h-4.5 w-4.5">
                  <path d="M12 2 3 7v6c0 5 4 8.5 9 9 5-.5 9-4 9-9V7l-9-5Z" />
                </svg>
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">Operations</div>
                  <h1 className="text-[15px] font-display font-bold text-white leading-tight truncate">Admin Console</h1>
                </div>
              )}
            </div>

            <nav className="flex flex-col gap-0.5 flex-1">
              {TABS.map((t, i) => {
                const isActive = tab === t.key;
                return (
                  <motion.button
                    key={t.key}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.25, delay: 0.03 * i }}
                    onClick={() => setTab(t.key)}
                    title={collapsed ? t.label : undefined}
                    className={`group relative w-full ${collapsed ? 'justify-center px-2' : 'px-3'} py-2.5 rounded-xl text-[13px] font-medium text-left transition-all duration-200 cursor-pointer flex items-center ${
                      isActive ? 'text-emerald-900 bg-emerald-50/90 font-semibold' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="admin-nav-indicator"
                        className="absolute left-0 top-2 bottom-2 w-1 bg-emerald-600 rounded-r-full"
                        transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                      />
                    )}
                    <span className={`relative flex items-center ${collapsed ? 'justify-center' : 'gap-2.5'} truncate`}>
                      <Icon
                        path={t.icon}
                        className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                          isActive ? 'text-emerald-600' : 'text-slate-400 group-hover:text-slate-600'
                        }`}
                      />
                      {!collapsed && <span className="truncate">{t.label}</span>}
                    </span>
                  </motion.button>
                );
              })}
            </nav>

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
          </motion.aside>

          <div className="min-w-0 w-full">
            <div key={tab} className="w-full">
              {Active && <Active />}
            </div>
          </div>
        </div>
      </ConfirmProvider>
    </ToastProvider>
  );
}
