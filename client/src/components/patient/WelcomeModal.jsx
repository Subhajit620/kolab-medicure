import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from '../motion';
import { useAuth } from '../../context/AuthContext';
import { PatientIcon } from '../../pages/patient/PatientIcons';

export default function WelcomeModal({ forceOpen = false, onClose }) {
  const { activePatient, account } = useAuth();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (forceOpen) {
      setOpen(true);
      return;
    }
    const seen = sessionStorage.getItem('arogyadisha_welcome_seen');
    if (!seen) {
      const timer = setTimeout(() => setOpen(true), 600);
      return () => clearTimeout(timer);
    }
  }, [forceOpen]);

  const handleDismiss = () => {
    sessionStorage.setItem('arogyadisha_welcome_seen', 'true');
    setOpen(false);
    if (onClose) onClose();
  };

  const handleGoProfile = () => {
    handleDismiss();
    navigate('/patient/personal-info');
  };

  const patientName = activePatient?.name || (account?.mobile ? `Patient (${account.mobile.slice(-4)})` : 'there');

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleDismiss}
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px]"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: 'spring', damping: 26, stiffness: 320 }}
            className="relative bg-white rounded-2xl border border-slate-200 shadow-elevated max-w-lg w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-7 z-10 space-y-5"
          >
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Close welcome dialog"
              className="absolute top-4 right-4 h-8 w-8 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 flex items-center justify-center transition-colors z-20 cursor-pointer"
            >
              <PatientIcon name="close" className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-3.5 sm:gap-4 pr-8">
              <motion.div
                animate={{ y: [0, -4, 0] }}
                transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
                className="h-14 w-14 sm:h-20 sm:w-20 rounded-2xl overflow-hidden border-2 border-white bg-[#D6EEFF] ring-1 ring-sky-200 shadow-sm shrink-0"
              >
                <img
                  src="/welcome-baby-doctor.jpg"
                  alt="Smiling 2-year-old boy with a stethoscope waving hello"
                  className="h-full w-full object-cover object-top"
                />
              </motion.div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-teal-700">Welcome to ArogyaDisha</p>
                <h2 className="text-lg sm:text-xl font-semibold text-slate-900 mt-0.5 break-words">Hello, {patientName}</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Your family&apos;s consultations, vitals, and report library are ready.
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              {[
                { icon: 'video', title: 'Encrypted Video Consultations', desc: 'Connect face-to-face with verified specialists right from your browser.' },
                { icon: 'pulse', title: 'Vitals & Lab Tracking', desc: 'Log blood pressure, SpO2, pulse, and lab readings with clinical ranges.' },
                { icon: 'records', title: 'Family Report Library', desc: 'Store reports once per family member and share selectively with visits.' },
              ].map((item) => (
                <div key={item.title} className="p-3 rounded-xl bg-slate-50/80 border border-slate-200/75 flex items-center gap-3">
                  <div className="h-9 w-9 rounded-lg bg-teal-50 border border-teal-100 text-teal-700 flex items-center justify-center shrink-0">
                    <PatientIcon name={item.icon} className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-900">{item.title}</div>
                    <div className="text-[11px] text-slate-500">{item.desc}</div>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-1 flex flex-col sm:flex-row items-center gap-2.5">
              <button type="button" onClick={handleGoProfile} className="w-full sm:flex-1 btn-primary py-2.5">
                Complete patient profile
              </button>
              <button type="button" onClick={handleDismiss} className="w-full sm:w-auto btn-secondary py-2.5 px-5">
                Explore portal
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
