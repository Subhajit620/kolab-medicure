import { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { AnimatePresence, motion } from './motion';
import ArogyaDishaWordmark from './ArogyaDishaWordmark';

const SPLASH_DURATION_MS = 2_450;
const BREAK_DELAY_S = 0.68;

const CAPSULE_ASSETS = {
  closed: '/capsule-rig/capsule-closed.png',
  left: '/capsule-rig/capsule-left.png',
  right: '/capsule-rig/capsule-right.png',
};

// Realistic sustained-release pharmaceutical micro-pellets & pearl granules spilling out of the broken gelatin capsule
const PELLETS = [
  { id: 1, x: -92, y: -56, size: 11, tone: 'white', delay: 0.0, blur: 0 },
  { id: 2, x: -54, y: -88, size: 8, tone: 'teal', delay: 0.02, blur: 0 },
  { id: 3, x: -10, y: -96, size: 10, tone: 'white', delay: 0.01, blur: 0 },
  { id: 4, x: 42, y: -84, size: 9, tone: 'pearl', delay: 0.03, blur: 0 },
  { id: 5, x: 88, y: -52, size: 11, tone: 'teal', delay: 0.01, blur: 0 },
  { id: 6, x: 114, y: -12, size: 8, tone: 'white', delay: 0.04, blur: 0.4 },
  { id: 7, x: 98, y: 40, size: 10, tone: 'pearl', delay: 0.02, blur: 0 },
  { id: 8, x: 58, y: 76, size: 8, tone: 'teal', delay: 0.05, blur: 0 },
  { id: 9, x: 12, y: 88, size: 11, tone: 'white', delay: 0.02, blur: 0 },
  { id: 10, x: -38, y: 82, size: 9, tone: 'teal', delay: 0.04, blur: 0 },
  { id: 11, x: -84, y: 52, size: 10, tone: 'pearl', delay: 0.02, blur: 0 },
  { id: 12, x: -112, y: 10, size: 8, tone: 'white', delay: 0.03, blur: 0.4 },
  { id: 13, x: -28, y: -46, size: 7, tone: 'white', delay: 0.05, blur: 0 },
  { id: 14, x: 28, y: -44, size: 7, tone: 'teal', delay: 0.05, blur: 0 },
  { id: 15, x: 52, y: 16, size: 7, tone: 'white', delay: 0.06, blur: 0 },
  { id: 16, x: -48, y: 20, size: 7, tone: 'pearl', delay: 0.06, blur: 0 },
  { id: 17, x: 4, y: -58, size: 6, tone: 'teal', delay: 0.07, blur: 0 },
  { id: 18, x: -6, y: 52, size: 6, tone: 'white', delay: 0.07, blur: 0 },
  { id: 19, x: 74, y: -18, size: 6, tone: 'pearl', delay: 0.08, blur: 0.5 },
  { id: 20, x: -72, y: -16, size: 6, tone: 'teal', delay: 0.08, blur: 0.5 },
];

function pelletBackground(tone) {
  if (tone === 'teal') {
    return 'radial-gradient(circle at 32% 28%, #99F6E4 0%, #14B8A6 38%, #0F766E 76%, #042F2E 100%)';
  }
  if (tone === 'pearl') {
    return 'radial-gradient(circle at 32% 28%, #FFFFFF 0%, #E0F2FE 50%, #93C5FD 88%, #60A5FA 100%)';
  }
  return 'radial-gradient(circle at 32% 28%, #FFFFFF 0%, #F8FAFC 52%, #CBD5E1 88%, #94A3B8 100%)';
}

export default function CapsuleSplash() {
  const reduced = useReducedMotion();
  const [visible, setVisible] = useState(true);
  const [broken, setBroken] = useState(false);

  // Preload all 3 photorealistic capsule PNG layers immediately
  useEffect(() => {
    Object.values(CAPSULE_ASSETS).forEach((src) => {
      const img = new Image();
      img.src = src;
    });
  }, []);

  useEffect(() => {
    if (!visible) {
      window.__AROGYADISHA_SPLASH_ACTIVE__ = false;
      window.dispatchEvent(new Event('arogyadisha:splash-done'));
      return undefined;
    }

    window.__AROGYADISHA_SPLASH_ACTIVE__ = true;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const breakTimer = window.setTimeout(
      () => setBroken(true),
      reduced ? 120 : Math.round(BREAK_DELAY_S * 1000)
    );
    const hideTimer = window.setTimeout(
      () => setVisible(false),
      reduced ? 850 : SPLASH_DURATION_MS
    );

    return () => {
      window.clearTimeout(breakTimer);
      window.clearTimeout(hideTimer);
      document.body.style.overflow = prevOverflow;
    };
  }, [visible, reduced]);

  // Allow manual replay via custom event if desired
  useEffect(() => {
    const handleReplay = () => {
      setBroken(false);
      setVisible(true);
    };
    window.addEventListener('arogyadisha:replay-splash', handleReplay);
    return () => window.removeEventListener('arogyadisha:replay-splash', handleReplay);
  }, []);

  const skip = () => {
    setVisible(false);
  };

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="status"
          aria-live="polite"
          aria-label="Loading ArogyaDisha"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: reduced ? 1 : 1.03 }}
          transition={{ duration: 0.42, ease: 'easeInOut' }}
          className="fixed inset-0 z-[120] flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#DEF2FF] via-[#F4FAFF] to-[#D4ECFF] p-4 select-none"
        >
          {/* Ambient Soft Studio Glows */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-teal-300/30 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-sky-300/35 blur-3xl"
          />

          {/* Subtle Skip Button */}
          <button
            type="button"
            onClick={skip}
            className="absolute top-4 right-4 sm:top-6 sm:right-6 z-20 rounded-full border border-white/90 bg-white/75 px-3.5 py-1.5 text-xs font-medium text-slate-500 backdrop-blur-md hover:bg-white hover:text-slate-900 transition-colors cursor-pointer"
          >
            Skip
          </button>

          {/* Centerpiece Stage */}
          <div className="relative z-10 flex w-full max-w-md flex-col items-center text-center">
            {/* Photorealistic Medicine Capsule Break Stage */}
            <div className="relative flex h-44 w-64 sm:h-56 sm:w-80 items-center justify-center">
              {/* Soft Studio Shadow Underneath the Floating Capsule */}
              <motion.div
                aria-hidden="true"
                animate={
                  broken && !reduced
                    ? { scaleX: 1.35, opacity: 0.14 }
                    : { scaleX: [0.85, 1, 0.96], opacity: [0.16, 0.24, 0.22] }
                }
                transition={{ duration: 0.6, ease: 'easeOut' }}
                className="pointer-events-none absolute bottom-5 h-4 w-44 sm:w-56 rounded-full bg-sky-950/30 blur-md"
              />

              {/* Radiant Optical Flash Flare & Shockwave Rings on Snap */}
              {!reduced && broken && (
                <>
                  <motion.div
                    aria-hidden="true"
                    initial={{ scale: 0.18, opacity: 0.95 }}
                    animate={{ scale: 2.5, opacity: 0 }}
                    transition={{ duration: 0.68, ease: [0.16, 1, 0.3, 1] }}
                    className="pointer-events-none absolute h-24 w-24 rounded-full bg-gradient-to-r from-teal-200 via-white to-sky-200 blur-xl"
                  />
                  <motion.div
                    aria-hidden="true"
                    initial={{ scale: 0.28, opacity: 0.8 }}
                    animate={{ scale: 2.55, opacity: 0 }}
                    transition={{ duration: 0.78, ease: [0.16, 1, 0.3, 1] }}
                    className="pointer-events-none absolute h-20 w-20 rounded-full border-2 border-teal-500/55"
                  />
                  <motion.div
                    aria-hidden="true"
                    initial={{ scale: 0.22, opacity: 0.7 }}
                    animate={{ scale: 3.05, opacity: 0 }}
                    transition={{ duration: 0.92, delay: 0.05, ease: 'easeOut' }}
                    className="pointer-events-none absolute h-20 w-20 rounded-full border border-sky-400/50"
                  />
                </>
              )}

              {/* Realistic 3D Glossy Medicine Micro-Pellets Spilling Out of the Broken Capsule */}
              {!reduced &&
                broken &&
                PELLETS.map((p) => (
                  <motion.span
                    key={p.id}
                    aria-hidden="true"
                    initial={{ x: 0, y: 0, scale: 0.25, opacity: 1 }}
                    animate={{
                      x: p.x,
                      y: [0, p.y, p.y + 24],
                      scale: [0.35, 1.08, 0.65],
                      opacity: [1, 1, 0],
                    }}
                    transition={{
                      duration: 1.0,
                      delay: p.delay,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    style={{
                      width: p.size,
                      height: p.size,
                      background: pelletBackground(p.tone),
                      boxShadow: '0 3px 8px rgba(15, 23, 42, 0.16), inset -1px -2px 3px rgba(15, 23, 42, 0.14)',
                      filter: p.blur ? `blur(${p.blur}px)` : undefined,
                    }}
                    className="pointer-events-none absolute z-10 rounded-full"
                  />
                ))}

              {/* Photorealistic Macro Gelatin Capsule Container */}
              <motion.div
                initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.76, rotate: -22 }}
                animate={
                  reduced
                    ? { opacity: 1 }
                    : broken
                    ? { opacity: 1, scale: 1, rotate: -12 }
                    : {
                        opacity: 1,
                        scale: [0.76, 1.05, 1, 1.035],
                        rotate: [-22, -13, -16, -11, -17, -14],
                      }
                }
                transition={{
                  duration: broken ? 0.45 : BREAK_DELAY_S,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="relative z-20 w-56 sm:w-72 aspect-[640/283] drop-shadow-[0_18px_26px_rgba(15,118,110,0.22)]"
              >
                {/* Closed Seamless Macro Capsule (visible until the exact break instant) */}
                <img
                  src={CAPSULE_ASSETS.closed}
                  alt="Photorealistic teal and white medicine capsule"
                  draggable={false}
                  style={{ visibility: broken && !reduced ? 'hidden' : 'visible' }}
                  className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                />

                {/* Center Tension Glint Right Before Breaking */}
                {!broken && !reduced && (
                  <motion.span
                    aria-hidden="true"
                    initial={{ opacity: 0, scaleY: 0.6 }}
                    animate={{ opacity: [0, 0.4, 1], scaleY: [0.6, 1, 1.08] }}
                    transition={{ duration: BREAK_DELAY_S, ease: 'easeIn' }}
                    style={{ left: '50.2%' }}
                    className="pointer-events-none absolute top-[14%] bottom-[14%] w-[3px] -translate-x-1/2 rounded-full bg-white shadow-[0_0_12px_3px_rgba(255,255,255,0.95)]"
                  />
                )}

                {/* Broken LEFT Half (Glossy Deep Teal Gelatin Cap) */}
                <motion.img
                  src={CAPSULE_ASSETS.left}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  style={{
                    transformOrigin: '50.3% 50%',
                    visibility: broken && !reduced ? 'visible' : 'hidden',
                  }}
                  initial={{ x: 0, y: 0, rotate: 0 }}
                  animate={
                    broken && !reduced
                      ? { x: -38, y: -12, rotate: -20 }
                      : { x: 0, y: 0, rotate: 0 }
                  }
                  transition={{ type: 'spring', stiffness: 250, damping: 18 }}
                  className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                />

                {/* Broken RIGHT Half (Glossy Pearlescent White Gelatin Body) */}
                <motion.img
                  src={CAPSULE_ASSETS.right}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  style={{
                    transformOrigin: '50.3% 50%',
                    visibility: broken && !reduced ? 'visible' : 'hidden',
                  }}
                  initial={{ x: 0, y: 0, rotate: 0 }}
                  animate={
                    broken && !reduced
                      ? { x: 38, y: 12, rotate: 20 }
                      : { x: 0, y: 0, rotate: 0 }
                  }
                  transition={{ type: 'spring', stiffness: 250, damping: 18 }}
                  className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                />
              </motion.div>
            </div>

            {/* Brand Reveal */}
            <motion.div
              initial={reduced ? { opacity: 1 } : { opacity: 0, y: 12 }}
              animate={broken || reduced ? { opacity: 1, y: 0 } : { opacity: 0.4, y: 6 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              className="mt-1 flex flex-col items-center gap-2"
            >
              <ArogyaDishaWordmark
                className="h-9 sm:h-11 w-auto"
                primaryColor="#0F172A"
                accentColor="#0F766E"
              />
              <p className="text-xs sm:text-sm font-medium tracking-wide text-teal-800/80">
                Care, Unlocked &middot; Teleconsultation &amp; Family Health
              </p>
            </motion.div>

            {/* Clinical Flash Progress Bar with Travelling Light Gleam */}
            <div className="mt-6 w-56 sm:w-72 space-y-2">
              <div className="relative h-2 w-full overflow-hidden rounded-full bg-white/85 ring-1 ring-sky-200/90 shadow-inner">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{
                    duration: (reduced ? 0.7 : SPLASH_DURATION_MS / 1000) - 0.15,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  style={{ transformOrigin: 'left center' }}
                  className="relative h-full w-full rounded-full bg-gradient-to-r from-sky-400 via-teal-500 to-teal-700 overflow-hidden"
                >
                  {!reduced && (
                    <motion.span
                      aria-hidden="true"
                      initial={{ x: '-100%' }}
                      animate={{ x: '220%' }}
                      transition={{ duration: 1.05, repeat: Infinity, ease: 'easeInOut' }}
                      className="absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/75 to-transparent"
                    />
                  )}
                </motion.div>
              </div>
              <div className="flex items-center justify-between px-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                <span>{broken ? 'Ready' : 'Preparing care portal'}</span>
                <span className="text-teal-700">ArogyaDisha</span>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
