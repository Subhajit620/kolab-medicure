import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { apiErrorMessage } from '../../api/client';
import { AnimatePresence, motion } from '../../components/motion';
import { PatientIcon, getInitials } from './PatientIcons';
import PatientWelcomePopup from '../../components/patient/PatientWelcomeBanner';

const PRIMARY = [
  { to: '/patient', label: 'Overview', desc: 'Dashboard & next visit', icon: 'home', end: true },
  { to: '/patient/book', label: 'Book appointment', desc: 'Video or in-clinic slot', icon: 'calendar' },
  {
    to: '/patient/past-records',
    label: 'Visit records',
    desc: 'Past visits & prescriptions',
    icon: 'records',
    also: ['/patient/appointments', '/patient/past-appointments'],
  },
  { to: '/patient/messages', label: 'Messages', desc: 'Doctor chats & call links', icon: 'message' },
];

const GROUPS = [
  {
    title: 'Care',
    links: [
      { to: '/patient/doctors', label: 'Find a doctor', desc: 'Browse specialists & fees', icon: 'stethoscope' },
      { to: '/patient/post-query', label: 'Symptom triage', desc: 'Match symptoms to a doctor', icon: 'triage' },
      { to: '/patient/support', label: 'Help & support', desc: 'Raise or track a ticket', icon: 'support' },
    ],
  },
  {
    title: 'Health records',
    links: [
      { to: '/patient/upload-documents', label: 'Report library', desc: 'Upload & share lab files', icon: 'upload' },
      { to: '/patient/health-monitoring', label: 'Vitals & labs', desc: 'BP, SpO2, pulse & logs', icon: 'pulse' },
    ],
  },
  {
    title: 'Account',
    links: [
      { to: '/patient/personal-info', label: 'Personal information', desc: 'Allergies, blood group & info', icon: 'user', also: ['/patient/profile'] },
      { to: '/patient/change-patient', label: 'Family profiles', desc: 'Add or switch members', icon: 'users', also: ['/patient/patients', '/patient/register-patient'] },
    ],
  },
];

function matches(pathname, { to, end, also = [] }) {
  if (end) return pathname.replace(/\/$/, '') === to;
  return [to, ...also].some((route) => pathname === route || pathname.startsWith(route + '/'));
}

function PortalLink({ item, pathname, onClick, detailed = false }) {
  const active = matches(pathname, item);

  if (detailed) {
    return (
      <Link
        to={item.to}
        onClick={onClick}
        aria-current={active ? 'page' : undefined}
        className={`group flex min-h-[48px] items-center gap-3 rounded-xl px-3 py-2.5 transition-colors ${
          active
            ? 'bg-teal-50 text-teal-950 ring-1 ring-teal-200/80'
            : 'text-slate-700 hover:bg-slate-50 active:bg-slate-100'
        }`}
      >
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
            active
              ? 'border-teal-200 bg-teal-700 text-white shadow-sm'
              : 'border-slate-200/80 bg-white text-slate-500 group-hover:text-teal-700'
          }`}
        >
          <PatientIcon name={item.icon} className="h-[18px] w-[18px]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-sm leading-tight ${active ? 'font-semibold text-teal-950' : 'font-medium text-slate-900'}`}>
            {item.label}
          </span>
          {item.desc && (
            <span className="mt-0.5 block truncate text-[11px] text-slate-500">
              {item.desc}
            </span>
          )}
        </span>
        {active ? (
          <span className="shrink-0 rounded-full bg-teal-100 px-2 py-0.5 text-[10px] font-semibold text-teal-800">
            Active
          </span>
        ) : (
          <PatientIcon name="chevronRight" className="h-4 w-4 shrink-0 text-slate-300 group-hover:text-slate-500" />
        )}
      </Link>
    );
  }

  return (
    <Link
      to={item.to}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`group relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13.5px] transition-colors ${
        active
          ? 'bg-teal-50/90 font-semibold text-teal-900'
          : 'font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900'
      }`}
    >
      {active && (
        <span
          aria-hidden="true"
          className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-teal-700"
        />
      )}
      <PatientIcon
        name={item.icon}
        className={`h-4 w-4 shrink-0 ${active ? 'text-teal-700' : 'text-slate-400 group-hover:text-slate-600'}`}
      />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

