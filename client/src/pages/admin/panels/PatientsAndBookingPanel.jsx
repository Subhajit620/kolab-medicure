import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api, { apiErrorMessage } from '../../../api/client';
import { AnimatePresence, motion } from '../../../components/motion';
import { useToast } from '../../../components/Toast';
import { useConfirm } from '../../../components/ConfirmDialog';

function getNextDays(count = 14) {
  const days = [];
  const now = new Date();
  for (let i = 0; i < count; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const shortDay =
      i === 0
        ? 'Today'
        : i === 1
        ? 'Tomorrow'
        : d.toLocaleDateString('en-IN', { weekday: 'short' });
    const dayNum = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    days.push({ dateStr, shortDay, dayNum, label: `${shortDay} (${dayNum})` });
  }
  return days;
}

function getInitials(name = '') {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() || '')
      .join('') || 'PT'
  );
}

const emptyPatientForm = {
  name: '',
  mobile: '',
  age: '',
  gender: 'MALE',
  city: '',
  state: '',
  email: '',
};

const QUICK_SYMPTOMS = [
  'Fever & Cold',
  'Follow-up Review',
  'General Checkup',
  'Skin / Allergy',
  'BP / Diabetes Check',
];

const ICONS = {
  book: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2Z',
  users: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 7a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm14 14v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  link: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
  video: 'M15 10l4.553-2.276A1 1 0 0 1 21 8.618v6.764a1 1 0 0 1-1.447.894L15 14M5 18h8a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2Z',
  clinic: 'M19 21V5a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5m-4 0h4',
  bolt: 'M13 2 3 14h9l-1 8 10-12h-9l1-8Z',
  search: 'M21 21l-4.35-4.35M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z',
  plus: 'M12 5v14M5 12h14',
  edit: 'M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5Z',
  trash: 'M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2',
  copy: 'M8 16H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2m-6 12h8a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2Z',
  close: 'M6 6l12 12M18 6l-12 12',
  check: 'M20 6 9 17l-5-5',
};

