import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import api, { apiErrorMessage, setStoredAuthToken } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { AnimatePresence, motion } from '../components/motion';
import ArogyaDishaWordmark from '../components/ArogyaDishaWordmark';
import './Login.css';

const ROLE_CONFIG = {
  PATIENT: {
    key: 'PATIENT',
    param: 'patient',
    label: 'Patient',
    badge: 'Patient & Family Portal',
    image: '/hero-slides/slide-family.jpg',
    imageAlt: 'Indian family consulting a verified doctor online from home',
    icon: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
    title: 'Care for you and your family, all in one account.',
    subtitle:
      'Register once with your mobile number and password to book verified specialists, join HD video consultations, and manage family profiles.',
    steps: [
      {
        step: '01',
        title: 'Create Account or Sign In',
        desc: 'Register in seconds with your mobile number and password—no OTP delays.',
      },
      {
        step: '02',
        title: 'Choose Specialist & Slot',
        desc: 'Browse verified MD/MS doctors, check live slots, or post a symptom query.',
      },
      {
        step: '03',
        title: 'Consult & Download Rx',
        desc: 'Join encrypted HD video consultations and print signed digital prescriptions.',
      },
    ],
  },
  DOCTOR: {
    key: 'DOCTOR',
    param: 'doctor',
    label: 'Doctor',
    badge: 'Doctor Clinical Workspace',
    image: '/hero-slides/slide-doctor.jpg',
    imageAlt: 'Indian specialist doctor consulting warmly with a patient',
    icon: 'M4 4v5a4 4 0 0 0 8 0V4M8 13v3a4 4 0 0 0 8 0v-2m0 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z',
    title: 'Focused clinical workflow for verified specialists.',
    subtitle:
      'Sign in using the Doctor Login ID (or registered mobile number) and password issued by your platform administrator.',
    steps: [
      {
        step: '01',
        title: 'Admin-Issued Credentials',
        desc: 'Use your assigned Doctor ID (e.g. DOC001) and password from your administrator.',
      },
      {
        step: '02',
        title: 'Manage Schedule & Consults',
        desc: 'Review upcoming appointments, patient reports, and run live HD video sessions.',
      },
      {
        step: '03',
        title: 'Issue Digital Prescriptions',
        desc: 'Generate structured clinical notes and signed A4 prescriptions in seconds.',
      },
    ],
  },
  ADMIN: {
    key: 'ADMIN',
    param: 'admin',
    label: 'Admin',
    badge: 'Platform Operations Console',
    image: '/hero-slides/slide-admin.jpg',
    imageAlt: 'Indian healthcare administrator managing operations analytics in a sunlit modern office',
    icon: 'M12 2 3 7v6c0 5 4 8.5 9 9 5-.5 9-4 9-9V7l-9-5Z',
    title: 'Central control for clinics, doctors, and bookings.',
    subtitle:
      'Authorized administrator access for onboarding doctors, issuing doctor credentials, managing bookings, and monitoring platform health.',
    steps: [
      {
        step: '01',
        title: 'Verify Admin UID & Password',
        desc: 'Sign in with your administrator UID and secured password.',
      },
      {
        step: '02',
        title: 'Onboard & Manage Doctors',
        desc: 'Create doctor profiles, set or reset Doctor Login IDs and passwords anytime.',
      },
      {
        step: '03',
        title: 'Oversee Operations',
        desc: 'Monitor appointments, payments, promo codes, and clinical operations.',
      },
    ],
  },
};

function parseRoleParam(raw) {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'doctor') return 'DOCTOR';
  if (val === 'admin') return 'ADMIN';
  return 'PATIENT';
}

function EyeIcon({ open }) {
  return open ? (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  );
}

