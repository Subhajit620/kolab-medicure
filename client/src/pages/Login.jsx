import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import api, { apiErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { AnimatePresence, motion } from '../components/motion';
import TuskMedWordmark from '../components/TuskMedWordmark';
import './Login.css';

export default function Login() {
  const [mobile, setMobile] = useState('');
  const [otpId, setOtpId] = useState(null);
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState(null);
  const [resendIn, setResendIn] = useState(0);
  const [otpRequested, setOtpRequested] = useState(false);
  const [needsPolicy, setNeedsPolicy] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { account, refresh } = useAuth();
  const navigate = useNavigate();
  const { state } = useLocation();
  const cooldownRef = useRef(null);
  const returnTo = /^\/consultation\/[\w-]+$/.test(state?.consultationPath || '') ? state.consultationPath : null;

  useEffect(() => {
    if (account && !account.acceptedPolicy) {
      setNeedsPolicy(true);
    }
  }, [account]);

  useEffect(() => () => {
    if (cooldownRef.current) clearInterval(cooldownRef.current);
  }, []);

  const clearCooldown = () => {
    if (cooldownRef.current) {
      clearInterval(cooldownRef.current);
      cooldownRef.current = null;
    }
    setResendIn(0);
  };

  const tickResendCooldown = (seconds) => {
    clearCooldown();
    let remaining = seconds;
    setResendIn(remaining);
    if (remaining <= 0) return;
    cooldownRef.current = setInterval(() => {
      remaining -= 1;
      setResendIn(Math.max(0, remaining));
      if (remaining <= 0) clearCooldown();
    }, 1000);
  };

  const handleMobileChange = (nextVal) => {
    const digits = nextVal.replace(/[^\d]/g, '');
    setMobile(digits);
    if (otpRequested) {
      clearCooldown();
      setOtpRequested(false);
      setOtpId(null);
      setCode('');
      setDevCode(null);
      setError('');
    }
  };

  const requestOtp = async (e) => {
    e?.preventDefault();
    if (!mobile) return;
    setError('');
    setBusy(true);
    try {
      const cleanDigits = mobile.replace(/[^\d]/g, '').replace(/^0+/, '');
      const normalized10 =
        cleanDigits.length === 12 && cleanDigits.startsWith('91') ? cleanDigits.slice(2) : cleanDigits;
      const formattedMobile = `+91${normalized10}`;
      const res = await api.post('/auth/otp/request', { mobile: formattedMobile });
      if (res.data.bypassed) {
        if (res.data.needsPolicyAcceptance) {
          setNeedsPolicy(true);
        } else {
          await refresh();
          const role = res.data.account?.role;
          if (returnTo) {
            navigate(returnTo, { replace: true });
          } else if (role === 'DOCTOR') {
            navigate('/doctor', { replace: true });
          } else if (role === 'ADMIN') {
            navigate('/admin', { replace: true });
          } else {
            navigate('/patient', { replace: true });
          }
        }
        return;
      }
      setOtpId(res.data.otpId);
      const receivedCode = res.data.devCode || res.data.code || null;
      setDevCode(receivedCode);
      if (receivedCode) {
        setCode(String(receivedCode));
      }
      setResendIn(res.data.resendCooldownSeconds || 30);
      setOtpRequested(true);
      tickResendCooldown(res.data.resendCooldownSeconds || 30);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const resendOtp = async () => {
    if (!otpId) return;
    setError('');
    setBusy(true);
    try {
      const res = await api.post('/auth/otp/resend', { otpId });
      setOtpId(res.data.otpId);
      const receivedCode = res.data.devCode || res.data.code || null;
      setDevCode(receivedCode);
      if (receivedCode) {
        setCode(String(receivedCode));
      }
      setResendIn(res.data.resendCooldownSeconds || 30);
      tickResendCooldown(res.data.resendCooldownSeconds || 30);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async (e) => {
    e?.preventDefault();
    if (!otpId || !code) {
      setError('Please enter the OTP sent to your phone.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const res = await api.post('/auth/otp/verify', { otpId, code });
      if (res.data.needsPolicyAcceptance) {
        setNeedsPolicy(true);
      } else {
        await refresh();
        const role = res.data.account?.role;
        if (returnTo) {
          navigate(returnTo, { replace: true });
        } else if (role === 'DOCTOR') {
          navigate('/doctor', { replace: true });
        } else if (role === 'ADMIN') {
          navigate('/admin', { replace: true });
        } else {
          navigate('/patient', { replace: true });
        }
      }
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const acceptPolicy = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api.post('/auth/accept-policy');
      await refresh();
      const role = res.data.account?.role;
      if (returnTo) {
        navigate(returnTo, { replace: true });
      } else if (role === 'DOCTOR') {
        navigate('/doctor', { replace: true });
      } else if (role === 'ADMIN') {
        navigate('/admin', { replace: true });
      } else {
        navigate('/patient', { replace: true });
      }
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-page min-h-screen flex flex-col justify-between font-sans text-slate-900 overflow-x-clip">
      <div className="login-backdrop" aria-hidden="true">
        <div className="login-glow login-glow--teal" />
        <div className="login-glow login-glow--gold" />
      </div>

      {/* Top Glass Header */}
      <header className="w-full border-b border-slate-200/70 bg-white/80 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto py-3 sm:py-4 px-4 sm:px-10 flex items-center justify-between gap-2">
          <div
            onClick={() => navigate('/')}
            className="flex items-center gap-2 sm:gap-3 cursor-pointer group min-w-0"
            title="Back to Home"
          >
            <TuskMedWordmark
              className="h-7 sm:h-11 w-auto transition-transform duration-200 group-hover:scale-[1.02]"
              primaryColor="#0F172A"
              accentColor="#059669"
            />
          </div>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <span>&larr;</span>
            <span className="hidden xs:inline sm:inline">Back to Home</span>
            <span className="sm:hidden">Home</span>
          </button>
        </div>
      </header>

      {/* Main Split Card Container */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-3.5 sm:px-8 py-5 sm:py-12 flex flex-col justify-center items-center">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 w-full items-stretch">
          {/* Left Panel: Clinical Trust & How It Works (5 Cols — appears below form on mobile) */}
          <div className="order-2 lg:order-1 lg:col-span-5 rounded-2xl sm:rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 text-white p-5 sm:p-10 shadow-2xl border border-slate-800 flex flex-col justify-between relative overflow-hidden">
            <div className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-emerald-500/15 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-teal-500/15 blur-3xl" />

            <div className="relative z-10 space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[11px] font-bold uppercase tracking-wider">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                Passwordless WhatsApp Auth
              </div>

              <div className="space-y-2.5">
                <h1 className="text-2xl sm:text-3xl font-black text-white font-display leading-tight">
                  One unified login for your entire family&apos;s care.
                </h1>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Sign in securely with your mobile number. No passwords to remember—instant verification via WhatsApp OTP.
                </p>
              </div>

              {/* 3 Steps Vertical Timeline */}
              <div className="space-y-4 pt-2">
                {[
                  {
                    step: '01',
                    title: 'Verify Mobile via OTP',
                    desc: 'Enter your 10-digit mobile number to receive an instant verification code.',
                    icon: (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
                        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                      </svg>
                    ),
                  },
                  {
                    step: '02',
                    title: 'Choose Specialist & Slot',
                    desc: 'Browse verified doctors, view live slot availability, or post a symptom query.',
                    icon: (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
                        <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                        <line x1="16" y1="2" x2="16" y2="6" />
                        <line x1="8" y1="2" x2="8" y2="6" />
                        <line x1="3" y1="10" x2="21" y2="10" />
                      </svg>
                    ),
                  },
                  {
                    step: '03',
                    title: 'Join HD Video Call & Get Rx',
                    desc: 'Consult face-to-face in our encrypted WebRTC room and download your digital Rx.',
                    icon: (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
                        <polygon points="23 7 16 12 23 17 23 7" />
                        <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                      </svg>
                    ),
                  },
                ].map((item) => (
                  <div
                    key={item.step}
                    className="flex items-start gap-3.5 p-3.5 rounded-2xl bg-white/5 border border-white/10 hover:bg-white/10 transition-colors"
                  >
                    <div className="h-10 w-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
                      {item.icon}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono font-bold text-emerald-400">{item.step}</span>
                        <h3 className="text-sm font-bold text-white">{item.title}</h3>
                      </div>
                      <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="relative z-10 pt-6 mt-6 border-t border-white/10 flex items-center justify-between text-xs text-slate-400">
              <span>Patients &middot; Doctors &middot; Admins</span>
              <span className="text-emerald-400 font-semibold">🔒 256-Bit SSL</span>
            </div>
          </div>

          {/* Right Panel: Interactive OTP Login Form (7 Cols — appears first on mobile) */}
          <div className="order-1 lg:order-2 lg:col-span-7 bg-white rounded-2xl sm:rounded-3xl p-5 sm:p-10 lg:p-11 shadow-elevated border border-slate-200/90 flex flex-col justify-between">
            <div className="max-w-md mx-auto w-full space-y-5 sm:space-y-6 my-auto">
              {/* Header */}
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
                  <span>🩺</span>
                  <span>MediCore Solutions Portal</span>
                </div>
                <h2 className="text-xl sm:text-3xl font-black text-slate-900 font-display">
                  Sign in or create account
                </h2>
                <p className="text-xs sm:text-sm text-slate-500">
                  Enter your mobile number to receive a 6-digit verification code.
                </p>
              </div>

              {/* Error Banner */}
              <AnimatePresence>
                {error && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, height: 0 }}
                    animate={{ opacity: 1, y: 0, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="text-xs sm:text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-2xl px-4 py-3 overflow-hidden font-medium flex items-center gap-2"
                  >
                    <span>⚠️</span>
                    <span>{error}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Prominent On-Screen 6-Digit Verification Code Display */}
              {devCode && (
                <div className="rounded-2xl bg-gradient-to-r from-emerald-950 via-slate-900 to-emerald-950 text-white p-3.5 sm:p-5 border-2 border-emerald-500 shadow-lg space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 animate-ping" />
                      <span>Your 6-Digit Verification Code</span>
                    </div>
                    <span className="text-[11px] font-bold text-emerald-400 bg-emerald-500/15 px-2.5 py-0.5 rounded-full shrink-0">
                      ✓ Auto-filled below
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                    <div className="grid grid-cols-6 gap-1.5 sm:gap-2 flex-1">
                      {String(devCode)
                        .split('')
                        .map((digit, idx) => (
                          <span
                            key={idx}
                            className="h-10 sm:h-12 w-full rounded-xl bg-white/10 border border-emerald-400/40 flex items-center justify-center font-mono text-lg sm:text-2xl font-black text-emerald-300 shadow-inner"
                          >
                            {digit}
                          </span>
                        ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setCode(String(devCode));
                        navigator.clipboard?.writeText(String(devCode)).catch(() => {});
                      }}
                      className="w-full sm:w-auto px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs transition-colors cursor-pointer shrink-0"
                    >
                      Copy / Fill
                    </button>
                  </div>
                </div>
              )}

              {/* Policy Modal / Step */}
              {needsPolicy ? (
                <div className="space-y-5 pt-2">
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                    <div className="text-sm font-bold text-slate-900">Terms &amp; Telemedicine Consent</div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Before accessing your healthcare dashboard, please review and accept our patient privacy and teleconsultation terms.
                    </p>
                    <label className="flex items-start gap-3 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl p-3.5 cursor-pointer">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        checked={agreed}
                        onChange={(e) => setAgreed(e.target.checked)}
                      />
                      <span className="text-slate-700">
                        I agree to the <span className="font-bold text-emerald-700">Privacy Policy</span> and{' '}
                        <span className="font-bold text-emerald-700">Terms of Teleconsultation Service</span>.
                      </span>
                    </label>
                  </div>

                  <button
                    type="button"
                    className="w-full btn-primary py-3.5 text-sm font-bold"
                    disabled={!agreed || busy}
                    onClick={acceptPolicy}
                  >
                    {busy ? 'Activating Account…' : 'Continue to Dashboard →'}
                  </button>
                </div>
              ) : (
                <form className="space-y-5" onSubmit={(e) => e.preventDefault()}>
                  {/* Phone Number Field */}
                  <div>
                    <label className="label">Mobile Number</label>
                    <div className="flex rounded-xl bg-slate-50 border border-slate-200 overflow-hidden focus-within:ring-2 focus-within:ring-emerald-500/20 focus-within:border-emerald-500 focus-within:bg-white transition-all">
                      <div className="flex items-center gap-2 px-3 sm:px-3.5 bg-slate-100/80 text-sm font-bold text-slate-700 border-r border-slate-200 select-none py-3 shrink-0">
                        <svg className="w-5 h-3.5 rounded-[2px] shadow-sm shrink-0" viewBox="0 0 640 480">
                          <path fill="#f93" d="M0 0h640v160H0z" />
                          <path fill="#fff" d="M0 160h640v160H0z" />
                          <path fill="#128807" d="M0 320h640v160H0z" />
                          <g transform="matrix(3.2 0 0 3.2 320 240)">
                            <circle r="20" fill="none" stroke="#008" strokeWidth="2" />
                            <circle r="3.5" fill="#008" />
                          </g>
                        </svg>
                        <span>+91</span>
                      </div>
                      <input
                        type="tel"
                        className="min-w-0 w-full flex-1 bg-transparent px-3 sm:px-3.5 py-3 text-sm font-bold text-slate-900 focus:outline-none placeholder:text-slate-400 placeholder:font-normal"
                        placeholder="Enter 10-digit mobile number"
                        value={mobile}
                        onChange={(e) => handleMobileChange(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !otpRequested && mobile && !busy) {
                            e.preventDefault();
                            requestOtp();
                          }
                        }}
                        required
                      />
                    </div>
                  </div>

                  {/* Get / Resend OTP Button */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={otpRequested && resendIn <= 0 ? resendOtp : requestOtp}
                      disabled={busy || !mobile || (otpRequested && resendIn > 0)}
                      className={`w-full py-3 rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2 cursor-pointer ${
                        otpRequested
                          ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 disabled:opacity-60'
                          : 'btn-primary'
                      }`}
                    >
                      {busy && !otpRequested
                        ? 'Sending Verification Code…'
                        : otpRequested
                        ? resendIn > 0
                          ? `Resend OTP available in ${resendIn}s`
                          : '↻ Resend Verification Code'
                        : 'Send Verification OTP →'}
                    </button>
                  </div>

                  {/* Enter OTP Field */}
                  <div className="pt-1 border-t border-slate-100">
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 mb-1.5">
                      <label className="label !mb-0">6-Digit Verification Code</label>
                      {otpRequested && (
                        <span className="text-[11px] font-semibold text-emerald-600">Code sent to +91 {mobile}</span>
                      )}
                    </div>
                    <input
                      type="text"
                      maxLength={6}
                      className="input font-mono text-base font-bold tracking-[0.35em] text-center py-3"
                      placeholder="••••••"
                      value={code}
                      onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                    />
                  </div>

                  {/* Verify & Login Button */}
                  <button
                    type="button"
                    onClick={verifyOtp}
                    disabled={busy || !code || code.length < 4}
                    className="w-full btn-primary py-3.5 text-sm font-bold flex items-center justify-center gap-2"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                    <span>{busy ? 'Verifying & Signing In…' : 'Verify & Access Portal'}</span>
                  </button>
                </form>
              )}

              {/* Bottom Info Callout */}
              <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3.5 text-xs text-slate-600 text-center leading-relaxed">
                <span className="font-bold text-slate-900">Already registered?</span> Sign in with the same mobile number to access your family profiles and medical records.
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="text-center text-xs text-slate-400 py-5 border-t border-slate-200/60 bg-white/50 w-full">
        MediCore Solutions &middot; Secure Healthcare Authentication
      </footer>
    </div>
  );
}