function PortalDialog({ dialogRef, title, titleId, children }) {
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClick={(event) => {
        if (event.target === dialogRef.current) dialogRef.current.close();
      }}
      className="m-auto max-h-[85dvh] w-11/12 max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-elevated backdrop:bg-slate-900/35 backdrop:backdrop-blur-[2px]"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-slate-100 bg-white px-5 py-4">
        <h2 id={titleId} className="text-base font-semibold text-slate-900">{title}</h2>
        <form method="dialog">
          <button
            type="submit"
            aria-label="Close dialog"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
          >
            <PatientIcon name="close" className="h-4 w-4" />
          </button>
        </form>
      </div>
      <div className="space-y-3 px-5 py-4">{children}</div>
    </dialog>
  );
}

export default function PatientLayout() {
  const { activePatient, patients, switchActivePatient, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const patientDialog = useRef(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [switching, setSwitching] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    patientDialog.current?.close();
    setMobileNavOpen(false);
  }, [pathname]);

  // Close mobile menu on Escape and prevent background scroll while open
  useEffect(() => {
    if (!mobileNavOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setMobileNavOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileNavOpen]);

  // Auto-close mobile drawer when switching to desktop / desktop-on-phone viewport (>= 920px)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 920px)');
    const onChange = (e) => {
      if (e.matches) setMobileNavOpen(false);
    };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  async function selectPatient(id) {
    if (switching || id === activePatient?.id) return;
    setSwitching(id);
    setError('');
    try {
      await switchActivePatient(id);
      patientDialog.current?.close();
      navigate('/patient');
    } catch (failure) {
      setError(apiErrorMessage(failure, 'Could not switch patients.'));
    } finally {
      setSwitching(null);
    }
  }

  function openPatientDialog() {
    setMobileNavOpen(false);
    setError('');
    patientDialog.current?.showModal();
  }

  async function handleSignOut() {
    setMobileNavOpen(false);
    await logout();
    navigate('/login');
  }

  const allNavLinks = [...PRIMARY, ...GROUPS.flatMap((g) => g.links)];
  const currentPage = allNavLinks.find((item) => matches(pathname, item));
  const patientMeta = [
    activePatient?.age !== undefined && activePatient?.age !== null ? `${activePatient.age} yrs` : null,
    activePatient?.gender ? activePatient.gender.charAt(0) + activePatient.gender.slice(1).toLowerCase() : null,
    activePatient?.city || null,
  ].filter(Boolean).join(' · ');

  return (
    <div className="mx-auto w-full max-w-[1360px] pb-8">
      <PatientWelcomePopup patientName={activePatient?.name} />

      {/* Mobile / Tablet Web-Style Top Portal Navbar (< 920px) */}
      <div className="mb-4 space-y-2.5 min-[920px]:hidden">
        <div className="rounded-xl border border-white/80 ring-1 ring-slate-900/[0.06] bg-white/90 backdrop-blur-md px-3.5 py-2.5 shadow-card">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-xs font-semibold text-teal-800 border border-teal-100">
                {getInitials(activePatient?.name)}
              </div>
              <div className="min-w-0">
                <p className="truncate text-[11px] font-medium text-teal-700 leading-none">
                  {currentPage?.label || 'Patient Portal'}
                </p>
                <p className="mt-1 truncate text-sm font-semibold text-slate-900 leading-none">
                  {activePatient?.name || 'Select a patient'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                className="btn-secondary !py-2 !px-2.5 text-xs shrink-0"
                onClick={openPatientDialog}
                aria-haspopup="dialog"
              >
                Switch
              </button>
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-expanded={mobileNavOpen}
                aria-controls="patient-mobile-drawer"
                aria-label="Open patient menu"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-800 active:bg-teal-900 transition-colors cursor-pointer shrink-0"
              >
                <PatientIcon name="menu" className="h-4 w-4" />
                <span>Menu</span>
              </button>
            </div>
          </div>
        </div>

        {/* Horizontal Web-Style Top Navigation Links */}
        <nav
          aria-label="Patient navigation"
          className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
        >
          {allNavLinks.map((item) => {
            const active = matches(pathname, item);
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'border-teal-700 bg-teal-700 text-white shadow-sm'
                    : 'border-white/80 bg-white/90 text-slate-700 hover:bg-white hover:text-teal-800'
                }`}
              >
                <PatientIcon
                  name={item.icon}
                  className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* User-Friendly Slide-Over Web Menu Drawer (< 920px) */}
      <AnimatePresence>
        {mobileNavOpen && (
          <div
            id="patient-mobile-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Patient navigation menu"
            className="fixed inset-0 z-50 flex min-[920px]:hidden"
          >
            {/* Soft Dismissible Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22 }}
              onClick={() => setMobileNavOpen(false)}
              className="fixed inset-0 bg-sky-950/30 backdrop-blur-[2px]"
            />

            {/* Smooth Slide-In Left Web Sidebar */}
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="relative z-10 flex h-[100dvh] w-[min(86vw,330px)] flex-col bg-white shadow-2xl border-r border-slate-200"
            >
              {/* Sticky Drawer Header */}
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-[#F0F9FF] to-white px-4 py-3.5 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-xs font-bold text-white shadow-sm">
                    {getInitials(activePatient?.name)}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {activePatient?.name || 'Patient Portal'}
                    </p>
                    <p className="truncate text-[11px] text-slate-500">
                      {patientMeta || 'Family health workspace'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close navigation menu"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer"
                >
                  <PatientIcon name="close" className="h-4 w-4" />
                </button>
              </div>

              {/* Quick Top Actions: Book Visit + Switch Profile */}
              <div className="grid grid-cols-2 gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3 shrink-0">
                <Link
                  to="/patient/book"
                  onClick={() => setMobileNavOpen(false)}
                  className="btn-primary !px-3 !py-2.5 text-xs font-semibold justify-center"
                >
                  <PatientIcon name="plus" className="h-3.5 w-3.5 shrink-0" />
                  <span>Book visit</span>
                </Link>
                <button
                  type="button"
                  onClick={openPatientDialog}
                  className="btn-secondary !px-3 !py-2.5 text-xs font-semibold justify-center"
                >
                  <PatientIcon name="users" className="h-3.5 w-3.5 shrink-0" />
                  <span>Switch ({patients.length})</span>
                </button>
              </div>

              {/* Scrollable Grouped Menu Links */}
              <nav aria-label="Patient portal menu" className="flex-1 overflow-y-auto overscroll-contain px-3 py-3 space-y-4">
                <div className="space-y-1">
                  <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Main
                  </p>
                  {PRIMARY.map((item) => (
                    <PortalLink
                      key={item.to}
                      item={item}
                      pathname={pathname}
                      detailed
                      onClick={() => setMobileNavOpen(false)}
                    />
                  ))}
                </div>

                {GROUPS.map(({ title, links }) => (
                  <div key={title} className="space-y-1 border-t border-slate-100 pt-3">
                    <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {title}
                    </p>
                    {links.map((item) => (
                      <PortalLink
                        key={item.to}
                        item={item}
                        pathname={pathname}
                        detailed
                        onClick={() => setMobileNavOpen(false)}
                      />
                    ))}
                  </div>
                ))}
              </nav>

              {/* Sticky Drawer Footer */}
              <div className="border-t border-slate-100 bg-slate-50/80 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shrink-0">
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="flex w-full min-h-[42px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 transition-colors cursor-pointer"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                    <polyline points="16 17 21 12 16 7" />
                    <line x1="21" y1="12" x2="9" y2="12" />
                  </svg>
                  <span>Sign out</span>
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Desktop Shell: Sticky Sidebar + Content (920px+ including Desktop-on-Phone) */}
      <div className="grid min-w-0 items-start gap-4 lg:gap-6 min-[920px]:grid-cols-[228px_minmax(0,1fr)] lg:grid-cols-[248px_minmax(0,1fr)] xl:grid-cols-[256px_minmax(0,1fr)]">
        <aside className="hidden min-[920px]:block sticky top-20 max-h-[calc(100dvh-6rem)] overflow-y-auto space-y-3 pr-0.5">
          {/* Integrated Active Patient Switcher */}
          <div className="rounded-xl border border-white/80 ring-1 ring-slate-900/[0.06] bg-white/85 backdrop-blur-md p-3.5 shadow-card">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-sm font-semibold text-teal-800 border border-teal-100">
                {getInitials(activePatient?.name)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-slate-500">Patient profile</p>
                <p className="truncate text-sm font-semibold text-slate-900">
                  {activePatient?.name || 'Select a patient'}
                </p>
                {patientMeta && (
                  <p className="truncate text-[11px] text-slate-500 mt-0.5">{patientMeta}</p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={openPatientDialog}
              aria-haspopup="dialog"
              className="mt-3 flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
            >
              <span>Switch patient ({patients.length})</span>
              <PatientIcon name="chevronDown" className="h-3.5 w-3.5 text-slate-400" />
            </button>
          </div>

          {/* Grouped Navigation */}
          <nav aria-label="Patient portal" className="rounded-xl border border-white/80 ring-1 ring-slate-900/[0.06] bg-white/85 backdrop-blur-md p-2.5 shadow-card space-y-3.5">
            <div className="space-y-0.5">
              {PRIMARY.map((item) => (
                <PortalLink key={item.to} item={item} pathname={pathname} />
              ))}
            </div>

            {GROUPS.map(({ title, links }) => (
              <div className="border-t border-slate-100 pt-3" key={title}>
                <p className="px-3 pb-1.5 text-[11px] font-medium text-slate-400">{title}</p>
                <div className="space-y-0.5">
                  {links.map((item) => (
                    <PortalLink key={item.to} item={item} pathname={pathname} />
                  ))}
                </div>
              </div>
            ))}
          </nav>
        </aside>

        <div className="min-w-0">
          <Outlet key={activePatient?.id} />
        </div>
      </div>

      {/* Switch Patient Dialog */}
      <PortalDialog dialogRef={patientDialog} title="Switch patient profile" titleId="patient-switch-title">
        {error && (
          <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {error}
          </p>
        )}
        <ul className="space-y-2">
          {patients.map((patient) => {
            const isCurrent = activePatient?.id === patient.id;
            return (
              <li key={patient.id}>
                <button
                  type="button"
                  disabled={Boolean(switching) || isCurrent}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left text-sm transition-colors cursor-pointer disabled:cursor-default ${
                    isCurrent
                      ? 'border-teal-200 bg-teal-50/50'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                  }`}
                  onClick={() => selectPatient(patient.id)}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-semibold ${
                      isCurrent ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-700'
                    }`}>
                      {getInitials(patient.name)}
                    </div>
                    <div className="min-w-0">
                      <span className="block truncate font-semibold text-slate-900">{patient.name}</span>
                      {patient.city && (
                        <span className="block truncate text-xs text-slate-500">{patient.city}</span>
                      )}
                    </div>
                  </div>
                  {isCurrent && (
                    <span className="shrink-0 rounded-md bg-teal-100/80 px-2 py-0.5 text-[11px] font-medium text-teal-800">
                      Active
                    </span>
                  )}
                  {switching === patient.id && (
                    <span role="status" className="shrink-0 text-xs text-slate-500">Switching…</span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        {!patients.length && (
          <p className="text-sm text-slate-500">Add a patient profile to get started.</p>
        )}
        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
          <Link className="btn-primary text-xs" to="/patient/register-patient" onClick={() => patientDialog.current?.close()}>
            <PatientIcon name="plus" className="h-3.5 w-3.5" />
            <span>Add family member</span>
          </Link>
          {activePatient && (
            <Link className="btn-secondary text-xs" to="/patient/personal-info" onClick={() => patientDialog.current?.close()}>
              Edit profile
            </Link>
          )}
        </div>
      </PortalDialog>
    </div>
  );
}