export default function Login() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialRole = parseRoleParam(searchParams.get('role'));
  const initialMode =
    initialRole === 'PATIENT' && String(searchParams.get('mode') || '').toLowerCase() === 'register'
      ? 'register'
      : 'login';

  const [role, setRole] = useState(initialRole);
  const [mode, setMode] = useState(initialMode); // 'login' | 'register' (Patient only)

  // Login state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Patient registration state
  const [regName, setRegName] = useState('');
  const [regMobile, setRegMobile] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [regGender, setRegGender] = useState('MALE');
  const [regAge, setRegAge] = useState('');
  const [regCity, setRegCity] = useState('');
  const [regConsent, setRegConsent] = useState(true);
  const [showRegPassword, setShowRegPassword] = useState(false);

  // Forgot / Regenerate Password via Email (Doctor & Patient)
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotStep, setForgotStep] = useState('email'); // 'email' | 'verify'
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotResetId, setForgotResetId] = useState('');
  const [forgotMaskedEmail, setForgotMaskedEmail] = useState('');
  const [forgotDevCode, setForgotDevCode] = useState('');
  const [forgotCode, setForgotCode] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [forgotCooldown, setForgotCooldown] = useState(0);
  const [copiedGeneratedPwd, setCopiedGeneratedPwd] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  // Policy acceptance step (for pre-existing accounts without policy timestamp)
  const [needsPolicy, setNeedsPolicy] = useState(false);
  const [agreed, setAgreed] = useState(false);

  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const { account, refresh, logout } = useAuth();
  const navigate = useNavigate();
  const { state } = useLocation();
  const returnTo = /^\/consultation\/[\w-]+$/.test(state?.consultationPath || '') ? state.consultationPath : null;

  // Sync URL query params (?role=...&mode=...) into local state when navigating from LandingPage
  useEffect(() => {
    const nextRole = parseRoleParam(searchParams.get('role'));
    const nextMode =
      nextRole === 'PATIENT' && String(searchParams.get('mode') || '').toLowerCase() === 'register'
        ? 'register'
        : 'login';
    setRole(nextRole);
    setMode(nextMode);
    setForgotOpen(false);
    setForgotStep('email');
    setError('');
    setSuccessMsg('');
  }, [searchParams]);

  useEffect(() => {
    if (account && !account.acceptedPolicy) {
      setNeedsPolicy(true);
    }
  }, [account]);

  const roleMeta = ROLE_CONFIG[role] || ROLE_CONFIG.PATIENT;

  const switchRole = (nextRole) => {
    setRole(nextRole);
    const nextMode = nextRole === 'PATIENT' ? mode : 'login';
    setMode(nextMode);
    setForgotOpen(false);
    setForgotStep('email');
    setIdentifier('');
    setPassword('');
    setError('');
    setSuccessMsg('');
    const nextParams = { role: ROLE_CONFIG[nextRole].param };
    if (nextRole === 'PATIENT' && nextMode === 'register') {
      nextParams.mode = 'register';
    }
    setSearchParams(nextParams, { replace: true, state });
  };

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setForgotOpen(false);
    setForgotStep('email');
    setError('');
    setSuccessMsg('');
    const nextParams = { role: 'patient' };
    if (nextMode === 'register') {
      nextParams.mode = 'register';
    }
    setSearchParams(nextParams, { replace: true, state });
  };

  useEffect(() => {
    if (forgotCooldown <= 0) return undefined;
    const t = setTimeout(() => setForgotCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [forgotCooldown]);

  const resetForgotState = () => {
    setForgotStep('email');
    setForgotResetId('');
    setForgotMaskedEmail('');
    setForgotDevCode('');
    setForgotCode('');
    setForgotNewPassword('');
    setForgotConfirmPassword('');
    setShowForgotPassword(false);
    setForgotCooldown(0);
    setCopiedGeneratedPwd(false);
  };

  const openForgotPassword = () => {
    setForgotOpen(true);
    setForgotEmail('');
    resetForgotState();
    setError('');
    setSuccessMsg('');
  };

  const closeForgotPassword = () => {
    setForgotOpen(false);
    resetForgotState();
    setError('');
  };

  const generateStrongPassword = () => {
    const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const lower = 'abcdefghijkmnopqrstuvwxyz';
    const digits = '23456789';
    const sym = '@#$!';
    const secureIndex = (len) => {
      if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
        const arr = new Uint32Array(1);
        window.crypto.getRandomValues(arr);
        return arr[0] % len;
      }
      return Math.floor(Math.random() * len);
    };
    const pick = (str) => str[secureIndex(str.length)];
    const pwd = `Arogya${pick(upper)}${pick(lower)}${pick(sym)}${pick(digits)}${pick(digits)}${pick(digits)}`;
    setForgotNewPassword(pwd);
    setForgotConfirmPassword(pwd);
    setShowForgotPassword(true);
    setCopiedGeneratedPwd(false);
  };

  const copyGeneratedPassword = async () => {
    if (!forgotNewPassword) return;
    try {
      await navigator.clipboard.writeText(forgotNewPassword);
      setCopiedGeneratedPwd(true);
      setTimeout(() => setCopiedGeneratedPwd(false), 2500);
    } catch {
      // Clipboard API unavailable
    }
  };

  const requestForgotCode = async (cleanEmail) => {
    setBusy(true);
    try {
      const res = await api.post('/auth/forgot-password/request', {
        email: cleanEmail,
        role,
      });
      setForgotResetId(res.data.resetId || '');
      setForgotMaskedEmail(res.data.maskedEmail || cleanEmail);
      setForgotDevCode(res.data.devCode || '');
      setForgotCode('');
      setForgotCooldown(Number(res.data.resendCooldownSeconds || 30));
      setForgotStep('verify');
      return { ok: true, maskedEmail: res.data.maskedEmail || cleanEmail };
    } catch (err) {
      setError(apiErrorMessage(err));
      return { ok: false };
    } finally {
      setBusy(false);
    }
  };

  const handleForgotRequest = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    const cleanEmail = forgotEmail.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setError('Please enter your valid registered email address.');
      return;
    }
    await requestForgotCode(cleanEmail);
  };

  const handleForgotResend = async () => {
    if (busy || forgotCooldown > 0) return;
    setError('');
    setSuccessMsg('');
    const cleanEmail = forgotEmail.trim().toLowerCase();
    if (!cleanEmail) {
      setForgotStep('email');
      return;
    }
    const result = await requestForgotCode(cleanEmail);
    if (result.ok) {
      setSuccessMsg(`A fresh 6-digit code was sent to ${result.maskedEmail}.`);
    }
  };

  const handleForgotReset = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (!forgotResetId) {
      setError('Reset session expired. Please request a new verification code.');
      setForgotStep('email');
      return;
    }
    if (!forgotCode.trim() || forgotCode.trim().length < 6) {
      setError('Please enter the 6-digit verification code sent to your email.');
      return;
    }
    if (forgotNewPassword.length < 6) {
      setError('New password must be at least 6 characters long.');
      return;
    }
    if (forgotNewPassword !== forgotConfirmPassword) {
      setError('Passwords do not match. Please re-enter carefully.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.post('/auth/forgot-password/reset', {
        resetId: forgotResetId,
        code: forgotCode.trim(),
        newPassword: forgotNewPassword,
      });
      setForgotOpen(false);
      resetForgotState();
      setPassword('');
      setSuccessMsg(res.data?.message || 'Password updated successfully. You can now sign in.');
    } catch (err) {
      const code = err?.response?.data?.error?.code;
      setError(apiErrorMessage(err));
      if (code === 'RESET_MAX_ATTEMPTS' || code === 'RESET_CODE_EXPIRED' || code === 'INVALID_RESET_SESSION') {
        setForgotCode('');
      }
    } finally {
      setBusy(false);
    }
  };

  const redirectAfterAuth = async (accountRole) => {
    await refresh();
    if (returnTo) {
      navigate(returnTo, { replace: true });
    } else if (accountRole === 'DOCTOR') {
      navigate('/doctor', { replace: true });
    } else if (accountRole === 'ADMIN') {
      navigate('/admin', { replace: true });
    } else {
      navigate('/patient', { replace: true });
    }
  };

  const formatIndianMobile = (raw) => {
    const cleanDigits = String(raw || '').replace(/[^\d]/g, '').replace(/^0+/, '');
    const normalized10 =
      cleanDigits.length === 12 && cleanDigits.startsWith('91') ? cleanDigits.slice(2) : cleanDigits;
    return normalized10.length === 10 ? `+91${normalized10}` : String(raw || '').trim();
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');

    const rawId = identifier.trim();
    if (!rawId) {
      setError(
        role === 'ADMIN'
          ? 'Please enter your Admin UID.'
          : role === 'DOCTOR'
          ? 'Please enter your Doctor ID or registered mobile number.'
          : 'Please enter your 10-digit mobile number.'
      );
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setBusy(true);
    try {
      const payloadIdentifier = role === 'PATIENT' ? formatIndianMobile(rawId) : rawId;
      const res = await api.post('/auth/login', {
        identifier: payloadIdentifier,
        password,
        role,
      });

      if (res.data?.token) {
        setStoredAuthToken(res.data.token);
      }

      if (res.data.needsPolicyAcceptance) {
        setNeedsPolicy(true);
      } else {
        await redirectAfterAuth(res.data.account?.role);
      }
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');

    const cleanName = regName.trim();
    const cleanEmail = regEmail.trim().toLowerCase();
    const digits = regMobile.replace(/[^\d]/g, '').replace(/^0+/, '');
    const mobile10 = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;

    if (cleanName.length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (mobile10.length !== 10) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setError('Please enter a valid email address (used for password recovery).');
      return;
    }
    if (regPassword.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (regPassword !== regConfirm) {
      setError('Passwords do not match. Please re-enter carefully.');
      return;
    }
    if (!regConsent) {
      setError('Please accept the Privacy Policy and Terms of Teleconsultation to continue.');
      return;
    }

    setBusy(true);
    try {
      const res = await api.post('/auth/register', {
        name: cleanName,
        mobile: `+91${mobile10}`,
        email: cleanEmail,
        password: regPassword,
        gender: regGender,
        age: regAge ? Number(regAge) : undefined,
        city: regCity.trim() || undefined,
        acceptPolicy: regConsent,
      });

      if (res.data?.token) {
        setStoredAuthToken(res.data.token);
      }

      if (res.data.needsPolicyAcceptance) {
        setNeedsPolicy(true);
      } else {
        await redirectAfterAuth(res.data.account?.role || 'PATIENT');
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
      await redirectAfterAuth(res.data.account?.role);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-page min-h-screen flex flex-col justify-between font-sans text-slate-900 overflow-x-clip">
      {/* Live Animated Sky-Blue Healthcare Backdrop Behind Page */}
      <div className="login-backdrop" aria-hidden="true">
        <AnimatePresence initial={false}>
          <motion.img
            key={`login-bg-${roleMeta.key}`}
            src={roleMeta.image}
            alt=""
            initial={{ opacity: 0, scale: 1.07 }}
            animate={{ opacity: 0.16, scale: [1.01, 1.05, 1.01] }}
            exit={{ opacity: 0 }}
            transition={{
              opacity: { duration: 0.9, ease: [0.22, 1, 0.36, 1] },
              scale: { duration: 18, repeat: Infinity, ease: 'easeInOut' },
            }}
            className="absolute inset-0 w-full h-full object-cover object-center select-none"
          />
        </AnimatePresence>

        {/* Soft Frosted Sky Veil */}
        <div className="absolute inset-0 bg-gradient-to-br from-[#E4F3FE]/85 via-[#EFF8FF]/75 to-[#E4F3FE]/90" />

        {/* Drifting Ambient Sky Orbs */}
        <div className="login-glow login-glow--sky" />
        <div className="login-glow login-glow--azure" />
        <div className="login-glow login-glow--mist" />

        {/* Expanding Soft Sonar Pulse Rings */}
        <div className="login-pulse-ring top-[14%] left-[8%] h-44 w-44" />
        <div className="login-pulse-ring top-[14%] left-[8%] h-44 w-44" style={{ animationDelay: '-3.5s' }} />
        <div className="login-pulse-ring bottom-[12%] right-[6%] h-56 w-56" style={{ animationDelay: '-2s' }} />
        <div className="login-pulse-ring bottom-[12%] right-[6%] h-56 w-56" style={{ animationDelay: '-5.5s' }} />

        {/* Live Sweeping Medical ECG Heartbeat Line */}
        <svg
          viewBox="0 0 1600 180"
          preserveAspectRatio="none"
          className="login-ecg-wave top-[22%] sm:top-[26%]"
        >
          <path
            d="M0 95 H310 L345 95 L368 42 L392 146 L422 24 L448 118 L472 95 H860 L892 95 L916 52 L938 134 L964 38 L988 112 L1012 95 H1600"
            fill="none"
            stroke="#0284C7"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="login-ecg-path"
          />
        </svg>

        {/* Floating Frosted Glass Medical Motifs (Desktop & Tablet) */}
        <div
          className="login-float-chip hidden sm:flex top-[14%] left-[4%] lg:left-[6%] h-12 w-12"
          style={{ '--float-dur': '9.5s' }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="w-5 h-5">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </div>

        <div
          className="login-float-chip hidden md:flex top-[18%] right-[5%] lg:right-[7%] h-14 w-14"
          style={{ '--float-dur': '12s', animationDelay: '-3s' }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6">
            <path d="M12 21s-7-4.5-9-9.5C1.5 7.5 4.5 4 8 4c2 0 3.5 1.2 4 2.5C12.5 5.2 14 4 16 4c3.5 0 6.5 3.5 5 7.5-2 5-9 9.5-9 9.5Z" />
          </svg>
        </div>

        <div
          className="login-float-chip hidden md:flex bottom-[16%] left-[5%] h-12 w-12"
          style={{ '--float-dur': '11s', animationDelay: '-5s' }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
            <path d="M12 2 3 7v6c0 5 4 8.5 9 9 5-.5 9-4 9-9V7l-9-5Z" />
          </svg>
        </div>

        <div
          className="login-float-chip hidden sm:flex bottom-[18%] right-[4%] lg:right-[6%] h-12 w-12"
          style={{ '--float-dur': '10.5s', animationDelay: '-2s' }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
            <path d="M4 4v5a4 4 0 0 0 8 0V4M8 13v3a4 4 0 0 0 8 0v-2m0 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z" />
          </svg>
        </div>
      </div>

      {/* Top Frosted Glassbar Header */}
      <header className="sticky top-0 z-30 w-full border-b border-white/85 bg-white/80 backdrop-blur-xl shadow-[0_6px_24px_-12px_rgba(2,132,199,0.16)]">
        <div className="max-w-7xl mx-auto py-3 sm:py-3.5 px-4 sm:px-8 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2 sm:gap-3 cursor-pointer group min-w-0 focus:outline-none rounded-xl"
            title="Back to Home"
          >
            <ArogyaDishaWordmark
              className="h-7 sm:h-10 w-auto transition-transform duration-200 group-hover:scale-[1.02]"
              primaryColor="#0F172A"
              accentColor="#0369A1"
            />
          </button>

          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl border border-sky-200/80 bg-white/90 hover:bg-sky-50 text-xs sm:text-sm font-semibold text-slate-700 hover:text-sky-900 shadow-sm transition-all cursor-pointer shrink-0"
          >
            <span>&larr;</span>
            <span className="hidden sm:inline">Back to Home</span>
            <span className="sm:hidden">Home</span>
          </button>
        </div>
      </header>

      {/* Main Executive Split Container */}
      <main className="relative z-10 flex-1 w-full max-w-6xl mx-auto px-3.5 sm:px-6 lg:px-8 py-6 sm:py-10 flex flex-col justify-center items-center">
        <div className="grid grid-cols-1 min-[920px]:grid-cols-12 gap-5 sm:gap-7 w-full items-stretch">
          {/* Left Panel: Deep Sky-Navy Executive Context Card (5 Cols — below form on mobile) */}
          <div className="order-2 min-[920px]:order-1 min-[920px]:col-span-5 rounded-3xl bg-gradient-to-br from-[#061326] via-[#0B2240] to-[#0B355A] text-white p-5 sm:p-7 lg:p-8 shadow-[0_28px_70px_-20px_rgba(2,132,199,0.42)] border border-sky-300/20 flex flex-col justify-between relative overflow-hidden">
            {/* Luminous Top Hairline & Architectural Ambient Glows */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-sky-300/75 to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-sky-400/25 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-cyan-400/15 blur-3xl"
            />

            <div className="relative z-10 space-y-5">
              {/* Role Badge Pill with Icon */}
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-sky-400/15 backdrop-blur-md border border-sky-300/30 text-sky-200 text-[11px] font-bold uppercase tracking-wider shadow-sm">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5 text-sky-300 shrink-0">
                  <path d={roleMeta.icon} />
                </svg>
                <span>{roleMeta.badge}</span>
              </div>

              {/* Headline & Subtitle */}
              <div className="space-y-2">
                <h1 className="text-2xl sm:text-[27px] font-bold text-white font-display leading-snug tracking-tight">
                  {roleMeta.title}
                </h1>
                <p className="text-xs sm:text-[13.5px] text-sky-100/80 leading-relaxed">
                  {roleMeta.subtitle}
                </p>
              </div>

              {/* Stylish Frosted Role Photo Showcase (Patient / Doctor / Admin) */}
              <div className="relative aspect-[16/9] w-full rounded-2xl overflow-hidden border border-sky-300/25 bg-sky-950/60 shadow-[0_14px_34px_-14px_rgba(2,132,199,0.5)]">
                <AnimatePresence mode="wait">
                  <motion.img
                    key={`role-preview-${roleMeta.key}`}
                    src={roleMeta.image}
                    alt={roleMeta.imageAlt}
                    initial={{ opacity: 0, scale: 1.05 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                    className="w-full h-full object-cover object-center"
                  />
                </AnimatePresence>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/65 via-slate-950/10 to-transparent"
                />
                <div className="absolute bottom-2.5 left-3 right-3 flex items-center text-[11px] font-semibold text-white/95">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-950/60 backdrop-blur-md border border-white/15 px-3 py-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    ArogyaDisha {roleMeta.label} Portal
                  </span>
                </div>
              </div>

              {/* Connected Luminous 3-Step Workflow Timeline */}
              <div className="relative space-y-2.5 pt-1">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-[29px] top-8 bottom-8 w-px bg-gradient-to-b from-sky-400/60 via-sky-300/30 to-transparent"
                />
                {roleMeta.steps.map((item) => (
                  <div
                    key={item.step}
                    className="group relative flex items-start gap-3.5 p-3.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] backdrop-blur-md border border-white/10 hover:border-sky-300/40 transition-all duration-200"
                  >
                    <div className="relative z-10 h-8 w-8 rounded-xl bg-gradient-to-br from-sky-500/35 to-sky-700/40 border border-sky-300/40 text-sky-100 flex items-center justify-center font-mono text-xs font-bold shrink-0 shadow-sm group-hover:scale-105 transition-transform">
                      {item.step}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-bold text-white leading-snug group-hover:text-sky-200 transition-colors">
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-300/90 mt-0.5 leading-relaxed">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Interactive Role Pill Footer */}
            <div className="relative z-10 pt-5 mt-5 border-t border-white/10 flex flex-wrap items-center gap-2 text-[11px]">
              {[
                { key: 'PATIENT', label: 'Patients' },
                { key: 'DOCTOR', label: 'Doctors' },
                { key: 'ADMIN', label: 'Admins' },
              ].map((pill) => {
                const isCurrent = role === pill.key;
                return (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => switchRole(pill.key)}
                    className={`px-3 py-1 rounded-full border font-semibold transition-all cursor-pointer ${
                      isCurrent
                        ? 'bg-sky-500/25 border-sky-300/50 text-white shadow-sm'
                        : 'bg-white/[0.04] border-white/10 text-sky-200/75 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Panel: Frosted Glass Role-Based Sign In & Registration Card (7 Cols — first on mobile) */}
          <div className="order-1 min-[920px]:order-2 min-[920px]:col-span-7 bg-white/85 backdrop-blur-2xl rounded-3xl border border-white/95 ring-1 ring-slate-900/[0.06] shadow-[0_24px_60px_-24px_rgba(2,132,199,0.22)] overflow-hidden flex flex-col">
            <div className="h-1 w-full bg-sky-600" />

            <div className="p-5 sm:p-8 lg:p-10 flex-1 flex flex-col justify-center">
              <div className="max-w-lg mx-auto w-full space-y-5">
                {/* Active Session Banner (prevents confusion if already signed in) */}
                {account && account.acceptedPolicy && (
                  <div className="rounded-2xl bg-sky-50/90 border border-sky-200/90 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-sky-950">
                        Signed in as {account.role.charAt(0) + account.role.slice(1).toLowerCase()}
                        {account.loginId ? ` (${account.loginId})` : account.mobile ? ` (${account.mobile})` : ''}
                      </div>
                      <p className="text-[11px] text-sky-800 mt-0.5">
                        Your session is active. Continue to your portal or sign out to switch accounts.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => redirectAfterAuth(account.role)}
                        className="rounded-xl bg-sky-700 hover:bg-sky-800 text-white py-1.5 px-3 text-xs font-bold whitespace-nowrap shadow-sm transition-colors cursor-pointer"
                      >
                        Open Portal &rarr;
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await logout();
                          setError('');
                        }}
                        className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 py-1.5 px-3 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
                      >
                        Sign Out
                      </button>
                    </div>
                  </div>
                )}

                {/* Role Switcher Segmented Glass Rail */}
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">
                    Sign In / Register As
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-sky-50/85 border border-sky-200/70">
                    {(['PATIENT', 'DOCTOR', 'ADMIN']).map((roleKey) => {
                      const active = role === roleKey;
                      const cfg = ROLE_CONFIG[roleKey];
                      return (
                        <button
                          key={roleKey}
                          type="button"
                          onClick={() => switchRole(roleKey)}
                          className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                            active
                              ? 'bg-sky-700 text-white shadow-sm'
                              : 'text-slate-600 hover:text-sky-900 hover:bg-white/80'
                          }`}
                        >
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5 shrink-0 hidden min-[380px]:block">
                            <path d={cfg.icon} />
                          </svg>
                          <span>{cfg.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Header + Patient Sign In / Register Mode Toggle */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h2 className="text-xl sm:text-2xl font-bold text-slate-900 font-display tracking-tight">
                      {forgotOpen
                        ? 'Reset & Regenerate Password'
                        : role === 'PATIENT'
                        ? mode === 'register'
                          ? 'Create Patient Account'
                          : 'Patient Sign In'
                        : role === 'DOCTOR'
                        ? 'Doctor Portal Sign In'
                        : 'Admin Console Sign In'}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600">
                      {forgotOpen
                        ? forgotStep === 'email'
                          ? `Enter your registered ${role === 'DOCTOR' ? 'Doctor' : 'Patient'} email ID to receive a 6-digit reset code.`
                          : `Enter the verification code sent to ${forgotMaskedEmail || 'your email'} and set or regenerate a new password.`
                        : role === 'PATIENT'
                        ? mode === 'register'
                          ? 'Register with your mobile number, email ID, and password to start booking.'
                          : 'Sign in with your registered mobile number and password.'
                        : role === 'DOCTOR'
                        ? 'Enter the Doctor ID (or mobile) and password provided by Admin.'
                        : 'Enter your Administrator UID and password.'}
                    </p>
                  </div>

                  {role === 'PATIENT' && !needsPolicy && !forgotOpen && (
                    <div className="inline-flex rounded-xl bg-sky-50 border border-sky-200/80 p-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          mode === 'login'
                            ? 'bg-sky-700 text-white shadow-sm'
                            : 'text-sky-800 hover:bg-white/80'
                        }`}
                      >
                        Sign In
                      </button>
                      <button
                        type="button"
                        onClick={() => switchMode('register')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          mode === 'register'
                            ? 'bg-sky-700 text-white shadow-sm'
                            : 'text-sky-800 hover:bg-white/80'
                        }`}
                      >
                        Register
                      </button>
                    </div>
                  )}
                </div>

                {/* Success Banner */}
                <AnimatePresence>
                  {successMsg && (
                    <motion.div
                      initial={{ opacity: 0, y: -6, height: 0 }}
                      animate={{ opacity: 1, y: 0, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="text-xs sm:text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3 overflow-hidden font-medium flex items-start gap-2"
                    >
                      <span className="shrink-0 mt-0.5">✓</span>
                      <span>{successMsg}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Error Banner */}
                <AnimatePresence>
                  {error && (
                    <motion.div
                      initial={{ opacity: 0, y: -6, height: 0 }}
                      animate={{ opacity: 1, y: 0, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="text-xs sm:text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-2xl px-4 py-3 overflow-hidden font-medium flex items-start gap-2"
                    >
                      <span className="shrink-0 mt-0.5">⚠️</span>
                      <span>{error}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Policy Acceptance Step */}
                {needsPolicy ? (
                  <div className="space-y-4 pt-1">
                    <div className="p-4 sm:p-5 rounded-2xl bg-sky-50/55 border border-sky-100 space-y-3">
                      <div className="text-sm font-bold text-slate-900">Terms &amp; Telemedicine Consent</div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Before accessing your healthcare dashboard, please review and accept our patient privacy and teleconsultation terms.
                      </p>
                      <label className="flex items-start gap-3 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl p-3.5 cursor-pointer">
                        <input
                          type="checkbox"
                          className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-sky-700"
                          checked={agreed}
                          onChange={(e) => setAgreed(e.target.checked)}
                        />
                        <span className="text-slate-700">
                          I agree to the <span className="font-bold text-sky-700">Privacy Policy</span> and{' '}
                          <span className="font-bold text-sky-700">Terms of Teleconsultation Service</span>.
                        </span>
                      </label>
                    </div>

                    <button
                      type="button"
                      className="w-full min-h-[48px] rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white py-3 text-sm font-bold shadow-sm hover:shadow-md transition-all cursor-pointer"
                      disabled={!agreed || busy}
                      onClick={acceptPolicy}
                    >
                      {busy ? 'Activating Account…' : 'Continue to Dashboard →'}
                    </button>
                  </div>
                ) : forgotOpen && role !== 'ADMIN' ? (
                  /* Forgot / Regenerate Password Flow via Registered Email */
                  forgotStep === 'email' ? (
                    <form className="space-y-4" onSubmit={handleForgotRequest}>
                      <div className="rounded-2xl bg-sky-50/50 border border-sky-100 p-4 sm:p-5 space-y-3.5">
                        <div>
                          <label className="label text-slate-700">Registered Email Address *</label>
                          <input
                            type="email"
                            className="input bg-white py-3 text-sm font-medium rounded-xl border-slate-200 focus:border-sky-500"
                            placeholder={role === 'DOCTOR' ? 'e.g. dr.priya@clinic.com' : 'e.g. name@example.com'}
                            value={forgotEmail}
                            onChange={(e) => setForgotEmail(e.target.value)}
                            autoComplete="email"
                            required
                          />
                          <p className="text-[11px] text-slate-500 mt-1.5">
                            We will send a 6-digit verification code to this email so you can regenerate your password.
                          </p>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full min-h-[48px] rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-60 text-white py-3 text-sm font-bold shadow-sm hover:shadow-md transition-all cursor-pointer"
                      >
                        {busy ? 'Sending Reset Code…' : 'Send Verification Code →'}
                      </button>

                      <p className="text-center text-xs text-slate-500">
                        Remembered your password?{' '}
                        <button
                          type="button"
                          onClick={closeForgotPassword}
                          className="font-bold text-sky-700 hover:text-sky-900 hover:underline cursor-pointer"
                        >
                          Back to Sign In
                        </button>
                      </p>
                    </form>
                  ) : (
                    <form className="space-y-4" onSubmit={handleForgotReset}>
                      <div className="rounded-2xl bg-sky-50/50 border border-sky-100 p-4 sm:p-5 space-y-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/90 border border-sky-200/80 px-3 py-2 text-xs text-slate-600">
                          <span className="min-w-0 truncate">
                            Code sent to <strong className="text-slate-900">{forgotMaskedEmail || forgotEmail}</strong>
                          </span>
                          <button
                            type="button"
                            onClick={handleForgotResend}
                            disabled={busy || forgotCooldown > 0}
                            className="font-bold text-sky-700 hover:text-sky-900 disabled:text-slate-400 disabled:no-underline hover:underline cursor-pointer shrink-0"
                          >
                            {forgotCooldown > 0 ? `Resend in ${forgotCooldown}s` : 'Resend code'}
                          </button>
                        </div>

                        {forgotDevCode && (
                          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
                            Dev mode code: <strong className="font-mono tracking-widest">{forgotDevCode}</strong>
                          </div>
                        )}

                        <div>
                          <label className="label text-slate-700">6-Digit Email Verification Code *</label>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            autoComplete="one-time-code"
                            className="input bg-white py-2.5 text-center font-mono text-base tracking-[0.35em] font-bold rounded-xl border-slate-200 focus:border-sky-500"
                            placeholder="000000"
                            value={forgotCode}
                            onChange={(e) => setForgotCode(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                            required
                          />
                        </div>

                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                            <label className="label text-slate-700 !mb-0">New Password *</label>
                            <div className="flex items-center gap-2.5 shrink-0">
                              <button
                                type="button"
                                onClick={generateStrongPassword}
                                className="text-[11px] font-bold text-sky-700 hover:text-sky-900 hover:underline cursor-pointer"
                              >
                                Regenerate Strong Password
                              </button>
                              {forgotNewPassword && (
                                <button
                                  type="button"
                                  onClick={copyGeneratedPassword}
                                  className="text-[11px] font-bold text-emerald-700 hover:text-emerald-900 hover:underline cursor-pointer"
                                >
                                  {copiedGeneratedPwd ? 'Copied!' : 'Copy'}
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="relative">
                            <input
                              type={showForgotPassword ? 'text' : 'password'}
                              autoComplete="new-password"
                              className="input bg-white py-2.5 pr-10 text-sm rounded-xl border-slate-200 focus:border-sky-500"
                              placeholder="Min 6 characters"
                              value={forgotNewPassword}
                              onChange={(e) => {
                                setForgotNewPassword(e.target.value);
                                setCopiedGeneratedPwd(false);
                              }}
                              minLength={6}
                              required
                            />
                            <button
                              type="button"
                              onClick={() => setShowForgotPassword((v) => !v)}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-sky-700 cursor-pointer"
                              aria-label={showForgotPassword ? 'Hide password' : 'Show password'}
                            >
                              <EyeIcon open={showForgotPassword} />
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="label text-slate-700">Confirm New Password *</label>
                          <input
                            type={showForgotPassword ? 'text' : 'password'}
                            autoComplete="new-password"
                            className="input bg-white py-2.5 text-sm rounded-xl border-slate-200 focus:border-sky-500"
                            placeholder="Re-enter new password"
                            value={forgotConfirmPassword}
                            onChange={(e) => setForgotConfirmPassword(e.target.value)}
                            minLength={6}
                            required
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full min-h-[48px] rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-60 text-white py-3 text-sm font-bold shadow-sm hover:shadow-md transition-all cursor-pointer"
                      >
                        {busy ? 'Updating Password…' : 'Update Password →'}
                      </button>

                      <div className="flex items-center justify-between text-xs text-slate-500 pt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            resetForgotState();
                            setError('');
                            setSuccessMsg('');
                          }}
                          className="font-semibold text-slate-600 hover:text-sky-800 hover:underline cursor-pointer"
                        >
                          &larr; Change email
                        </button>
                        <button
                          type="button"
                          onClick={closeForgotPassword}
                          className="font-bold text-sky-700 hover:text-sky-900 hover:underline cursor-pointer"
                        >
                          Back to Sign In
                        </button>
                      </div>
                    </form>
                  )
                ) : role === 'PATIENT' && mode === 'register' ? (
                  /* Patient Registration Form */
                  <form className="space-y-4" onSubmit={handleRegister}>
                    <div className="rounded-2xl bg-sky-50/50 border border-sky-100 p-4 sm:p-5 space-y-3.5">
                      <div>
                        <label className="label text-slate-700">Full Name *</label>
                        <input
                          type="text"
                          className="input bg-white py-2.5 text-sm font-medium rounded-xl border-slate-200 focus:border-sky-500"
                          placeholder="Enter your full name"
                          value={regName}
                          onChange={(e) => setRegName(e.target.value)}
                          required
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="label text-slate-700">Mobile Number *</label>
                          <div className="flex rounded-xl bg-white border border-slate-200 overflow-hidden focus-within:ring-2 focus-within:ring-sky-500/20 focus-within:border-sky-500 transition-all">
                            <div className="flex items-center gap-1.5 px-3 bg-sky-50/80 text-xs sm:text-sm font-bold text-sky-900 border-r border-slate-200 select-none shrink-0">
                              <span>+91</span>
                            </div>
                            <input
                              type="tel"
                              maxLength={10}
                              className="min-w-0 w-full flex-1 bg-transparent px-3 py-2.5 text-sm font-semibold text-slate-900 focus:outline-none placeholder:text-slate-400 placeholder:font-normal"
                              placeholder="10-digit mobile"
                              value={regMobile}
                              onChange={(e) => setRegMobile(e.target.value.replace(/[^\d]/g, '').slice(0, 10))}
                              required
                            />
                          </div>
                        </div>

                        <div>
                          <label className="label text-slate-700">Email Address *</label>
                          <input
                            type="email"
                            className="input bg-white py-2.5 text-sm font-medium rounded-xl border-slate-200 focus:border-sky-500"
                            placeholder="name@example.com"
                            value={regEmail}
                            onChange={(e) => setRegEmail(e.target.value)}
                            autoComplete="email"
                            required
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="label text-slate-700">Password *</label>
                          <div className="relative">
                            <input
                              type={showRegPassword ? 'text' : 'password'}
                              className="input bg-white py-2.5 pr-10 text-sm rounded-xl border-slate-200 focus:border-sky-500"
                              placeholder="Min 6 characters"
                              value={regPassword}
                              onChange={(e) => setRegPassword(e.target.value)}
                              minLength={6}
                              required
                            />
                            <button
                              type="button"
                              onClick={() => setShowRegPassword((v) => !v)}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-sky-700 cursor-pointer"
                              aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                            >
                              <EyeIcon open={showRegPassword} />
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="label text-slate-700">Confirm Password *</label>
                          <input
                            type={showRegPassword ? 'text' : 'password'}
                            className="input bg-white py-2.5 text-sm rounded-xl border-slate-200 focus:border-sky-500"
                            placeholder="Re-enter password"
                            value={regConfirm}
                            onChange={(e) => setRegConfirm(e.target.value)}
                            minLength={6}
                            required
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2.5">
                        <div>
                          <label className="label text-slate-700">Gender</label>
                          <select
                            className="input bg-white py-2.5 text-xs sm:text-sm rounded-xl border-slate-200 focus:border-sky-500"
                            value={regGender}
                            onChange={(e) => setRegGender(e.target.value)}
                          >
                            <option value="MALE">Male</option>
                            <option value="FEMALE">Female</option>
                            <option value="OTHER">Other</option>
                          </select>
                        </div>
                        <div>
                          <label className="label text-slate-700">Age</label>
                          <input
                            type="number"
                            min={0}
                            max={120}
                            className="input bg-white py-2.5 text-xs sm:text-sm rounded-xl border-slate-200 focus:border-sky-500"
                            placeholder="e.g. 28"
                            value={regAge}
                            onChange={(e) => setRegAge(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="label text-slate-700">City</label>
                          <input
                            type="text"
                            className="input bg-white py-2.5 text-xs sm:text-sm rounded-xl border-slate-200 focus:border-sky-500"
                            placeholder="Optional"
                            value={regCity}
                            onChange={(e) => setRegCity(e.target.value)}
                          />
                        </div>
                      </div>
                    </div>

                    <label className="flex items-start gap-2.5 text-xs text-slate-600 bg-white/80 border border-slate-200/80 rounded-xl p-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={regConsent}
                        onChange={(e) => setRegConsent(e.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-sky-700"
                      />
                      <span>
                        I agree to the <span className="font-bold text-sky-700">Privacy Policy</span> and{' '}
                        <span className="font-bold text-sky-700">Teleconsultation Terms</span>.
                      </span>
                    </label>

                    <button
                      type="submit"
                      disabled={busy}
                      className="group/btn relative overflow-hidden w-full min-h-[48px] rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-60 text-white py-3 text-sm font-bold shadow-sm hover:shadow-md transition-all active:scale-[0.99] cursor-pointer flex items-center justify-center gap-2"
                    >
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/25 to-transparent group-hover/btn:translate-x-[320%] transition-transform duration-700 ease-out"
                      />
                      <span className="relative z-10">{busy ? 'Creating Account…' : 'Create Patient Account →'}</span>
                    </button>

                    <p className="text-center text-xs text-slate-500">
                      Already registered?{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className="font-bold text-sky-700 hover:text-sky-900 hover:underline cursor-pointer"
                      >
                        Sign in here
                      </button>
                    </p>
                  </form>
                ) : (
                  /* Sign In Form for Patient / Doctor / Admin */
                  <form className="space-y-4" onSubmit={handleLogin}>
                    <div className="rounded-2xl bg-sky-50/50 border border-sky-100 p-4 sm:p-5 space-y-4">
                      {role === 'PATIENT' ? (
                        <div>
                          <label className="label text-slate-700">Mobile Number</label>
                          <div className="flex rounded-xl bg-white border border-slate-200 overflow-hidden focus-within:ring-2 focus-within:ring-sky-500/20 focus-within:border-sky-500 transition-all">
                            <div className="flex items-center gap-2 px-3.5 bg-sky-50/80 text-sm font-bold text-sky-900 border-r border-slate-200 select-none py-3 shrink-0">
                              <span>+91</span>
                            </div>
                            <input
                              type="tel"
                              maxLength={10}
                              className="min-w-0 w-full flex-1 bg-transparent px-3 py-3 text-sm font-semibold text-slate-900 focus:outline-none placeholder:text-slate-400 placeholder:font-normal"
                              placeholder="Enter 10-digit mobile number"
                              value={identifier}
                              onChange={(e) => setIdentifier(e.target.value.replace(/[^\d]/g, '').slice(0, 10))}
                              autoComplete="tel"
                              required
                            />
                          </div>
                        </div>
                      ) : (
                        <div>
                          <label className="label text-slate-700">
                            {role === 'ADMIN' ? 'Admin UID' : 'Doctor ID, Mobile, or Email'}
                          </label>
                          <input
                            type="text"
                            className="input bg-white py-3 text-sm font-semibold rounded-xl border-slate-200 focus:border-sky-500"
                            placeholder={
                              role === 'ADMIN'
                                ? 'Enter Admin UID'
                                : 'e.g. DOC001, mobile number, or email'
                            }
                            value={identifier}
                            onChange={(e) => setIdentifier(e.target.value)}
                            autoComplete="username"
                            required
                          />
                        </div>
                      )}

                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label className="label text-slate-700 !mb-0">Password</label>
                          {role !== 'ADMIN' && (
                            <button
                              type="button"
                              onClick={openForgotPassword}
                              className="text-xs font-bold text-sky-700 hover:text-sky-900 hover:underline cursor-pointer"
                            >
                              Forgot password?
                            </button>
                          )}
                        </div>
                        <div className="relative">
                          <input
                            type={showPassword ? 'text' : 'password'}
                            className="input bg-white py-3 pr-11 text-sm rounded-xl border-slate-200 focus:border-sky-500"
                            placeholder="Enter your password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            autoComplete="current-password"
                            required
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-sky-700 cursor-pointer"
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                          >
                            <EyeIcon open={showPassword} />
                          </button>
                        </div>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="group/btn relative overflow-hidden w-full min-h-[48px] rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-60 text-white py-3 text-sm font-bold shadow-sm hover:shadow-md transition-all active:scale-[0.99] cursor-pointer flex items-center justify-center gap-2"
                    >
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/25 to-transparent group-hover/btn:translate-x-[320%] transition-transform duration-700 ease-out"
                      />
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="relative z-10 w-4 h-4">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                      <span className="relative z-10">
                        {busy
                          ? 'Signing In…'
                          : role === 'DOCTOR'
                          ? 'Sign In to Doctor Portal'
                          : role === 'ADMIN'
                          ? 'Sign In to Admin Console'
                          : 'Sign In to Patient Portal'}
                      </span>
                    </button>

                    {role === 'PATIENT' && (
                      <p className="text-center text-xs text-slate-500 pt-1">
                        New to ArogyaDisha?{' '}
                        <button
                          type="button"
                          onClick={() => switchMode('register')}
                          className="font-bold text-sky-700 hover:text-sky-900 hover:underline cursor-pointer"
                        >
                          Create a Patient Account
                        </button>
                      </p>
                    )}
                  </form>
                )}

                {/* Bottom Role-Aware Frosted Info Callout */}
                <div className="bg-sky-50/75 border border-sky-200/70 rounded-2xl p-3.5 text-xs text-slate-600 text-center leading-relaxed">
                  {role === 'DOCTOR' ? (
                    <>
                      <span className="font-bold text-slate-900">Need Doctor credentials?</span> Doctor accounts are created by the Platform Administrator. Forgot your password? Use <span className="font-semibold text-sky-800">Forgot password?</span> above with your registered email to regenerate it anytime.
                    </>
                  ) : role === 'ADMIN' ? (
                    <>
                      <span className="font-bold text-slate-900">Restricted Access:</span> Authorized administrators only. You can create and manage Doctor Login IDs &amp; passwords inside the Doctors panel.
                    </>
                  ) : (
                    <>
                      <span className="font-bold text-slate-900">Family care ready:</span> One patient login lets you add profiles for parents, spouse, and children under the same account.
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Frosted Glass Footer */}
      <footer className="relative z-10 text-center text-xs text-slate-600 py-4 border-t border-white/85 bg-white/65 backdrop-blur-lg w-full">
        <span className="font-semibold text-slate-800">ArogyaDisha</span> &middot; Secure Healthcare Authentication
      </footer>
    </div>
  );
}
