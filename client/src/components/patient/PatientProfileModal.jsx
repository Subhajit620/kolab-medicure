import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api/client';
import { motion, AnimatePresence } from '../motion';
import { useAuth } from '../../context/AuthContext';

export default function PatientProfileModal({ open, onClose }) {
  const { activePatient, account, patients, switchActivePatient } = useAuth();
  const navigate = useNavigate();
  const [extraData, setExtraData] = useState({});

  useEffect(() => {
    if (!activePatient?.id) {
      setExtraData({});
      return;
    }
    let mounted = true;
    let initial = {};
    try {
      const stored = localStorage.getItem(`arogyadisha_patient_extra_${activePatient.id}`);
      if (stored) initial = JSON.parse(stored) || {};
    } catch {
      initial = {};
    }
    setExtraData(initial);
    api
      .get(`/patient-portal/profile-extra/${activePatient.id}`)
      .then((res) => {
        if (mounted && res.data?.extra) {
          setExtraData({ ...initial, ...res.data.extra });
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [activePatient?.id]);

  if (!open) return null;

  const calculateAge = (dob) => {
    if (!dob) return null;
    const diff = Date.now() - new Date(dob).getTime();
    const ageDate = new Date(diff);
    return Math.abs(ageDate.getUTCFullYear() - 1970);
  };

  const age = calculateAge(activePatient?.dob);
  const patientName = activePatient?.name || 'Valued Patient';

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm"
        />

        {/* Profile Card */}
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 16 }}
          transition={{ type: 'spring', damping: 28, stiffness: 350 }}
          className="relative bg-white rounded-2xl sm:rounded-3xl border border-slate-200 shadow-2xl max-w-lg w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-8 z-10 space-y-5 sm:space-y-6"
        >
          {/* Top Banner Background */}
          <div className="absolute top-0 left-0 right-0 h-24 sm:h-28 bg-gradient-to-r from-emerald-50 via-teal-50/70 to-slate-50 border-b border-slate-200/80 pointer-events-none" />

          {/* Close button */}
          <button
            onClick={onClose}
            className="absolute top-4 right-4 h-8 w-8 rounded-xl bg-white text-slate-500 hover:text-slate-900 border border-slate-200 flex items-center justify-center text-sm font-bold shadow-2xs z-20 transition-all cursor-pointer"
          >
            ✕
          </button>

          {/* Avatar & Main Info */}
          <div className="relative pt-4 sm:pt-6 pr-8 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="flex items-center gap-3.5 sm:gap-4 min-w-0 flex-1">
              <div className="h-14 w-14 sm:h-20 sm:w-20 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-600 text-white flex items-center justify-center font-black text-2xl sm:text-3xl shadow-md border-4 border-white shrink-0">
                {patientName[0]?.toUpperCase() || '👤'}
              </div>
              <div className="space-y-1 min-w-0 flex-1">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold uppercase tracking-wider">
                  Active Patient Profile
                </div>
                <h2 className="text-lg sm:text-2xl font-black text-slate-900 font-display break-words">
                  {patientName}
                </h2>
                <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5 font-medium">
                  <span>{activePatient?.gender || 'Gender not set'}</span>
                  {age !== null && (
                    <>
                      <span>&middot;</span>
                      <span>{age} years old</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Blood Group Badge */}
            <div className="self-start shrink-0">
              <div className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-black text-xs font-mono shadow-sm">
                🩸 {extraData.bloodGroup || 'Not set'}
              </div>
            </div>
          </div>

          {/* Key Details Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 text-xs pt-1">
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1 min-w-0">
              <div className="text-slate-400 font-semibold uppercase text-[10px]">Contact Phone</div>
              <div className="font-bold text-slate-800 font-mono break-words">
                {activePatient?.mobile || account?.mobile || 'Not set'}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1 min-w-0">
              <div className="text-slate-400 font-semibold uppercase text-[10px]">Email Address</div>
              <div className="font-bold text-slate-800 break-all">
                {activePatient?.email || 'Not set'}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1 min-w-0">
              <div className="text-slate-400 font-semibold uppercase text-[10px]">Location</div>
              <div className="font-bold text-slate-800 break-words">
                {[activePatient?.city, activePatient?.state].filter(Boolean).join(', ') || 'Location not set'}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1 min-w-0">
              <div className="text-slate-400 font-semibold uppercase text-[10px]">Emergency Contact</div>
              <div className="font-bold text-slate-800 break-words">
                {extraData.emergencyName ? `${extraData.emergencyName}${extraData.emergencyPhone ? ` (${extraData.emergencyPhone})` : ''}` : 'Not provided'}
              </div>
            </div>
          </div>

          {/* Allergies & Medical History (If any) */}
          {(extraData.allergies || extraData.medicalHistory) && (
            <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200/80 text-xs space-y-1.5">
              {extraData.allergies && (
                <div>
                  <span className="font-bold text-amber-900">Allergies: </span>
                  <span className="text-amber-800">{extraData.allergies}</span>
                </div>
              )}
              {extraData.medicalHistory && (
                <div>
                  <span className="font-bold text-amber-900">Medical History: </span>
                  <span className="text-amber-800">{extraData.medicalHistory}</span>
                </div>
              )}
            </div>
          )}

          {/* Switch Family Profile Section */}
          {patients && patients.length > 1 && (
            <div className="space-y-2 pt-1 border-t border-slate-100">
              <div className="text-xs font-bold text-slate-700">Switch Family Member</div>
              <div className="flex flex-wrap gap-2">
                {patients.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      switchActivePatient(p.id).catch(() => {});
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      p.id === activePatient?.id
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-700 hover:bg-emerald-50 hover:text-emerald-700'
                    }`}
                  >
                    {p.name} {p.id === activePatient?.id && '✓'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3 pt-2">
            <button
              onClick={() => {
                onClose();
                navigate('/patient/personal-info');
              }}
              className="flex-1 btn-primary py-3"
            >
              Edit Full Profile
            </button>
            <button
              onClick={() => {
                onClose();
                navigate('/patient/register-patient');
              }}
              className="btn-secondary py-3 px-4"
            >
              + Add Family
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
