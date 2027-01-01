import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { motion, AnimatePresence } from '../motion';
import { PatientIcon } from '../../pages/patient/PatientIcons';

const POPUP_DURATION_MS = 6_000;

const RIG = {
  standBody: '/baby-rig/stand-body.png',
  standHand: '/baby-rig/stand-hand.png',
};

// Measured wrist pivot tucked cleanly behind the white doctor coat cuff in the 520x1020 canvas
const WRIST_PIVOT = '21.0% 28.4%';

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

const ROLE_COPY = {
  PATIENT: {
    badge: 'ArogyaDisha Care Portal',
    subtitle: 'Welcome back to your family health portal. Your appointments, vitals, and report library are ready.',
    fallbackName: 'there',
  },
  DOCTOR: {
    badge: 'ArogyaDisha Clinician Desk',
    subtitle: 'Welcome back to your clinician workspace. Your schedule, patient charts, and digital Rx desk are ready.',
    fallbackName: 'Doctor',
  },
  ADMIN: {
    badge: 'ArogyaDisha Admin Console',
    subtitle: 'Welcome back to the operations console. Patients, doctors, slots, appointments, and partner requests are ready.',
    fallbackName: 'Admin',
  },
};

function formatDisplayName(rawName, role) {
  const cleaned = String(rawName || '').trim();
  if (role === 'DOCTOR') {
    const withoutPrefix = cleaned.replace(/^Dr\.?\s*/i, '').trim();
    const first = withoutPrefix.split(/\s+/)[0];
    return first ? `Dr. ${first}` : ROLE_COPY.DOCTOR.fallbackName;
  }
  const first = cleaned.split(/\s+/)[0];
  return first || (ROLE_COPY[role]?.fallbackName ?? 'there');
}

