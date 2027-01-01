import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import api, { apiErrorMessage } from '../../api/client';
import { checkoutPayment } from '../../api/checkout';
import { getSocket } from '../../api/socket';
import { useAuth } from '../../context/AuthContext';
import { PatientIcon, getInitials } from './PatientIcons';

const MODES = [
  {
    value: 'VIDEO',
    title: 'Video consultation',
    desc: 'Consult remotely with encrypted video and digital prescription.',
    icon: 'video',
    badge: 'Recommended',
  },
  {
    value: 'IN_CLINIC',
    title: 'In-clinic visit',
    desc: 'Meet your doctor in person at the affiliated clinic.',
    icon: 'clinic',
    badge: 'In person',
  },
];

const QUICK_SYMPTOM_TAGS = [
  { label: 'Fever & flu', category: 'General Medicine' },
  { label: 'Skin rash or acne', category: 'Dermatology' },
  { label: 'Chest or heart concern', category: 'Cardiology' },
  { label: 'Stomach & acidity', category: 'Gastroenterology' },
  { label: 'Headache & migraine', category: 'Neurology' },
  { label: 'Cough & cold', category: 'General Medicine' },
  { label: 'Child healthcare', category: 'Pediatrics' },
  { label: 'Routine follow-up', category: 'Follow-up' },
];

const SUGGESTED_PROMOS = [
  { code: 'WELCOME10', discount: '10% off', desc: 'Welcome offer for your consultation' },
  { code: 'FLAT100', discount: '20% off', desc: 'Teleconsultation savings' },
];

function getNextDays(count = 14) {
  const days = [];
  const now = new Date();
  for (let i = 0; i < count; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const dayName = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString('en-US', { weekday: 'short' });
    const monthName = d.toLocaleDateString('en-US', { month: 'short' });
    const dayNum = d.getDate();
    days.push({ dateStr, dayName, monthName, dayNum, fullDate: d });
  }
  return days;
}

function categorizeSlots(slots) {
  const morning = [];
  const afternoon = [];
  const evening = [];

  slots.forEach((s) => {
    const d = new Date(s.start);
    const hour = d.getHours();
    if (hour < 12) morning.push(s);
    else if (hour < 17) afternoon.push(s);
    else evening.push(s);
  });

  return { morning, afternoon, evening };
}

