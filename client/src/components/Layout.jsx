import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ArogyaDishaWordmark from './ArogyaDishaWordmark';

export default function Layout() {
  const { account, activePatient, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const inPatientPortal = account?.role === 'PATIENT' &&
    (location.pathname === '/patient' || location.pathname.startsWith('/patient/'));

  const onLogout = async () => {
    await logout();
    navigate('/login');
  };

  const onLogoClick = () => {
    if (account?.role === 'DOCTOR') navigate('/doctor');
    else if (account?.role === 'ADMIN') navigate('/admin');
    else navigate('/patient');
  };

  const roleBadge =
    account?.role === 'DOCTOR'
      ? { label: 'Specialist Workspace', color: 'bg-teal-50 text-teal-700 border-teal-200' }
      : account?.role === 'ADMIN'
      ? { label: 'Admin Control Center', color: 'bg-slate-900 text-emerald-400 border-slate-800' }
      : { label: 'Patient Health Portal', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' };

  const displayName =
    account?.role === 'PATIENT'
      ? activePatient?.name || account?.mobile
      : account?.mobile || 'Authenticated User';

  return (
    <div className="relative min-h-screen flex flex-col bg-[#E4F3FE] text-slate-900 w-full overflow-x-clip">
      {/* Light Colorful Animated Pastel Backdrop */}
      <div aria-hidden="true" className="portal-ambient-bg print:hidden">
        <span className="portal-ambient-wash portal-wash-mint" />
        <span className="portal-ambient-wash portal-wash-sky" />
        <span className="portal-ambient-wash portal-wash-peach" />
        <span className="portal-ambient-wash portal-wash-lavender" />
        <span className="portal-ambient-wash portal-wash-sun" />
      </div>

      {/* Clean Top Bar */}
      <header className="sticky top-0 z-30 w-full bg-white/75 backdrop-blur-lg border-b border-white/80 shadow-[0_1px_0_rgba(15,23,42,0.06)]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-3">
          {/* Brand Logo + Portal Context */}
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onClick={onLogoClick}
              className="flex items-center gap-2.5 cursor-pointer group shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 rounded-lg"
              title="Go to Dashboard"
            >
              <ArogyaDishaWordmark
                className="h-7 sm:h-9 w-auto transition-opacity duration-150 group-hover:opacity-90"
                primaryColor="#0F172A"
                accentColor="#0F766E"
              />
            </button>

            {account && inPatientPortal && (
              <div className="hidden sm:flex items-center pl-3.5 border-l border-slate-200">
                <span className="text-xs font-medium text-slate-500">Patient Portal</span>
              </div>
            )}

            {account && !inPatientPortal && (
              <div className="hidden lg:flex items-center gap-2.5 pl-3.5 border-l border-slate-200">
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium border ${roleBadge.color}`}>
                  <span className="h-1.5 w-1.5 rounded-full bg-teal-600" />
                  {roleBadge.label}
                </span>
              </div>
            )}
          </div>

          {/* Right User Context & Actions */}
          {account && (
            <div className="flex items-center gap-2 sm:gap-3 shrink-0 min-w-0">
              {inPatientPortal && location.pathname !== '/patient/book' && (
                <button
                  type="button"
                  onClick={() => navigate('/patient/book')}
                  className="hidden sm:inline-flex btn-primary !py-1.5 !px-3.5 text-xs"
                >
                  Book visit
                </button>
              )}

              {/* Active User Capsule (non-patient portals) */}
              {!inPatientPortal && <div className="hidden sm:flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80">
                <div className="h-7 w-7 rounded-md bg-teal-700 text-white flex items-center justify-center font-semibold text-xs">
                  {String(displayName || 'U')[0]?.toUpperCase()}
                </div>
                <div className="text-left leading-tight">
                  <div className="text-xs font-semibold text-slate-800 truncate max-w-[140px]">
                    {displayName}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    {account.mobile}
                  </div>
                </div>
              </div>}

              {location.pathname !== '/' && !inPatientPortal && (
                <button
                  type="button"
                  onClick={() => navigate('/')}
                  aria-label="Home"
                  className="inline-flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-3.5 w-3.5">
                    <path d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3" />
                  </svg>
                  <span className="hidden lg:inline">Home</span>
                </button>
              )}

              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 bg-white hover:bg-slate-50 hover:text-slate-900 border border-slate-200 transition-colors cursor-pointer"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-3.5 w-3.5">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
                <span>Sign out</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main Content Container */}
      <main className="relative z-10 flex-1 w-full max-w-[1440px] mx-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-7">
        <Outlet />
      </main>

      {/* Clean SaaS Footer */}
      {!inPatientPortal && <footer className="relative z-10 border-t border-slate-200/70 bg-white/75 backdrop-blur-sm py-4 px-4 sm:px-8 w-full">
        <div className="max-w-[1600px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-left text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span className="font-semibold text-slate-600">ArogyaDisha</span>
            <span>&middot;</span>
            <span>{roleBadge.label}</span>
          </div>
          <div>
            256-Bit SSL Encrypted &middot; NMC Telemedicine Compliant
          </div>
        </div>
      </footer>}
    </div>
  );
}