export default function PatientWelcomePopup({ patientName, name, role = 'PATIENT' }) {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(6);
  const [runId, setRunId] = useState(0);
  const hasPlayedOnMountRef = useRef(false);

  const normalizedRole = ROLE_COPY[role] ? role : 'PATIENT';
  const copy = ROLE_COPY[normalizedRole];
  const displayName = formatDisplayName(name || patientName, normalizedRole);

  // Preload standing body + articulated waving hand PNGs
  useEffect(() => {
    Object.values(RIG).forEach((src) => {
      const img = new Image();
      img.src = src;
    });
  }, []);

  // Trigger once per portal mount (waits cleanly if the capsule splash screen is still playing)
  useEffect(() => {
    if (hasPlayedOnMountRef.current) return undefined;
    let startTimer;

    const scheduleOpen = () => {
      if (hasPlayedOnMountRef.current) return;
      startTimer = window.setTimeout(() => {
        hasPlayedOnMountRef.current = true;
        setRunId((n) => n + 1);
        setOpen(true);
      }, 240);
    };

    if (window.__AROGYADISHA_SPLASH_ACTIVE__) {
      const onSplashDone = () => scheduleOpen();
      window.addEventListener('arogyadisha:splash-done', onSplashDone, { once: true });
      return () => {
        window.removeEventListener('arogyadisha:splash-done', onSplashDone);
        window.clearTimeout(startTimer);
      };
    }

    scheduleOpen();
    return () => window.clearTimeout(startTimer);
  }, []);

  // Manual replay from Dashboard header button
  useEffect(() => {
    const handleReplay = () => {
      setRunId((n) => n + 1);
      setOpen(true);
    };
    window.addEventListener('arogyadisha:replay-welcome', handleReplay);
    return () => window.removeEventListener('arogyadisha:replay-welcome', handleReplay);
  }, []);

  // 6-second auto-dismiss timer + countdown
  useEffect(() => {
    if (!open) return undefined;

    setSecondsLeft(6);
    const startedAt = Date.now();

    const closeTimer = window.setTimeout(() => setOpen(false), POPUP_DURATION_MS);
    const countdown = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((POPUP_DURATION_MS - (Date.now() - startedAt)) / 1000));
      setSecondsLeft(remaining);
    }, 200);

    return () => {
      window.clearTimeout(closeTimer);
      window.clearInterval(countdown);
    };
  }, [open, runId]);

  const dismiss = () => setOpen(false);

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="false"
          aria-label="Welcome greeting"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 pointer-events-auto"
        >
          {/* Smooth Fade-In / Fade-Out Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45, ease: 'easeInOut' }}
            onClick={dismiss}
            className="fixed inset-0 bg-sky-950/20 backdrop-blur-[3px]"
          />

          {/* Smooth Fade-In / Fade-Out Popup Card */}
          <motion.div
            key={runId}
            initial={{ opacity: 0, scale: reduced ? 1 : 0.96, y: reduced ? 0 : 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: reduced ? 1 : 0.96, y: reduced ? 0 : 8 }}
            transition={{ duration: 0.45, ease: 'easeInOut' }}
            className="relative z-10 w-full max-w-[min(28rem,calc(100vw-1.5rem))] max-h-[92dvh] overflow-y-auto overflow-x-hidden rounded-2xl sm:rounded-3xl border border-white/95 bg-gradient-to-b from-[#F4FAFF] via-white to-[#E2F3FF] shadow-[0_24px_60px_-15px_rgba(14,116,144,0.3)] ring-1 ring-sky-200/80"
          >
            {/* Top Controls */}
            <div className="flex items-center justify-between gap-2 px-4 sm:px-5 pt-3.5 sm:pt-4">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200/80 bg-white/90 px-2.5 sm:px-3 py-1 text-[11px] font-medium text-sky-900 truncate">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-teal-600" />
                <span className="truncate">{copy.badge}</span>
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                  {secondsLeft}s
                </span>
                <button
                  type="button"
                  onClick={dismiss}
                  aria-label="Close welcome popup"
                  className="flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-full bg-white/80 text-slate-400 hover:bg-white hover:text-slate-800 border border-slate-200/80 transition-colors cursor-pointer"
                >
                  <PatientIcon name="close" className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Studio Stage — Standing Baby Boy Waving "Hii!" */}
            <div className="relative mx-3 sm:mx-4 mt-2.5 sm:mt-3 flex h-52 sm:h-64 flex-col items-center justify-end overflow-hidden rounded-2xl border border-sky-200/70 bg-gradient-to-b from-[#C6E0EB] via-[#D2E8F2] to-[#DCEFF7] pb-2 sm:pb-2.5">
              {/* Subtle Heartbeat / Stethoscope Line */}
              <svg
                aria-hidden="true"
                viewBox="0 0 420 90"
                fill="none"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-x-0 top-4 sm:top-5 h-14 sm:h-16 w-full opacity-50"
              >
                <motion.path
                  d="M0 50 L110 50 L125 34 L138 68 L152 18 L166 72 L180 44 L194 50 L300 50 L314 38 L328 64 L340 28 L354 66 L366 50 L420 50"
                  stroke="#0F766E"
                  strokeOpacity="0.26"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={reduced ? { pathLength: 1 } : { pathLength: 0 }}
                  animate={{ pathLength: [0, 1] }}
                  transition={{ duration: 2.6, repeat: Infinity, repeatDelay: 0.8, ease: 'easeInOut' }}
                />
              </svg>

              {/* Soft Concentric Pulse Rings */}
              {!reduced && (
                <>
                  <motion.span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-10 sm:bottom-12 h-28 w-28 sm:h-36 sm:w-36 rounded-full border border-teal-500/35"
                    initial={{ scale: 0.8, opacity: 0.45 }}
                    animate={{ scale: 1.48, opacity: 0 }}
                    transition={{ duration: 2.4, repeat: Infinity, ease: 'easeOut' }}
                  />
                  <motion.span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-10 sm:bottom-12 h-28 w-28 sm:h-36 sm:w-36 rounded-full border border-white/70"
                    initial={{ scale: 0.8, opacity: 0.55 }}
                    animate={{ scale: 1.52, opacity: 0 }}
                    transition={{ duration: 2.4, delay: 1.2, repeat: Infinity, ease: 'easeOut' }}
                  />
                </>
              )}

              {/* Speech Bubble — "Hii!" */}
              <motion.div
                initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.7, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ delay: 0.25, type: 'spring', stiffness: 360, damping: 24 }}
                className="absolute top-2.5 sm:top-3.5 left-3 sm:left-5 z-30 max-w-[46%] rounded-2xl rounded-bl-sm border border-white bg-white/95 px-3 sm:px-4 py-1.5 sm:py-2 shadow-md"
              >
                <p className="truncate text-xs sm:text-sm font-semibold text-teal-800">
                  Hii, {displayName}!
                </p>
              </motion.div>

              {/* Soft Ground Floor Line */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute bottom-2.5 sm:bottom-3 inset-x-6 sm:inset-x-8 h-px bg-gradient-to-r from-transparent via-sky-700/15 to-transparent"
              />

              {/* Realistic Standing Baby Doctor Boy Waving Smoothly */}
              <motion.div
                animate={reduced ? undefined : { y: [0, -2, 0] }}
                transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                className="relative z-10 h-48 sm:h-60 aspect-[520/1020] select-none"
              >
                {/* Soft Contact Shadows beneath Left & Right Sneakers */}
                <div
                  aria-hidden="true"
                  style={{ left: '25%', bottom: '3.2%', width: '28%' }}
                  className="pointer-events-none absolute h-2.5 rounded-full bg-sky-950/25 blur-[3.5px]"
                />
                <div
                  aria-hidden="true"
                  style={{ left: '49%', bottom: '3.2%', width: '28%' }}
                  className="pointer-events-none absolute h-2.5 rounded-full bg-sky-950/25 blur-[3.5px]"
                />

                {/* Smoothly Articulated Real Waving Hand (pivots naturally at the wrist inside the coat cuff) */}
                <motion.div
                  animate={reduced ? undefined : { rotate: [0, -11, 12, -10, 11, -8, 0] }}
                  transition={{ duration: 2.2, repeat: Infinity, repeatDelay: 0.35, ease: 'easeInOut' }}
                  style={{ transformOrigin: WRIST_PIVOT }}
                  className="pointer-events-none absolute inset-0 z-10"
                >
                  <img
                    src={RIG.standHand}
                    alt=""
                    aria-hidden="true"
                    draggable={false}
                    className="absolute inset-0 h-full w-full object-contain"
                  />
                </motion.div>

                {/* Crisp Photorealistic Standing Baby Doctor Body */}
                <img
                  src={RIG.standBody}
                  alt="Smiling 2-year-old boy wearing a white doctor coat and teal stethoscope waving hi"
                  draggable={false}
                  className="pointer-events-none absolute inset-0 z-20 h-full w-full object-contain"
                />
              </motion.div>
            </div>

            {/* Welcome Copy */}
            <div className="px-4 sm:px-6 pt-3.5 sm:pt-4 pb-4 sm:pb-5 text-center space-y-1.5">
              <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900">
                {getGreeting()}, <span className="text-teal-800">{displayName}</span>
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {copy.subtitle}
              </p>
            </div>

            {/* Smooth 6-Second Auto-Dismiss Progress Bar */}
            <div className="h-1.5 w-full bg-sky-100/90 overflow-hidden">
              <motion.div
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: POPUP_DURATION_MS / 1000, ease: 'linear' }}
                style={{ transformOrigin: 'left center' }}
                className="h-full w-full bg-gradient-to-r from-sky-400 via-teal-500 to-teal-700"
              />
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