export default function BookAppointment() {
  const location = useLocation();
  const state = location.state;
  const queryParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const initialDoctorId = state?.doctorId || queryParams.get('doctorId') || '';
  const initialSpecialityId = state?.specialityId || queryParams.get('specialityId') || '';
  const initialMode = state?.mode || queryParams.get('mode') || 'VIDEO';

  const navigate = useNavigate();
  const { activePatient, loading: authLoading } = useAuth();

  const nextDays = useMemo(() => getNextDays(14), []);

  const [step, setStep] = useState(1);
  const [specialities, setSpecialities] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [slots, setSlots] = useState([]);
  const [slotsLoading, setSlotsLoading] = useState(false);

  const [date, setDate] = useState(nextDays[0]?.dateStr || '');
  const [specialityId, setSpecialityId] = useState(initialSpecialityId);
  const [doctorId, setDoctorId] = useState(initialDoctorId);
  const [mode, setMode] = useState(initialMode);
  const [slotId, setSlotId] = useState('');

  const [symptoms, setSymptoms] = useState('');
  const [category, setCategory] = useState('');
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState('');
  const [libraryReports, setLibraryReports] = useState([]);
  const [selectedReportIds, setSelectedReportIds] = useState([]);

  const [promoCode, setPromoCode] = useState('');
  const [appliedPromo, setAppliedPromo] = useState('');
  const [promoState, setPromoState] = useState(null);
  const [feeInfo, setFeeInfo] = useState(null);

  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState(null);
  const [checkoutAttempt, setCheckoutAttempt] = useState(null);

  useEffect(() => {
    setBookingSuccess(null);
    setCheckoutAttempt(null);
    setStep(1);
    if (initialSpecialityId) setSpecialityId(initialSpecialityId);
    if (initialDoctorId) setDoctorId(initialDoctorId);
    if (initialMode) setMode(initialMode);
  }, [initialDoctorId, initialSpecialityId, initialMode, location.key]);

  useEffect(() => {
    api.get('/specialities').then((res) => setSpecialities(res.data.specialities || [])).catch(() => {});
  }, []);

  useEffect(() => {
    setSelectedReportIds([]);
    if (!activePatient?.id) {
      setLibraryReports([]);
      return undefined;
    }
    let cancelled = false;
    api
      .get('/patient-portal/reports', { params: { patientId: activePatient.id } })
      .then((res) => {
        if (!cancelled) setLibraryReports(res.data.reports || []);
      })
      .catch(() => {
        if (!cancelled) setLibraryReports([]);
      });
    return () => {
      cancelled = true;
    };
  }, [activePatient?.id]);

  const toggleSelectedReport = (reportId) => {
    setSelectedReportIds((prev) =>
      prev.includes(reportId) ? prev.filter((id) => id !== reportId) : [...prev, reportId]
    );
  };

  const pendingSlotIdRef = useRef(null);
  const initialDoctorAppliedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    api
      .get('/doctors', { params: { specialityId: specialityId || undefined } })
      .then((res) => {
        if (cancelled) return;
        const docs = res.data.doctors || [];
        setDoctors(docs);
        setDoctorId((prev) => {
          if (!initialDoctorAppliedRef.current && initialDoctorId && docs.some((d) => d.id === initialDoctorId)) {
            initialDoctorAppliedRef.current = true;
            return initialDoctorId;
          }
          if (prev && docs.some((d) => d.id === prev)) return prev;
          return docs[0]?.id || '';
        });
      })
      .catch(() => {
        if (!cancelled) {
          setDoctors([]);
          setDoctorId('');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [specialityId, initialDoctorId]);

  useEffect(() => {
    if (initialDoctorId) {
      api
        .get('/doctors')
        .then((res) => {
          const allDocs = res.data.doctors || [];
          const match = allDocs.find((d) => d.id === initialDoctorId);
          if (match) {
            setDoctorId(match.id);
            if (match.specialityId && !specialityId) {
              setSpecialityId(match.specialityId);
            }
          }
        })
        .catch(() => {});
    }
  }, [initialDoctorId]);

  const selectedDoctor = useMemo(() => doctors.find((d) => d.id === doctorId), [doctors, doctorId]);
  const selectedSlot = useMemo(() => slots.find((s) => s.id === slotId), [slots, slotId]);

  useEffect(() => {
    let cancelled = false;
    const preservedSlotId = pendingSlotIdRef.current;
    pendingSlotIdRef.current = null;
    setSlotId('');
    setSlots([]);
    if (!date || !doctorId || !mode) return undefined;
    setSlotsLoading(true);
    api
      .get(`/doctors/${doctorId}/slots`, { params: { date, mode } })
      .then((res) => {
        if (cancelled) return;
        const list = res.data.slots || [];
        setSlots(list);
        if (preservedSlotId && list.some((s) => s.id === preservedSlotId)) {
          setSlotId(preservedSlotId);
        }
      })
      .catch(() => {
        if (!cancelled) setSlots([]);
      })
      .finally(() => {
        if (!cancelled) setSlotsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [date, doctorId, mode]);

  useEffect(() => {
    if (!date || !doctorId) return undefined;
    const socket = getSocket();
    const subscribe = () => socket.emit('slots:subscribe', { doctorId, date });
    subscribe();
    const onUpdate = ({ slotId: updatedId, status }) => {
      if (checkoutAttempt && updatedId === checkoutAttempt.slot?.id) return;
      if (status === 'AVAILABLE') {
        api.get(`/doctors/${doctorId}/slots`, { params: { date, mode } }).then((res) => setSlots(res.data.slots || [])).catch(() => {});
        return;
      }
      setSlots((prev) => prev.filter((s) => s.id !== updatedId));
      setSlotId((prev) => (prev === updatedId ? '' : prev));
    };
    socket.on('connect', subscribe);
    socket.on('slot:update', onUpdate);
    return () => {
      socket.emit('slots:unsubscribe', { doctorId, date });
      socket.off('connect', subscribe);
      socket.off('slot:update', onUpdate);
    };
  }, [date, doctorId, mode, checkoutAttempt]);

  useEffect(() => {
    if (checkoutAttempt && activePatient?.id && checkoutAttempt.patient?.id !== activePatient.id) {
      setCheckoutAttempt(null);
      setStep(1);
    }
  }, [activePatient?.id, checkoutAttempt]);

  useEffect(() => {
    if (!doctorId) {
      setFeeInfo(null);
      return;
    }
    api
      .get('/appointments/promo/preview', { params: { doctorId, mode, code: appliedPromo || undefined } })
      .then((res) => {
        setFeeInfo(res.data);
        setPromoState(appliedPromo ? res.data.state : null);
      })
      .catch(() => setFeeInfo(null));
  }, [doctorId, mode, appliedPromo]);

  const handleApplyPromo = (codeToApply) => {
    const code = (codeToApply || promoCode).trim().toUpperCase();
    if (!code) return;
    setPromoCode(code);
    setAppliedPromo(code);
  };

  const handleRemovePromo = () => {
    setPromoCode('');
    setAppliedPromo('');
    setPromoState(null);
  };

  const onFileChange = (e) => {
    const f = e.target.files?.[0];
    setFileError('');
    if (f && f.size > 4 * 1024 * 1024) {
      setFileError('Medical document must be under 4 MB');
      setFile(null);
      return;
    }
    setFile(f || null);
  };

  const categorizedSlots = useMemo(() => categorizeSlots(slots), [slots]);

  const step1Complete = date && doctorId && mode && slotId;
  const step2Complete = symptoms.trim().length >= 3;
  const canBook = !busy && (checkoutAttempt || (step1Complete && step2Complete && !fileError));
  const paymentPaused = Boolean(checkoutAttempt?.paymentPaused ?? feeInfo?.paymentPaused);
  const checkoutQuote = checkoutAttempt
    ? {
        fee: checkoutAttempt.fee,
        discountAmount: checkoutAttempt.discountAmount,
        finalAmount: checkoutAttempt.amountDue,
      }
    : feeInfo;

  const submitBooking = async () => {
    setError('');
    setBusy(true);
    try {
      let attempt = checkoutAttempt;
      if (!attempt) {
        const { data } = await api.post('/appointments/book', {
          doctorId,
          slotId,
          mode,
          symptoms: symptoms.trim(),
          category: category || undefined,
          promoCode: promoState === 'valid' ? appliedPromo : undefined,
        });
        attempt = {
          ...data,
          doctor: selectedDoctor,
          slot: selectedSlot,
          date,
          mode,
          file,
          selectedReportIds: [...selectedReportIds],
          patient: activePatient,
        };
        setCheckoutAttempt(attempt);
      }

      if (attempt.paymentRequired) {
        if (!attempt.paymentDetails) {
          if (Date.parse(attempt.slotLockExpiresAt) <= Date.now()) {
            setCheckoutAttempt(null);
            setStep(1);
            throw new Error('The slot reservation expired. Choose an available slot.');
          }
          const paymentDetails = await checkoutPayment(attempt.order, attempt.patient);
          attempt = { ...attempt, paymentDetails };
          setCheckoutAttempt(attempt);
        }

        let verification;
        for (let retry = 0; retry < 5; retry += 1) {
          verification = await api.post('/appointments/' + attempt.appointmentId + '/confirm-payment', attempt.paymentDetails);
          if (verification.status !== 202) break;
          if (retry < 4) await new Promise((resolve) => setTimeout(resolve, 1500));
        }
        if (verification.status === 202) {
          throw new Error('Payment is still being verified. Check payment status to continue.');
        }
        if (verification.data.appointment?.status !== 'CONFIRMED') {
          setCheckoutAttempt(null);
          setStep(1);
          throw new Error(
            verification.data.refundStatus === 'processed'
              ? 'This reservation expired and the payment was refunded.'
              : 'This reservation closed before confirmation. Any captured payment will be handled as a refund.'
          );
        }
      }

      let attachmentError = false;
      if (attempt.file) {
        const form = new FormData();
        form.append('file', attempt.file);
        try {
          await api.post('/appointments/' + attempt.appointmentId + '/documents', form);
        } catch {
          attachmentError = true;
        }
      }
      if (attempt.selectedReportIds?.length > 0) {
        try {
          await api.post('/appointments/' + attempt.appointmentId + '/documents/share', {
            reportIds: attempt.selectedReportIds,
          });
        } catch {
          attachmentError = true;
        }
      }
      setBookingSuccess({ ...attempt, attachmentError });
      setCheckoutAttempt(null);
    } catch (err) {
      const code = err.response?.data?.error?.code;
      if (
        ['SLOT_UNAVAILABLE', 'DATE_BLOCKED', 'PAYMENT_FAILED', 'PAYMENT_CONFLICT', 'ORDER_MISMATCH', 'PAYMENT_INVALID', 'PAYMENT_MISMATCH', 'RESERVATION_EXPIRED'].includes(code)
      ) {
        setCheckoutAttempt(null);
        setSlotId('');
        setStep(1);
        if (date && doctorId && mode) {
          api.get(`/doctors/${doctorId}/slots`, { params: { date, mode } })
            .then((res) => setSlots(res.data.slots || []))
            .catch(() => {});
        }
      }
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (authLoading) {
    return (
      <div className="max-w-2xl mx-auto card p-10 text-center space-y-3">
        <div className="w-8 h-8 border-2 border-teal-700 border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-slate-500 text-sm">Loading booking portal…</p>
      </div>
    );
  }

  if (!activePatient) {
    return (
      <div className="max-w-xl mx-auto card p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center mx-auto">
          <PatientIcon name="user" className="h-6 w-6" />
        </div>
        <h2 className="text-xl font-semibold text-slate-900">No active patient profile</h2>
        <p className="text-slate-500 max-w-md mx-auto text-sm">
          Add or select a patient profile before booking an appointment.
        </p>
        <Link to="/patient/register-patient" className="btn-primary inline-flex">
          Add patient profile
        </Link>
      </div>
    );
  }

  if (bookingSuccess) {
    return (
      <div className="max-w-2xl mx-auto card p-7 sm:p-9 space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-teal-50 border border-teal-200 text-teal-700">
            <PatientIcon name="check" className="h-7 w-7" strokeWidth={2.2} />
          </div>
          <div>
            <p className="text-xs font-semibold text-teal-700">Booking confirmed</p>
            <h2 className="mt-1 text-2xl font-semibold text-slate-900">Appointment scheduled</h2>
            <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto">
              Your consultation with <strong className="font-semibold text-slate-900">{bookingSuccess.doctor?.name}</strong> is confirmed.
              {bookingSuccess.mode === 'VIDEO' && ' Your video room link is also available in Messages.'}
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200/70 pb-3 text-xs">
            <span className="font-medium text-slate-500">Consultation type</span>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-800">
              <PatientIcon name={bookingSuccess.mode === 'VIDEO' ? 'video' : 'clinic'} className="h-3.5 w-3.5 text-teal-700" />
              <span>{bookingSuccess.mode === 'VIDEO' ? 'Video consultation' : 'In-clinic visit'}</span>
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <div className="text-xs text-slate-500">Doctor</div>
              <div className="mt-0.5 font-semibold text-slate-900">{bookingSuccess.doctor?.name}</div>
              <div className="text-xs text-teal-700 font-medium">{bookingSuccess.doctor?.speciality}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Date &amp; time</div>
              <div className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                {new Date(bookingSuccess.slot?.start).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
              </div>
              <div className="text-xs text-slate-600 tabular-nums">
                {new Date(bookingSuccess.slot?.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </div>
            </div>
          </div>

          {bookingSuccess.attachmentError && (
            <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Your appointment is confirmed, though the report attachment could not be uploaded. You can attach it from Visit records.
            </p>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => navigate(`/patient/messages/${bookingSuccess.appointmentId}`)}
            className="flex-1 btn-primary py-2.5"
          >
            Open messages
          </button>
          <button
            type="button"
            onClick={() => navigate('/patient/past-records')}
            className="flex-1 btn-secondary py-2.5"
          >
            View visit records
          </button>
          <button
            type="button"
            onClick={() => {
              setBookingSuccess(null);
              setStep(1);
              setSymptoms('');
              setFile(null);
              setSelectedReportIds([]);
            }}
            className="flex-1 btn-ghost border border-slate-200 py-2.5"
          >
            Book another
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl space-y-6 pb-10">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Book an appointment</h1>
          <p className="mt-1 text-sm text-slate-500">
            Choose a consultation mode, specialist, and time slot for <span className="font-medium text-slate-700">{activePatient.name}</span>.
          </p>
        </div>
        <Link to="/patient/change-patient" className="text-xs font-medium text-teal-700 hover:underline self-start sm:self-auto">
          Switch patient profile
        </Link>
      </header>

      {/* Clean Horizontal Stepper */}
      <ol className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
        {[
          { num: 1, title: 'Doctor & slot', desc: 'Specialist and time' },
          { num: 2, title: 'Symptoms', desc: 'Reason & reports' },
          { num: 3, title: 'Review & pay', desc: 'Confirm booking' },
        ].map((s) => {
          const isCurrent = step === s.num;
          const isDone = step > s.num;
          return (
            <li key={s.num}>
              <button
                type="button"
                disabled={busy || Boolean(checkoutAttempt)}
                onClick={() => {
                  if (busy || checkoutAttempt) return;
                  if (s.num === 1) setStep(1);
                  else if (s.num === 2 && step1Complete) setStep(2);
                }}
                className={`w-full rounded-xl border p-2 sm:p-3.5 text-center sm:text-left transition-colors cursor-pointer disabled:cursor-not-allowed ${
                  isCurrent
                    ? 'border-teal-600 bg-teal-50/40'
                    : isDone
                    ? 'border-slate-200 bg-white hover:border-slate-300'
                    : 'border-slate-200/70 bg-white/60 text-slate-400'
                }`}
              >
                <div className="flex flex-col sm:flex-row items-center gap-1 sm:gap-2.5">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                      isDone || isCurrent ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {isDone ? <PatientIcon name="check" className="h-3.5 w-3.5" strokeWidth={2.2} /> : s.num}
                  </span>
                  <div className="min-w-0">
                    <div className={`text-[11px] sm:text-sm font-semibold leading-tight ${isCurrent || isDone ? 'text-slate-900' : 'text-slate-500'}`}>
                      {s.title}
                    </div>
                    <div className="hidden sm:block truncate text-[11px] text-slate-500">{s.desc}</div>
                  </div>
                </div>
              </button>
            </li>
          );
        })}
      </ol>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <PatientIcon name="alert" className="h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* STEP 1: DOCTOR & SLOT */}
      {step === 1 && (
        <div className="space-y-5">
          {/* Mode */}
          <section className="card space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">1. Consultation mode</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              {MODES.map((m) => {
                const isSelected = mode === m.value;
                return (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => setMode(m.value)}
                    className={`rounded-xl border p-4 text-left transition-colors flex items-start gap-3 cursor-pointer ${
                      isSelected
                        ? 'border-teal-600 bg-teal-50/40 ring-1 ring-teal-600/20'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                        isSelected ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <PatientIcon name={m.icon} className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900">{m.title}</span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                          {m.badge}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500 leading-relaxed">{m.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Speciality Filter */}
          <section className="card space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">2. Speciality</h2>
              <span className="text-xs text-slate-400">Filter by department</span>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
              <button
                type="button"
                onClick={() => setSpecialityId('')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors shrink-0 cursor-pointer border ${
                  specialityId === ''
                    ? 'bg-teal-700 border-teal-700 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                All specialities
              </button>
              {specialities.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSpecialityId(s.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors shrink-0 cursor-pointer border ${
                    specialityId === s.id
                      ? 'bg-teal-700 border-teal-700 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </section>

          {/* Doctor Selection */}
          <section className="card space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">3. Select doctor</h2>
              <span className="text-xs text-slate-500 tabular-nums">
                {doctors.length} {doctors.length === 1 ? 'doctor' : 'doctors'}
              </span>
            </div>

            {doctors.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">No doctors found for this speciality.</p>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {doctors.map((d) => {
                  const isSelected = doctorId === d.id;
                  const feeToDisplay = mode === 'IN_CLINIC' ? d.clinicFee || d.fee : d.fee;
                  const nextSlot = d.nextAvailableSlot;

                  const handleSelectNextSlot = (e, slot) => {
                    e.stopPropagation();
                    pendingSlotIdRef.current = slot.id;
                    setDoctorId(d.id);
                    if (slot.mode) setMode(slot.mode);
                    const slotDate = new Date(slot.start);
                    const dateStr = `${slotDate.getFullYear()}-${String(slotDate.getMonth() + 1).padStart(2, '0')}-${String(slotDate.getDate()).padStart(2, '0')}`;
                    setDate(dateStr);
                    setSlotId(slot.id);
                  };

                  return (
                    <div
                      key={d.id}
                      onClick={() => setDoctorId(d.id)}
                      className={`rounded-xl border p-4 text-left cursor-pointer transition-colors flex flex-col justify-between gap-3 ${
                        isSelected
                          ? 'border-teal-600 bg-teal-50/35 ring-1 ring-teal-600/20'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-50 border border-teal-100 text-xs font-semibold text-teal-800">
                              {getInitials(d.name, 'DR')}
                            </div>
                            <div className="min-w-0">
                              <div className="truncate text-sm font-semibold text-slate-900">{d.name}</div>
                              <div className="truncate text-xs font-medium text-teal-700">{d.speciality}</div>
                            </div>
                          </div>
                          {d.rating && (
                            <span className="inline-flex items-center gap-1 rounded bg-amber-50 border border-amber-200/70 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 shrink-0 tabular-nums">
                              <PatientIcon name="star" className="h-3 w-3" />
                              {d.rating}
                            </span>
                          )}
                        </div>

                        <div className="border-t border-slate-100 pt-2 text-xs text-slate-500 space-y-0.5">
                          <p>{d.experienceYrs || '10+'} yrs experience</p>
                          <p className="truncate">{(d.languages || []).slice(0, 2).join(', ') || 'English'}</p>
                        </div>

                        {nextSlot && (
                          <button
                            type="button"
                            onClick={(e) => handleSelectNextSlot(e, nextSlot)}
                            className="w-full rounded-lg border border-teal-200/80 bg-white hover:bg-teal-50 px-2.5 py-1.5 text-[11px] font-medium text-teal-800 flex items-center justify-between transition-colors cursor-pointer tabular-nums"
                          >
                            <span>Next available</span>
                            <span className="font-semibold">
                              {new Date(nextSlot.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </button>
                        )}
                      </div>

                      <div className="flex items-center justify-between border-t border-slate-100 pt-2.5">
                        <span className="text-xs text-slate-500">Fee</span>
                        <span className="text-sm font-semibold text-slate-900 tabular-nums">
                          ₹{Number(feeToDisplay || 0).toFixed(0)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Date Picker */}
          <section className="card space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">4. Select date</h2>
              <input
                type="date"
                min={nextDays[0]?.dateStr}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 focus:outline-none focus:border-teal-600"
              />
            </div>

            <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
              {nextDays.map((d) => {
                const isSelected = date === d.dateStr;
                return (
                  <button
                    key={d.dateStr}
                    type="button"
                    onClick={() => setDate(d.dateStr)}
                    className={`min-w-[74px] shrink-0 rounded-xl border py-2.5 px-3 text-center transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-teal-700 bg-teal-700 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-[11px] font-medium opacity-85">{d.dayName}</div>
                    <div className="my-0.5 text-base font-semibold tabular-nums">{d.dayNum}</div>
                    <div className="text-[11px] opacity-80">{d.monthName}</div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Time Slots */}
          <section className="card space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">5. Available time slots</h2>
              {slots.length > 0 && (
                <span className="rounded-md bg-teal-50 border border-teal-200/70 px-2 py-0.5 text-xs font-medium text-teal-800 tabular-nums">
                  {slots.length} available
                </span>
              )}
            </div>

            {!doctorId ? (
              <p className="py-4 text-center text-sm text-slate-500">Select a doctor above to view available time slots.</p>
            ) : slotsLoading ? (
              <div className="py-8 text-center space-y-2">
                <div className="w-6 h-6 border-2 border-teal-700 border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-xs text-slate-500">Checking doctor availability…</p>
              </div>
            ) : slots.length === 0 ? (
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-6 text-center space-y-3">
                <p className="text-sm font-medium text-slate-800">No time slots available on this date.</p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  The doctor may be fully booked or off on this date. Choose another date above.
                </p>
                {selectedDoctor?.nextAvailableSlot ? (
                  <button
                    type="button"
                    onClick={() => {
                      const slot = selectedDoctor.nextAvailableSlot;
                      pendingSlotIdRef.current = slot.id;
                      if (slot.mode) setMode(slot.mode);
                      const slotDate = new Date(slot.start);
                      const dateStr = `${slotDate.getFullYear()}-${String(slotDate.getMonth() + 1).padStart(2, '0')}-${String(slotDate.getDate()).padStart(2, '0')}`;
                      setDate(dateStr);
                      setSlotId(slot.id);
                    }}
                    className="btn-primary text-xs"
                  >
                    Jump to next available slot
                  </button>
                ) : nextDays[1] ? (
                  <button
                    type="button"
                    onClick={() => setDate(nextDays[1].dateStr)}
                    className="btn-secondary text-xs"
                  >
                    Check tomorrow&apos;s availability
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="space-y-4">
                {[
                  { key: 'morning', icon: 'sunrise', label: 'Morning (8:00 AM – 12:00 PM)', list: categorizedSlots.morning },
                  { key: 'afternoon', icon: 'sun', label: 'Afternoon (12:00 PM – 5:00 PM)', list: categorizedSlots.afternoon },
                  { key: 'evening', icon: 'moon', label: 'Evening (5:00 PM – 9:00 PM)', list: categorizedSlots.evening },
                ].map(
                  (section) =>
                    section.list.length > 0 && (
                      <div key={section.key} className="space-y-2">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                          <PatientIcon name={section.icon} className="h-3.5 w-3.5 text-slate-400" />
                          <span>{section.label}</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {section.list.map((s) => {
                            const isSelected = slotId === s.id;
                            return (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() => setSlotId(s.id)}
                                className={`rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
                                  isSelected
                                    ? 'border-teal-700 bg-teal-700 text-white'
                                    : 'border-slate-200 bg-white text-slate-800 hover:border-teal-600'
                                }`}
                              >
                                {new Date(s.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )
                )}
              </div>
            )}
          </section>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div>
              {selectedDoctor && selectedSlot && (
                <p className="text-sm text-slate-600 tabular-nums">
                  Selected: <strong className="font-semibold text-slate-900">{selectedDoctor.name}</strong> at{' '}
                  <strong className="font-semibold text-teal-700">
                    {new Date(selectedSlot.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </strong>
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={!step1Complete}
              onClick={() => setStep(2)}
              className="btn-primary px-6 py-2.5 self-end sm:self-auto"
            >
              <span>Continue to symptoms</span>
              <PatientIcon name="arrowRight" className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: SYMPTOMS & DOCUMENTS */}
      {step === 2 && (
        <div className="space-y-5">
          <div className="card space-y-5">
            <div className="space-y-2.5">
              <label className="label">Common reasons for visit (optional)</label>
              <div className="flex flex-wrap gap-2">
                {QUICK_SYMPTOM_TAGS.map((t) => {
                  const isSelected = category === t.category;
                  return (
                    <button
                      key={t.label}
                      type="button"
                      onClick={() => setCategory(isSelected ? '' : t.category)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="label" htmlFor="booking-category">Visit category</label>
              <input
                id="booking-category"
                className="input"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. Fever, Skin rash, General checkup"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="label !mb-0" htmlFor="booking-symptoms">Describe your symptoms *</label>
                <span className="text-xs text-slate-400 tabular-nums">{symptoms.length}/500</span>
              </div>
              <textarea
                id="booking-symptoms"
                className="input"
                rows={4}
                maxLength={500}
                value={symptoms}
                onChange={(e) => setSymptoms(e.target.value)}
                placeholder="Describe symptoms, when they started, severity, and any current medications..."
              />
            </div>

            <div>
              <label className="label">Attach medical reports or scans (optional, max 4 MB)</label>
              <div className="relative rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-6 text-center hover:border-teal-500 hover:bg-teal-50/25 transition-colors">
                <input
                  type="file"
                  onChange={onFileChange}
                  accept=".pdf,.png,.jpg,.jpeg"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
                <div className="space-y-1.5">
                  <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500">
                    <PatientIcon name="upload" className="h-4 w-4" />
                  </div>
                  <div className="text-sm font-medium text-slate-800">
                    {file ? (
                      <span className="text-teal-700">
                        Attached: {file.name} ({(file.size / 1024).toFixed(0)} KB)
                      </span>
                    ) : (
                      'Click or drag a PDF, JPG, or PNG file'
                    )}
                  </div>
                  <p className="text-xs text-slate-500">PDF, PNG, or JPG up to 4 MB</p>
                </div>
              </div>
              {fileError && <p className="mt-1.5 text-xs font-medium text-rose-600">{fileError}</p>}
            </div>

            {libraryReports.length > 0 && (
              <div className="space-y-2.5 border-t border-slate-100 pt-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <label className="label !mb-0">
                      Or share from {activePatient.name}&apos;s report library
                    </label>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Reuse existing reports without uploading again. Only checked reports are shared with this doctor.
                    </p>
                  </div>
                  {selectedReportIds.length > 0 && (
                    <span className="rounded-md bg-teal-50 border border-teal-200/70 px-2 py-0.5 text-xs font-medium text-teal-800 shrink-0 tabular-nums">
                      {selectedReportIds.length} selected
                    </span>
                  )}
                </div>

                <div className="grid sm:grid-cols-2 gap-2">
                  {libraryReports.map((report) => {
                    const checked = selectedReportIds.includes(report.id);
                    return (
                      <label
                        key={report.id}
                        className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'border-teal-600 bg-teal-50/40'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelectedReport(report.id)}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                        />
                        <div className="min-w-0 flex-1">
                          <span className="block truncate font-semibold text-slate-900">{report.title}</span>
                          <span className="block text-[11px] text-slate-500 tabular-nums">
                            {report.category}
                            {report.docDate ? ` · ${new Date(report.docDate).toLocaleDateString()}` : ''}
                          </span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
            <button type="button" onClick={() => setStep(1)} className="btn-secondary w-full sm:w-auto">
              <PatientIcon name="arrowLeft" className="h-4 w-4" />
              <span>Back</span>
            </button>
            <button
              type="button"
              disabled={!step2Complete || !!fileError}
              onClick={() => setStep(3)}
              className="btn-primary w-full sm:w-auto px-5 sm:px-6"
            >
              <span>{paymentPaused ? 'Review & confirm' : 'Review & checkout'}</span>
              <PatientIcon name="arrowRight" className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: REVIEW & CHECKOUT */}
      {step === 3 && (
        <div className="space-y-5">
          <section className="card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <h2 className="text-base font-semibold text-slate-900">Appointment summary</h2>
              <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700">
                <PatientIcon name={mode === 'VIDEO' ? 'video' : 'clinic'} className="h-3.5 w-3.5 text-teal-700" />
                <span>{mode === 'VIDEO' ? 'Video consultation' : 'In-clinic visit'}</span>
              </span>
            </div>

            <div className="grid sm:grid-cols-2 gap-3.5 text-sm">
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-1 min-w-0">
                <div className="text-xs text-slate-500">Specialist</div>
                <div className="font-semibold text-slate-900 break-words">{(checkoutAttempt?.doctor || selectedDoctor)?.name}</div>
                <div className="text-xs font-medium text-teal-700">{(checkoutAttempt?.doctor || selectedDoctor)?.speciality}</div>
                <div className="text-xs text-slate-500">
                  Reg. {(checkoutAttempt?.doctor || selectedDoctor)?.registrationNo || 'Verified'}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-1 min-w-0">
                <div className="text-xs text-slate-500">Schedule</div>
                <div className="font-semibold text-slate-900 tabular-nums">
                  {(checkoutAttempt?.slot || selectedSlot) &&
                    new Date((checkoutAttempt?.slot || selectedSlot).start).toLocaleDateString('en-US', {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                </div>
                <div className="text-xs font-semibold text-teal-700 tabular-nums">
                  {(checkoutAttempt?.slot || selectedSlot) &&
                    new Date((checkoutAttempt?.slot || selectedSlot).start).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                </div>
                <div className="text-xs text-slate-500 break-words">
                  Patient: {(checkoutAttempt?.patient || activePatient)?.name || 'Patient'}
                </div>
              </div>
            </div>

            {symptoms && (
              <div className="rounded-lg border border-slate-200/70 bg-slate-50/60 p-3.5 text-xs text-slate-700 break-words">
                <span className="font-semibold text-slate-900">Symptoms: </span>
                <span>{symptoms}</span>
              </div>
            )}

            {(file || selectedReportIds.length > 0) && (
              <div className="rounded-lg border border-slate-200/70 bg-slate-50/60 p-3.5 text-xs text-slate-700 space-y-1">
                <span className="font-semibold text-slate-900 block">Reports to share with this visit:</span>
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {file && (
                    <span className="max-w-full truncate rounded bg-white border border-slate-200 px-2 py-0.5 font-medium text-slate-800">
                      {file.name} (new upload)
                    </span>
                  )}
                  {selectedReportIds.map((rid) => {
                    const rep = libraryReports.find((r) => r.id === rid);
                    return rep ? (
                      <span key={rid} className="max-w-full truncate rounded bg-teal-50 border border-teal-200/70 px-2 py-0.5 font-medium text-teal-900">
                        {rep.title} (from library)
                      </span>
                    ) : null;
                  })}
                </div>
              </div>
            )}
          </section>

          {!paymentPaused && (
          <fieldset disabled={busy || Boolean(checkoutAttempt)} className="card space-y-4">
            <legend className="text-sm font-semibold text-slate-900">Promo code</legend>

            <div className="flex gap-2">
              <input
                className="input min-w-0 flex-1 uppercase font-medium tracking-wide"
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                placeholder="Enter promo code"
              />
              {appliedPromo ? (
                <button type="button" onClick={handleRemovePromo} className="btn-secondary text-xs shrink-0">
                  Remove
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleApplyPromo()}
                  disabled={!promoCode.trim()}
                  className="btn-secondary text-xs shrink-0"
                >
                  Apply
                </button>
              )}
            </div>

            {promoState === 'valid' && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-200 bg-teal-50/70 px-3.5 py-2 text-xs font-medium text-teal-800">
                <span>Promo &apos;{appliedPromo}&apos; applied</span>
                <span className="tabular-nums">Saved ₹{Number(feeInfo?.discountAmount || 0).toFixed(0)}</span>
              </div>
            )}
            {promoState === 'invalid' && (
              <p className="text-xs text-rose-600">This promo code is invalid or not applicable.</p>
            )}
            {promoState === 'expired' && (
              <p className="text-xs text-rose-600">This promo code has expired.</p>
            )}

            <div className="border-t border-slate-100 pt-3 space-y-2">
              <span className="text-xs text-slate-500">Available offers</span>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {SUGGESTED_PROMOS.map((sp) => (
                  <div
                    key={sp.code}
                    className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50/60 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 tracking-wide truncate">{sp.code}</div>
                      <div className="text-[11px] text-slate-500">{sp.desc}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleApplyPromo(sp.code)}
                      className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer shrink-0"
                    >
                      Apply
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </fieldset>
          )}

          {checkoutQuote && (
            <section className="card space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  {paymentPaused ? 'Booking & fee details' : 'Payment summary'}
                </h3>
                {paymentPaused && (
                  <span className="inline-flex items-center rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700">
                    Online payment paused
                  </span>
                )}
              </div>

              {paymentPaused && (
                <div className="rounded-lg border border-sky-200/80 bg-sky-50/70 px-3.5 py-2.5 text-xs text-sky-900">
                  Online payment is temporarily paused. Your appointment will be confirmed immediately with <strong>₹0</strong> charged online.
                </div>
              )}

              <div className="space-y-2 text-sm text-slate-600 tabular-nums">
                <div className="flex justify-between">
                  <span>Consultation fee</span>
                  <span className="font-medium text-slate-900">₹{Number(checkoutQuote.fee || 0).toFixed(2)}</span>
                </div>
                {!paymentPaused && checkoutQuote.discountAmount > 0 && (
                  <div className="flex justify-between text-teal-700 font-medium">
                    <span>Promo discount ({appliedPromo})</span>
                    <span>− ₹{Number(checkoutQuote.discountAmount).toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between text-xs text-slate-500">
                  <span>Platform fee</span>
                  <span className="font-medium text-teal-700">Free</span>
                </div>
                <div className="flex justify-between border-t border-slate-100 pt-2.5 text-base font-semibold text-slate-900">
                  <span>{paymentPaused ? 'Payable online now' : 'Total payable'}</span>
                  <span className="text-teal-800">₹{Number(paymentPaused ? 0 : (checkoutQuote.finalAmount || 0)).toFixed(2)}</span>
                </div>
              </div>
            </section>
          )}

          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() => setStep(2)}
                disabled={busy || Boolean(checkoutAttempt)}
                className="btn-secondary sm:w-36"
              >
                <PatientIcon name="arrowLeft" className="h-4 w-4" />
                <span>Back</span>
              </button>
              <button
                type="button"
                disabled={!canBook}
                onClick={submitBooking}
                className="btn-primary flex-1 py-2.5"
              >
                {busy ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Confirming appointment…</span>
                  </>
                ) : (
                  <>
                    <PatientIcon name={paymentPaused ? 'check' : 'lock'} className="h-4 w-4" />
                    <span>
                      {checkoutAttempt?.paymentDetails
                        ? 'Check payment status'
                        : checkoutAttempt
                        ? 'Resume payment'
                        : 'Confirm & book appointment'}
                    </span>
                  </>
                )}
              </button>
            </div>

            <p className="flex items-center justify-center gap-1.5 text-xs text-slate-400">
              <PatientIcon name="shield" className="h-3.5 w-3.5" />
              <span>
                {paymentPaused
                  ? 'Instant appointment confirmation · Online payment temporarily paused'
                  : 'Encrypted & private teleconsultation checkout'}
              </span>
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