function Icon({ path, className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

export default function PatientsAndBookingPanel({ onMetricsSync }) {
  const toast = useToast();
  const confirm = useConfirm();
  const nextDays = useMemo(() => getNextDays(14), []);
  const metricsSyncRef = useRef(onMetricsSync);
  metricsSyncRef.current = onMetricsSync;

  // Sub-workspace view: 'book' | 'directory' | 'links'
  const [activeView, setActiveView] = useState('book');

  // Core data
  const [patients, setPatients] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [specialities, setSpecialities] = useState([]);
  const [slots, setSlots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingSlots, setLoadingSlots] = useState(false);

  // Booking wizard state
  const [patientMode, setPatientMode] = useState('existing'); // 'existing' | 'new'
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [bookingPatientQuery, setBookingPatientQuery] = useState('');
  const [patientForm, setPatientForm] = useState(emptyPatientForm);

  const [specialityId, setSpecialityId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [mode, setMode] = useState('VIDEO');
  const [timingMode, setTimingMode] = useState('instant'); // 'instant' | 'slot'
  const [date, setDate] = useState(nextDays[0]?.dateStr || '');
  const [slotId, setSlotId] = useState('');
  const [symptoms, setSymptoms] = useState('');

  // Directory filters
  const [directorySearch, setDirectorySearch] = useState('');
  const [genderFilter, setGenderFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('newest'); // 'newest' | 'name' | 'consults'

  // Video links filter
  const [linkSearch, setLinkSearch] = useState('');

  // Register / Edit Patient Modal state
  const [patientModal, setPatientModal] = useState(null); // null | { mode: 'create' } | { mode: 'edit', patient }
  const [modalForm, setModalForm] = useState(emptyPatientForm);
  const [savingModal, setSavingModal] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  // Action feedback
  const [busy, setBusy] = useState(false);
  const [savingInlinePatient, setSavingInlinePatient] = useState(false);
  const [error, setError] = useState('');
  const [bookedResult, setBookedResult] = useState(null);

  const loadData = useCallback(async () => {
    try {
      const [pRes, aRes, dRes, sRes] = await Promise.allSettled([
        api.get('/admin/patients'),
        api.get('/admin/appointments'),
        api.get('/admin/doctors'),
        api.get('/admin/specialities'),
      ]);

      const nextPatients = pRes.status === 'fulfilled' ? pRes.value.data.patients || [] : [];
      const nextAppts = aRes.status === 'fulfilled' ? aRes.value.data.appointments || [] : [];
      const activeDocs =
        dRes.status === 'fulfilled'
          ? (dRes.value.data.doctors || []).filter((d) => d.active !== false)
          : [];
      const nextSpecs = sRes.status === 'fulfilled' ? sRes.value.data.specialities || [] : [];

      setPatients(nextPatients);
      setAppointments(nextAppts);
      setDoctors(activeDocs);
      setSpecialities(nextSpecs);

      if (nextPatients.length === 0) {
        setPatientMode('new');
      }
      if (activeDocs.length > 0) {
        setDoctorId((prev) => prev || activeDocs[0].id);
      }

      metricsSyncRef.current?.({
        patients: nextPatients.length,
        appointments: nextAppts.length,
        doctors: dRes.status === 'fulfilled' ? (dRes.value.data.doctors || []).length : undefined,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Close modal on Escape
  useEffect(() => {
    if (!patientModal) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setPatientModal(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [patientModal]);

  const filteredDoctors = useMemo(() => {
    if (!specialityId) return doctors;
    return doctors.filter((d) => d.specialityId === specialityId);
  }, [doctors, specialityId]);

  useEffect(() => {
    if (filteredDoctors.length === 0) {
      if (doctorId) setDoctorId('');
    } else if (!filteredDoctors.some((d) => d.id === doctorId)) {
      setDoctorId(filteredDoctors[0].id);
    }
  }, [filteredDoctors, doctorId]);

  useEffect(() => {
    if (timingMode !== 'slot' || !doctorId || !date || !mode) {
      setSlots([]);
      setSlotId('');
      return undefined;
    }
    const controller = new AbortController();
    let cancelled = false;
    setLoadingSlots(true);
    setSlotId('');
    api
      .get(`/doctors/${doctorId}/slots`, { params: { date, mode }, signal: controller.signal })
      .then((res) => {
        if (cancelled) return;
        const list = res.data.slots || [];
        setSlots(list);
        if (list.length > 0) setSlotId(list[0].id);
      })
      .catch(() => {
        if (!cancelled) setSlots([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [timingMode, doctorId, date, mode]);

  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) || null,
    [patients, selectedPatientId]
  );

  const selectedDoctor = useMemo(
    () => doctors.find((d) => d.id === doctorId) || null,
    [doctors, doctorId]
  );

  const selectedSlotObj = useMemo(
    () => slots.find((s) => s.id === slotId) || null,
    [slots, slotId]
  );

  const activeVideoAppointments = useMemo(() => {
    const now = Date.now();
    return appointments
      .filter((a) => {
        if (a.mode !== 'VIDEO' || a.status !== 'CONFIRMED') return false;
        const startMs = new Date(a.slot?.start || a.createdAt).getTime();
        return Number.isFinite(startMs) && now <= startMs + 120 * 60 * 1000;
      })
      .sort((a, b) => new Date(a.slot?.start || a.createdAt || 0) - new Date(b.slot?.start || b.createdAt || 0));
  }, [appointments]);

  const filteredVideoLinks = useMemo(() => {
    const q = linkSearch.trim().toLowerCase();
    if (!q) return activeVideoAppointments;
    return activeVideoAppointments.filter(
      (a) =>
        (a.patient?.name || '').toLowerCase().includes(q) ||
        (a.patient?.mobile || '').toLowerCase().includes(q) ||
        (a.doctor?.name || '').toLowerCase().includes(q)
    );
  }, [activeVideoAppointments, linkSearch]);

  const bookingQuickPatients = useMemo(() => {
    const q = bookingPatientQuery.trim().toLowerCase();
    const list = q
      ? patients.filter(
          (p) =>
            (p.name || '').toLowerCase().includes(q) ||
            (p.mobile || '').includes(q) ||
            (p.city || '').toLowerCase().includes(q)
        )
      : patients;
    return list.slice(0, 6);
  }, [patients, bookingPatientQuery]);

  const directoryPatients = useMemo(() => {
    const q = directorySearch.trim().toLowerCase();
    const list = patients.filter((p) => {
      if (genderFilter !== 'ALL' && p.gender !== genderFilter) return false;
      if (!q) return true;
      return (
        (p.name || '').toLowerCase().includes(q) ||
        (p.mobile || '').includes(q) ||
        (p.city || '').toLowerCase().includes(q) ||
        (p.state || '').toLowerCase().includes(q)
      );
    });
    if (sortBy === 'name') {
      return [...list].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    }
    if (sortBy === 'consults') {
      return [...list].sort((a, b) => (b.appointmentsCount || 0) - (a.appointmentsCount || 0));
    }
    return list;
  }, [patients, directorySearch, genderFilter, sortBy]);

  // Modal helpers (Create or Edit Patient)
  const openCreateModal = () => {
    setModalForm(emptyPatientForm);
    setPatientModal({ mode: 'create' });
  };

  const openEditModal = (p) => {
    setModalForm({
      name: p.name || '',
      mobile: (p.mobile || '').replace(/^\+91/, ''),
      age: p.age !== undefined && p.age !== null ? String(p.age) : '',
      gender: p.gender || 'MALE',
      city: p.city || '',
      state: p.state || '',
      email: p.email || '',
    });
    setPatientModal({ mode: 'edit', patient: p });
  };

  const handleSaveModal = async (e) => {
    e.preventDefault();
    if (!modalForm.name.trim() || !modalForm.mobile.trim()) {
      toast.error('Patient Name and 10-digit Phone Number are required.');
      return;
    }
    if (!modalForm.age || Number.isNaN(Number(modalForm.age))) {
      toast.error('Please enter a valid Age.');
      return;
    }
    if (!modalForm.city.trim()) {
      toast.error('Please enter the patient’s City / Town.');
      return;
    }
    setSavingModal(true);
    try {
      if (patientModal.mode === 'create') {
        const res = await api.post('/admin/patients', modalForm);
        const created = res.data.patient;
        toast.success(`Patient account created for ${created.name} (${created.mobile}).`);
        setPatientModal(null);
        await loadData();
        setSelectedPatientId(created.id);
        setPatientMode('existing');
      } else {
        const res = await api.put(`/admin/patients/${patientModal.patient.id}`, modalForm);
        toast.success(`Updated patient ${res.data.patient.name} successfully.`);
        setPatientModal(null);
        await loadData();
      }
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setSavingModal(false);
    }
  };

  // Inline create-only from New Walk-in booking form
  const handleSaveInlinePatientOnly = async () => {
    setError('');
    if (!patientForm.name.trim() || !patientForm.mobile.trim()) {
      setError('Patient Name and 10-digit Phone Number are required.');
      return;
    }
    if (!patientForm.age || Number.isNaN(Number(patientForm.age))) {
      setError('Please enter the patient’s Age.');
      return;
    }
    if (!patientForm.city.trim()) {
      setError('Please enter the patient’s City / Town.');
      return;
    }
    setSavingInlinePatient(true);
    try {
      const res = await api.post('/admin/patients', patientForm);
      const created = res.data.patient;
      toast.success(`Account created for ${created.name}. You can now book a doctor.`);
      setPatientForm(emptyPatientForm);
      await loadData();
      setPatientMode('existing');
      setSelectedPatientId(created.id);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSavingInlinePatient(false);
    }
  };

  const handleDeletePatient = async (p) => {
    const ok = await confirm({
      title: `Delete patient ${p.name}?`,
      message: `This will permanently delete ${p.name} (${p.mobile || 'No phone'}) along with their appointment history and account if no other profiles exist.\n\nThis action cannot be undone.`,
      confirmLabel: 'Delete Patient',
      danger: true,
    });
    if (!ok) return;

    setDeletingId(p.id);
    try {
      await api.delete(`/admin/patients/${p.id}`);
      toast.success(`Patient ${p.name} deleted.`);
      if (selectedPatientId === p.id) {
        setSelectedPatientId('');
      }
      await loadData();
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setDeletingId(null);
    }
  };

  const handleBookConsultation = async (e) => {
    e.preventDefault();
    setError('');
    setBookedResult(null);

    if (patientMode === 'existing' && !selectedPatientId) {
      setError('Please select a patient first, or switch to New Walk-in Patient.');
      return;
    }
    if (patientMode === 'new' && (!patientForm.name.trim() || !patientForm.mobile.trim())) {
      setError('Please enter the new patient’s name and 10-digit mobile number.');
      return;
    }
    if (!doctorId) {
      setError('Please select a doctor.');
      return;
    }
    if (timingMode === 'slot' && !slotId) {
      setError('Please select an available time slot or choose Instant Now.');
      return;
    }

    setBusy(true);
    try {
      const payload = {
        patientId: patientMode === 'existing' ? selectedPatientId : undefined,
        newPatient: patientMode === 'new' ? patientForm : undefined,
        doctorId,
        mode,
        instantNow: timingMode === 'instant',
        slotId: timingMode === 'slot' ? slotId : undefined,
        symptoms: symptoms.trim() || 'Consultation booked by Admin',
      };

      const res = await api.post('/admin/appointments/book', payload);
      setBookedResult(res.data);
      toast.success('Appointment booked! Patient & Doctor have been notified.');
      if (patientMode === 'new') {
        setPatientForm(emptyPatientForm);
      }
      setSymptoms('');
      await loadData();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const copyText = (text, label = 'Copied') => {
    if (!text) return;
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).catch(() => {});
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    toast.success(`${label} copied to clipboard!`);
  };

  const getPatientJoinUrl = (appt) => {
    if (!appt?.id) return '';
    return `${window.location.origin}/consultation/${appt.id}`;
  };

  const getDoctorJoinUrl = (appt) => {
    if (!appt?.id) return '';
    return `${window.location.origin}/consultation/${appt.id}?role=DOCTOR`;
  };

  const shareToWhatsApp = (appt) => {
    const url = getPatientJoinUrl(appt);
    const patientName = appt?.patient?.name || 'Patient';
    const doctorName = appt?.doctor?.name || 'Doctor';
    const when = new Date(appt?.slot?.start || appt?.createdAt).toLocaleString('en-IN');
    const text = `Hello ${patientName}, your ArogyaDisha Video Consultation with ${doctorName} is scheduled for ${when}.\n\nJoin your consultation here:\n${url}`;
    const digits = String(appt?.patient?.mobile || '').replace(/[^\d]/g, '');
    const waPhone = digits.length === 10 ? `91${digits}` : digits;
    const waUrl = waPhone
      ? `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const startBookingForPatient = (p) => {
    setPatientMode('existing');
    setSelectedPatientId(p.id);
    setActiveView('book');
    setBookedResult(null);
    setError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activeFee = selectedDoctor
    ? Number(mode === 'VIDEO' ? selectedDoctor.fee : selectedDoctor.clinicFee || selectedDoctor.fee || 0)
    : 0;

  return (
    <div className="space-y-5">
      {/* SUB-WORKSPACE NAVIGATION BAR */}
      <div className="card !p-3 sm:!p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100/90 p-1 rounded-xl">
          {[
            { key: 'book', label: 'Book Consultation', icon: ICONS.book },
            { key: 'directory', label: 'Patient Directory', count: patients.length, icon: ICONS.users },
            { key: 'links', label: 'Video Join Links', count: activeVideoAppointments.length, icon: ICONS.link },
          ].map((item) => {
            const isActive = activeView === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveView(item.key)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                  isActive
                    ? 'bg-white text-teal-800 shadow-sm ring-1 ring-slate-900/[0.06]'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                <Icon path={item.icon} className={`h-4 w-4 ${isActive ? 'text-teal-700' : 'text-slate-400'}`} />
                <span>{item.label}</span>
                {item.count !== undefined && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                      isActive ? 'bg-teal-50 text-teal-800' : 'bg-slate-200/80 text-slate-600'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="btn-primary !py-2 !px-4 text-xs sm:text-sm self-start md:self-center shrink-0"
        >
          <Icon path={ICONS.plus} className="h-4 w-4" />
          <span>New Patient</span>
        </button>
      </div>

      {/* CONFIRMED BOOKING RESULT BANNER */}
      <AnimatePresence>
        {bookedResult?.appointment && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="rounded-2xl bg-gradient-to-r from-slate-900 via-slate-800 to-teal-950 text-white p-5 shadow-elevated border border-teal-500/25 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-white/15 pb-3.5">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[11px] font-bold uppercase tracking-wider">
                  <Icon path={ICONS.check} className="h-3.5 w-3.5" />
                  <span>Booking Confirmed</span>
                </span>
                <h3 className="text-base sm:text-lg font-display font-bold text-white">
                  <span className="text-white">{bookedResult.appointment.patient?.name}</span>{' '}
                  <span className="text-slate-300 font-normal">with</span>{' '}
                  <span className="text-teal-200">{bookedResult.appointment.doctor?.name}</span>
                </h3>
                <p className="text-xs text-slate-300 tabular-nums">
                  {new Date(bookedResult.appointment.slot?.start).toLocaleString('en-IN', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}{' '}
                  &middot; {bookedResult.appointment.mode === 'VIDEO' ? 'Video Consultation' : 'In-Clinic Visit'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {bookedResult.appointment.mode === 'VIDEO' && (
                  <button
                    type="button"
                    onClick={() => shareToWhatsApp(bookedResult.appointment)}
                    className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer"
                  >
                    Share on WhatsApp
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setBookedResult(null)}
                  aria-label="Dismiss confirmation"
                  className="rounded-xl bg-white/10 hover:bg-white/20 p-1.5 text-slate-200 cursor-pointer"
                >
                  <Icon path={ICONS.close} className="h-4 w-4" />
                </button>
              </div>
            </div>

            {bookedResult.patientJoinUrl && (
              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">Patient Video Link</div>
                    <div className="truncate text-slate-200 font-mono text-[11px] mt-0.5">{bookedResult.patientJoinUrl}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(bookedResult.patientJoinUrl, 'Patient video link')}
                    className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold shrink-0 cursor-pointer"
                  >
                    Copy
                  </button>
                </div>

                <div className="p-3 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-teal-300">Doctor Video Link</div>
                    <div className="truncate text-slate-200 font-mono text-[11px] mt-0.5">{bookedResult.doctorJoinUrl}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(bookedResult.doctorJoinUrl, 'Doctor video link')}
                    className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold shrink-0 cursor-pointer"
                  >
                    Copy
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* =====================================================================
          VIEW 1: INTERACTIVE BOOKING DESK (GUIDED STEPS + LIVE SUMMARY TICKET)
         ===================================================================== */}
      {activeView === 'book' && (
        <form onSubmit={handleBookConsultation} className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* LEFT 8 COLS: 3-STEP INTERACTIVE BOOKING FLOW */}
          <div className="min-w-0 xl:col-span-8 space-y-5">
            {error && (
              <div className="text-xs sm:text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 font-medium">
                {error}
              </div>
            )}

            {/* STEP 1: PATIENT SELECTION OR WALK-IN REGISTRATION */}
            <section className="card space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-teal-700 text-xs font-bold text-white">
                    1
                  </span>
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900">Select or Register Patient</h3>
                    <p className="text-xs text-slate-500">Pick an existing patient or enter a new walk-in profile</p>
                  </div>
                </div>

                <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold self-start shrink-0">
                  <button
                    type="button"
                    onClick={() => setPatientMode('existing')}
                    className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                      patientMode === 'existing' ? 'bg-white text-teal-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Existing ({patients.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPatientMode('new')}
                    className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                      patientMode === 'new' ? 'bg-white text-teal-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    + New Walk-in
                  </button>
                </div>
              </div>

              {patientMode === 'existing' ? (
                <div className="space-y-3">
                  {selectedPatient ? (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/55 px-4 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-xs font-bold text-white">
                          {getInitials(selectedPatient.name)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-sm text-slate-900 truncate">{selectedPatient.name}</span>
                            <span className="rounded-md bg-white border border-teal-200 px-2 py-0.5 text-[11px] font-semibold text-teal-800">
                              {selectedPatient.gender} &middot; {selectedPatient.age ?? '?'}y
                            </span>
                          </div>
                          <div className="text-xs text-slate-600 mt-0.5 flex flex-wrap items-center gap-x-2">
                            <span className="font-mono font-semibold">{selectedPatient.mobile}</span>
                            {selectedPatient.city && <span>&middot; {selectedPatient.city}</span>}
                            <span>&middot; {selectedPatient.appointmentsCount || 0} visits</span>
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedPatientId('')}
                        className="btn-secondary !py-1.5 !px-3 text-xs self-end sm:self-center shrink-0"
                      >
                        Change patient
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="relative">
                        <Icon path={ICONS.search} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                        <input
                          type="text"
                          value={bookingPatientQuery}
                          onChange={(e) => setBookingPatientQuery(e.target.value)}
                          placeholder="Search patient by name, mobile number, or city..."
                          className="input !pl-10"
                        />
                      </div>

                      {loading ? (
                        <p className="text-xs text-slate-400 py-3">Loading patients…</p>
                      ) : bookingQuickPatients.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center space-y-2">
                          <p className="text-xs text-slate-500">No matching registered patients found.</p>
                          <button
                            type="button"
                            onClick={() => setPatientMode('new')}
                            className="btn-primary !py-1.5 !px-3 text-xs"
                          >
                            Register New Walk-in Patient
                          </button>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {bookingQuickPatients.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => setSelectedPatientId(p.id)}
                              className="group flex items-center gap-3 rounded-xl border border-slate-200/85 bg-slate-50/60 px-3 py-2.5 text-left hover:border-teal-400 hover:bg-white transition-all cursor-pointer"
                            >
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-700 group-hover:border-teal-300 group-hover:text-teal-800">
                                {getInitials(p.name)}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="text-xs sm:text-sm font-semibold text-slate-900 truncate">{p.name}</div>
                                <div className="text-[11px] text-slate-500 truncate">
                                  <span className="font-mono">{p.mobile}</span>
                                  {p.city ? ` · ${p.city}` : ''}
                                </div>
                              </div>
                              <span className="text-xs font-semibold text-teal-700 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                                Select
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {patients.length > 6 && !bookingPatientQuery && (
                        <button
                          type="button"
                          onClick={() => setActiveView('directory')}
                          className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
                        >
                          Browse all {patients.length} patients in Directory &rarr;
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3.5">
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="label">Patient Full Name *</label>
                      <input
                        className="input"
                        placeholder="e.g. Rahul Verma"
                        value={patientForm.name}
                        onChange={(e) => setPatientForm({ ...patientForm, name: e.target.value })}
                        required
                      />
                    </div>
                    <div>
                      <label className="label">Phone Number (Login Mobile) *</label>
                      <input
                        className="input font-mono"
                        type="tel"
                        placeholder="10-digit mobile number"
                        value={patientForm.mobile}
                        onChange={(e) => setPatientForm({ ...patientForm, mobile: e.target.value.replace(/[^\d+]/g, '') })}
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="label">Age (Years) *</label>
                      <input
                        className="input"
                        type="number"
                        min="0"
                        max="120"
                        placeholder="e.g. 32"
                        value={patientForm.age}
                        onChange={(e) => setPatientForm({ ...patientForm, age: e.target.value })}
                        required
                      />
                    </div>
                    <div>
                      <label className="label">Gender *</label>
                      <select
                        className="input"
                        value={patientForm.gender}
                        onChange={(e) => setPatientForm({ ...patientForm, gender: e.target.value })}
                      >
                        <option value="MALE">Male</option>
                        <option value="FEMALE">Female</option>
                        <option value="OTHER">Other</option>
                      </select>
                    </div>
                    <div>
                      <label className="label">City / Town *</label>
                      <input
                        className="input"
                        placeholder="e.g. Kolkata"
                        value={patientForm.city}
                        onChange={(e) => setPatientForm({ ...patientForm, city: e.target.value })}
                        required
                      />
                    </div>
                    <div>
                      <label className="label">State</label>
                      <input
                        className="input"
                        placeholder="Optional"
                        value={patientForm.state}
                        onChange={(e) => setPatientForm({ ...patientForm, state: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <span className="text-xs text-slate-500">
                      Patient account is created automatically when you confirm booking, or you can save them now:
                    </span>
                    <button
                      type="button"
                      disabled={savingInlinePatient}
                      onClick={handleSaveInlinePatientOnly}
                      className="btn-secondary !py-1.5 !px-3 text-xs shrink-0 self-start sm:self-center"
                    >
                      {savingInlinePatient ? 'Saving…' : 'Save Patient Only'}
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* STEP 2: SPECIALITY & DOCTOR PICKER */}
            <section className="card space-y-4">
              <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-teal-700 text-xs font-bold text-white">
                  2
                </span>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">Choose Specialist &amp; Mode</h3>
                  <p className="text-xs text-slate-500">Filter by department and select consultation type</p>
                </div>
              </div>

              {/* Speciality Filter Chips */}
              {specialities.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setSpecialityId('')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                      specialityId === ''
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    All Specialities
                  </button>
                  {specialities.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSpecialityId(s.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                        specialityId === s.id
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              )}

              {/* Interactive Doctor Card Grid */}
              {filteredDoctors.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-6 text-center text-xs text-slate-500">
                  No active doctors available in this speciality.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
                  {filteredDoctors.map((doc) => {
                    const isSelected = doctorId === doc.id;
                    const docFee = Number(mode === 'VIDEO' ? doc.fee : doc.clinicFee || doc.fee || 0);
                    return (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => setDoctorId(doc.id)}
                        className={`flex items-center justify-between gap-3 rounded-xl border p-3 text-left transition-all cursor-pointer ${
                          isSelected
                            ? 'border-teal-600 bg-teal-50/70 ring-1 ring-teal-500/30 shadow-sm'
                            : 'border-slate-200/85 bg-white hover:border-teal-300 hover:bg-slate-50/70'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">{doc.name}</div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            {doc.speciality?.name || 'General Physician'}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs sm:text-sm font-bold text-teal-800 tabular-nums">₹{docFee.toFixed(0)}</div>
                          <div className="text-[10px] font-medium text-slate-400">
                            {mode === 'VIDEO' ? 'Video' : 'Clinic'}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Mode Selector */}
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setMode('VIDEO')}
                  className={`flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                    mode === 'VIDEO'
                      ? 'border-teal-700 bg-teal-700 text-white shadow-sm'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Icon path={ICONS.video} className="h-4 w-4" />
                  <span>Video Consultation</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('IN_CLINIC')}
                  className={`flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                    mode === 'IN_CLINIC'
                      ? 'border-teal-700 bg-teal-700 text-white shadow-sm'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Icon path={ICONS.clinic} className="h-4 w-4" />
                  <span>In-Clinic Visit</span>
                </button>
              </div>
            </section>

            {/* STEP 3: TIMING & CLINICAL NOTES */}
            <section className="card space-y-4">
              <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-teal-700 text-xs font-bold text-white">
                  3
                </span>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">Schedule &amp; Symptoms</h3>
                  <p className="text-xs text-slate-500">Start immediately or reserve a scheduled slot</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setTimingMode('instant')}
                  className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                    timingMode === 'instant'
                      ? 'border-teal-600 bg-teal-50/70 ring-1 ring-teal-500/25'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                      timingMode === 'instant' ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    <Icon path={ICONS.bolt} className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="text-xs sm:text-sm font-bold text-slate-900">Instant Consultation</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">Generate live room &amp; start right now</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setTimingMode('slot')}
                  className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                    timingMode === 'slot'
                      ? 'border-teal-600 bg-teal-50/70 ring-1 ring-teal-500/25'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                      timingMode === 'slot' ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    <Icon path={ICONS.book} className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="text-xs sm:text-sm font-bold text-slate-900">Pick Scheduled Slot</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">Book from doctor’s published slots</div>
                  </div>
                </button>
              </div>

              {timingMode === 'slot' && (
                <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5">
                  <div>
                    <label className="label">Select Date</label>
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                      {nextDays.map((d) => {
                        const activeDate = date === d.dateStr;
                        return (
                          <button
                            key={d.dateStr}
                            type="button"
                            onClick={() => setDate(d.dateStr)}
                            className={`rounded-xl border px-3 py-2 text-center shrink-0 transition-colors cursor-pointer ${
                              activeDate
                                ? 'border-teal-700 bg-teal-700 text-white shadow-sm'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-teal-300'
                            }`}
                          >
                            <div className={`text-[10px] font-semibold uppercase ${activeDate ? 'text-teal-100' : 'text-slate-400'}`}>
                              {d.shortDay}
                            </div>
                            <div className="text-xs font-bold whitespace-nowrap">{d.dayNum}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="label">Available Time Slots</label>
                    {loadingSlots ? (
                      <p className="text-xs text-slate-500 py-2">Loading available slots…</p>
                    ) : slots.length === 0 ? (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                        No open {mode === 'VIDEO' ? 'video' : 'in-clinic'} slots on this date. Pick another date or switch to{' '}
                        <button
                          type="button"
                          onClick={() => setTimingMode('instant')}
                          className="font-bold underline cursor-pointer"
                        >
                          Instant Consultation
                        </button>
                        .
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {slots.map((s) => {
                          const activeSlot = slotId === s.id;
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => setSlotId(s.id)}
                              className={`rounded-lg border px-2.5 py-2 text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                                activeSlot
                                  ? 'border-teal-700 bg-teal-700 text-white shadow-sm'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-teal-400 hover:text-teal-800'
                              }`}
                            >
                              {new Date(s.start).toLocaleTimeString('en-IN', {
                                hour: '2-digit',
                                minute: '2-digit',
                                hour12: true,
                              })}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <label className="label">Symptoms / Chief Complaint</label>
                <input
                  className="input"
                  placeholder="e.g. Fever & cough since 2 days, general teleconsultation"
                  value={symptoms}
                  onChange={(e) => setSymptoms(e.target.value)}
                />
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_SYMPTOMS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setSymptoms(tag)}
                      className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800 transition-colors cursor-pointer"
                    >
                      + {tag}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </div>

          {/* RIGHT 4 COLS: LIVE BOOKING SUMMARY TICKET */}
          <aside className="min-w-0 xl:col-span-4 xl:sticky xl:top-24 card space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-teal-700">Live Preview</p>
              <h3 className="text-base font-display font-bold text-slate-900">Booking Summary</h3>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
                <span className="text-slate-500">Patient</span>
                <span className="font-semibold text-slate-900 text-right">
                  {patientMode === 'existing'
                    ? selectedPatient
                      ? `${selectedPatient.name} (${selectedPatient.mobile})`
                      : 'Not selected'
                    : patientForm.name.trim()
                    ? `${patientForm.name} (New)`
                    : 'New walk-in'}
                </span>
              </div>

              <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
                <span className="text-slate-500">Doctor</span>
                <span className="font-semibold text-slate-900 text-right">
                  {selectedDoctor ? (
                    <>
                      <span className="block">{selectedDoctor.name}</span>
                      <span className="text-[11px] font-normal text-slate-500">
                        {selectedDoctor.speciality?.name || 'General'}
                      </span>
                    </>
                  ) : (
                    'Not selected'
                  )}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                <span className="text-slate-500">Mode</span>
                <span className="rounded-md bg-teal-50 border border-teal-200 px-2 py-0.5 font-semibold text-teal-800">
                  {mode === 'VIDEO' ? 'Video Call' : 'In-Clinic'}
                </span>
              </div>

              <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
                <span className="text-slate-500">Schedule</span>
                <span className="font-semibold text-slate-900 text-right tabular-nums">
                  {timingMode === 'instant'
                    ? 'Instant Now'
                    : selectedSlotObj
                    ? `${nextDays.find((d) => d.dateStr === date)?.dayNum || date}, ${new Date(selectedSlotObj.start).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: true,
                      })}`
                    : 'Pick a slot'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="font-semibold text-slate-700">Consultation Fee</span>
                <span className="text-lg font-display font-bold text-teal-800 tabular-nums">
                  ₹{activeFee.toFixed(0)}
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="btn-primary w-full py-3 text-sm font-bold shadow-sm cursor-pointer"
            >
              {busy
                ? 'Creating Consultation…'
                : timingMode === 'instant'
                ? 'Confirm & Start Instant Consult'
                : 'Confirm Scheduled Booking'}
            </button>

            <p className="text-[11px] text-slate-500 text-center leading-relaxed">
              Automatically syncs to the Patient &amp; Doctor portals and generates instant joining links.
            </p>
          </aside>
        </form>
      )}

      {/* =====================================================================
          VIEW 2: FULL-WIDTH INTERACTIVE PATIENT DIRECTORY (CRUD + 1-CLICK BOOK)
         ===================================================================== */}
      {activeView === 'directory' && (
        <section className="card space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {['ALL', 'MALE', 'FEMALE', 'OTHER'].map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGenderFilter(g)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    genderFilter === g
                      ? 'bg-teal-700 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                  }`}
                >
                  {g === 'ALL' ? `All (${patients.length})` : g[0] + g.slice(1).toLowerCase()}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative flex-1 sm:w-64">
                <Icon path={ICONS.search} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  className="input !pl-8 !py-1.5 text-xs"
                  placeholder="Search name, phone, city..."
                  value={directorySearch}
                  onChange={(e) => setDirectorySearch(e.target.value)}
                />
              </div>
              <select
                className="input !py-1.5 text-xs sm:w-40"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sort patients"
              >
                <option value="newest">Sort: Default</option>
                <option value="name">Sort: Name A–Z</option>
                <option value="consults">Sort: Most Visits</option>
              </select>
            </div>
          </div>

          {loading ? (
            <p className="py-10 text-center text-sm text-slate-400">Loading patient directory…</p>
          ) : directoryPatients.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 py-10 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-700">No patients match your search.</p>
              <button type="button" onClick={openCreateModal} className="btn-primary text-xs">
                + Register New Patient
              </button>
            </div>
          ) : (
            <>
              {/* Desktop / Tablet Clean Data Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[680px] text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs uppercase tracking-wider text-slate-400">
                      <th className="px-3.5 py-2.5">Patient</th>
                      <th className="px-3.5 py-2.5">Mobile</th>
                      <th className="px-3.5 py-2.5">Demographics</th>
                      <th className="px-3.5 py-2.5">Location</th>
                      <th className="px-3.5 py-2.5">Visits</th>
                      <th className="px-3.5 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {directoryPatients.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-3.5 py-3">
                          <div className="flex items-center gap-2.5">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 border border-teal-100 text-xs font-bold text-teal-800">
                              {getInitials(p.name)}
                            </span>
                            <span className="font-semibold text-slate-900">{p.name}</span>
                          </div>
                        </td>
                        <td className="px-3.5 py-3 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => copyText(p.mobile, 'Mobile number')}
                            className="font-mono text-xs font-semibold text-slate-700 hover:text-teal-700 cursor-pointer"
                            title="Click to copy mobile"
                          >
                            {p.mobile}
                          </button>
                        </td>
                        <td className="px-3.5 py-3 whitespace-nowrap text-xs text-slate-600">
                          {p.gender} &middot; {p.age ?? '—'} yrs
                        </td>
                        <td className="px-3.5 py-3 text-xs text-slate-600">
                          {[p.city, p.state].filter(Boolean).join(', ') || '—'}
                        </td>
                        <td className="px-3.5 py-3 whitespace-nowrap">
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 tabular-nums">
                            {p.appointmentsCount || 0}
                          </span>
                        </td>
                        <td className="px-3.5 py-3 whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => startBookingForPatient(p)}
                              className="rounded-lg bg-teal-700 hover:bg-teal-800 px-3 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer"
                            >
                              Book Visit
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              aria-label={`Edit ${p.name}`}
                              className="rounded-lg border border-slate-200 bg-white hover:border-teal-300 hover:text-teal-700 p-1.5 text-slate-600 transition-colors cursor-pointer"
                            >
                              <Icon path={ICONS.edit} className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === p.id}
                              onClick={() => handleDeletePatient(p)}
                              aria-label={`Delete ${p.name}`}
                              className="rounded-lg border border-rose-200 bg-white hover:bg-rose-50 p-1.5 text-rose-600 transition-colors cursor-pointer disabled:opacity-40"
                            >
                              <Icon path={ICONS.trash} className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:hidden">
                {directoryPatients.map((p) => (
                  <div key={p.id} className="rounded-xl border border-slate-200/85 bg-slate-50/50 p-3.5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-50 border border-teal-100 text-xs font-bold text-teal-800">
                          {getInitials(p.name)}
                        </span>
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-slate-900 truncate">{p.name}</div>
                          <div className="font-mono text-xs text-slate-600">{p.mobile}</div>
                        </div>
                      </div>
                      <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700 shrink-0">
                        {p.gender} &middot; {p.age ?? '?'}y
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 flex items-center justify-between">
                      <span>{[p.city, p.state].filter(Boolean).join(', ') || 'Location not set'}</span>
                      <span className="font-semibold text-slate-700">{p.appointmentsCount || 0} visits</span>
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200/70">
                      <button
                        type="button"
                        onClick={() => openEditModal(p)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === p.id}
                        onClick={() => handleDeletePatient(p)}
                        className="rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-600 cursor-pointer disabled:opacity-40"
                      >
                        {deletingId === p.id ? '…' : 'Delete'}
                      </button>
                      <button
                        type="button"
                        onClick={() => startBookingForPatient(p)}
                        className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        Book Visit
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {/* =====================================================================
          VIEW 3: LIVE VIDEO JOIN LINKS DISPATCH
         ===================================================================== */}
      {activeView === 'links' && (
        <section className="card space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
            <div>
              <h3 className="text-base font-bold text-slate-900">Video Consultation Links ({activeVideoAppointments.length})</h3>
              <p className="text-xs text-slate-500">Copy or send patient video joining links via WhatsApp</p>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <input
                type="text"
                className="input !py-1.5 text-xs flex-1 sm:w-56"
                placeholder="Search patient, doctor, phone..."
                value={linkSearch}
                onChange={(e) => setLinkSearch(e.target.value)}
              />
              <button type="button" onClick={loadData} className="btn-secondary !py-1.5 !px-3 text-xs shrink-0">
                ↻ Refresh
              </button>
            </div>
          </div>

          {filteredVideoLinks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 py-10 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-700">No active video consultation links found.</p>
              <button type="button" onClick={() => setActiveView('book')} className="btn-primary text-xs">
                Book a Video Consultation
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredVideoLinks.map((a) => {
                const joinUrl = getPatientJoinUrl(a);
                const doctorUrl = getDoctorJoinUrl(a);
                return (
                  <div
                    key={a.id}
                    className="rounded-xl border border-slate-200/85 bg-slate-50/50 hover:bg-white p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition-colors"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-bold text-slate-900">{a.patient?.name || 'Patient'}</span>
                        {a.patient?.mobile && (
                          <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 font-mono text-xs font-semibold text-slate-600">
                            {a.patient.mobile}
                          </span>
                        )}
                        <span className="text-xs text-slate-400">with</span>
                        <span className="font-semibold text-teal-800">{a.doctor?.name || 'Doctor'}</span>
                        <span className="text-xs text-slate-500 tabular-nums">
                          &middot; {new Date(a.slot?.start || a.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                        </span>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-2">
                        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 shrink-0">Patient URL</span>
                          <input
                            type="text"
                            readOnly
                            value={joinUrl}
                            onClick={(e) => e.target.select()}
                            className="w-full bg-transparent font-mono text-xs text-slate-700 focus:outline-none truncate"
                          />
                        </div>
                        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-teal-700 shrink-0">Doctor URL</span>
                          <input
                            type="text"
                            readOnly
                            value={doctorUrl}
                            onClick={(e) => e.target.select()}
                            className="w-full bg-transparent font-mono text-xs text-slate-700 focus:outline-none truncate"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      <button
                        type="button"
                        onClick={() => copyText(joinUrl, `Patient link for ${a.patient?.name || 'patient'}`)}
                        className="btn-secondary !py-2 !px-3 text-xs"
                      >
                        <Icon path={ICONS.copy} className="h-3.5 w-3.5" />
                        <span>Patient Link</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => copyText(doctorUrl, `Doctor link for ${a.doctor?.name || 'doctor'}`)}
                        className="btn-secondary !py-2 !px-3 text-xs"
                      >
                        <Icon path={ICONS.copy} className="h-3.5 w-3.5" />
                        <span>Doctor Link</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => shareToWhatsApp(a)}
                        className="btn-primary !py-2 !px-3.5 text-xs"
                      >
                        <span>Share on WhatsApp</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* =====================================================================
          CREATE / EDIT PATIENT MODAL
         ===================================================================== */}
      <AnimatePresence>
        {patientModal && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={patientModal.mode === 'create' ? 'Register new patient' : 'Edit patient details'}
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setPatientModal(null)}
              className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2 }}
              className="relative z-10 bg-white rounded-2xl max-w-lg w-full max-h-[90dvh] overflow-y-auto my-auto p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="min-w-0">
                  <h3 className="text-base font-display font-bold text-slate-900">
                    {patientModal.mode === 'create' ? 'Register New Patient' : 'Edit Patient Details'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {patientModal.mode === 'create'
                      ? 'Creates a patient account and syncs directly to the Patient Portal.'
                      : 'Changes sync immediately to the patient’s account and portal.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPatientModal(null)}
                  aria-label="Close modal"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                >
                  <Icon path={ICONS.close} className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSaveModal} className="space-y-3.5">
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="label">Full Name *</label>
                    <input
                      className="input"
                      placeholder="e.g. Ananya Sharma"
                      value={modalForm.name}
                      onChange={(e) => setModalForm({ ...modalForm, name: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <label className="label">Phone Number (Login Mobile) *</label>
                    <input
                      className="input font-mono"
                      type="tel"
                      placeholder="10-digit mobile"
                      value={modalForm.mobile}
                      onChange={(e) => setModalForm({ ...modalForm, mobile: e.target.value.replace(/[^\d+]/g, '') })}
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="label">Age (Years) *</label>
                    <input
                      className="input"
                      type="number"
                      min="0"
                      max="120"
                      value={modalForm.age}
                      onChange={(e) => setModalForm({ ...modalForm, age: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <label className="label">Gender *</label>
                    <select
                      className="input"
                      value={modalForm.gender}
                      onChange={(e) => setModalForm({ ...modalForm, gender: e.target.value })}
                    >
                      <option value="MALE">Male</option>
                      <option value="FEMALE">Female</option>
                      <option value="OTHER">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="label">City / Town *</label>
                    <input
                      className="input"
                      value={modalForm.city}
                      onChange={(e) => setModalForm({ ...modalForm, city: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <label className="label">State</label>
                    <input
                      className="input"
                      value={modalForm.state}
                      onChange={(e) => setModalForm({ ...modalForm, state: e.target.value })}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setPatientModal(null)}
                    className="btn-secondary !py-2 !px-4 text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingModal}
                    className="btn-primary !py-2 !px-5 text-xs"
                  >
                    {savingModal
                      ? 'Saving…'
                      : patientModal.mode === 'create'
                      ? 'Create Patient Account'
                      : 'Save Changes'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
