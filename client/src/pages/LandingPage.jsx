import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/client';
import { AnimatePresence, motion } from '../components/motion';
import { useAuth } from '../context/AuthContext';
import TuskMedWordmark from '../components/TuskMedWordmark';

const FALLBACK_SPECIALITIES = [
  { id: 'spec-gm', name: 'General Medicine' },
  { id: 'spec-cardio', name: 'Cardiology' },
  { id: 'spec-derm', name: 'Dermatology' },
  { id: 'spec-peds', name: 'Pediatrics' },
  { id: 'spec-ortho', name: 'Orthopedics' },
  { id: 'spec-gyn', name: 'Gynecology' },
];

const FALLBACK_DOCTORS = [
  {
    id: 'doc-1',
    name: 'Dr. Priya Sharma',
    speciality: 'General Medicine',
    experienceYrs: 12,
    rating: 4.9,
    fee: 499,
    languages: ['English', 'Hindi'],
    registrationNo: 'MCI-48219',
  },
  {
    id: 'doc-2',
    name: 'Dr. Rajesh Menon',
    speciality: 'Cardiology',
    experienceYrs: 16,
    rating: 4.9,
    fee: 799,
    languages: ['English', 'Hindi', 'Malayalam'],
    registrationNo: 'MCI-31904',
  },
  {
    id: 'doc-3',
    name: 'Dr. Ananya Kulkarni',
    speciality: 'Dermatology',
    experienceYrs: 9,
    rating: 4.8,
    fee: 599,
    languages: ['English', 'Hindi', 'Marathi'],
    registrationNo: 'MCI-59102',
  },
];

const SPECIALITY_META = {
  'General Medicine': {
    subtitle: 'Family & Primary Care',
    treats: 'Fever, viral flu, blood pressure, diabetes, thyroid & infections',
  },
  Cardiology: {
    subtitle: 'Heart & Blood Pressure',
    treats: 'Hypertension, chest discomfort, cholesterol & ECG evaluation',
  },
  Dermatology: {
    subtitle: 'Skin, Hair & Allergies',
    treats: 'Acne, skin rashes, eczema, fungal infections & hair fall',
  },
  Pediatrics: {
    subtitle: 'Child & Infant Health',
    treats: 'Childhood fever, cough, nutrition, growth & immunization guidance',
  },
  Orthopedics: {
    subtitle: 'Bones, Joints & Spine',
    treats: 'Back pain, knee pain, arthritis, sprains & sports injuries',
  },
  Gynecology: {
    subtitle: 'Women’s Health',
    treats: 'PCOS, menstrual health, prenatal advice & hormonal care',
  },
};

const COMMON_CONCERNS = [
  {
    label: 'Fever, cold or throat pain',
    speciality: 'General Medicine',
    prompt: 'I have had a fever, sore throat, and body ache for the past 2 days and need medical advice.',
  },
  {
    label: 'Skin rash, acne or hair fall',
    speciality: 'Dermatology',
    prompt: 'I noticed an itchy skin rash recently and would like a dermatologist consultation.',
  },
  {
    label: 'Stomach pain or acidity',
    speciality: 'General Medicine',
    prompt: 'Experiencing frequent acidity, bloating, and stomach discomfort after meals.',
  },
  {
    label: 'Blood pressure or sugar review',
    speciality: 'Cardiology',
    prompt: 'Need to review my recent blood pressure / blood sugar readings and current medications.',
  },
  {
    label: 'Child fever, cough or diet',
    speciality: 'Pediatrics',
    prompt: 'Looking for a pediatric consultation for my child’s cough, fever, and nutrition.',
  },
  {
    label: 'Back, knee or joint stiffness',
    speciality: 'Orthopedics',
    prompt: 'Persistent lower back and knee pain while walking or sitting for long hours.',
  },
];

const FOCUS_AREAS = [
  {
    title: 'Chronic diseases & long-term care',
    desc: 'Consistent follow-ups, prescription reviews, and daily vitals tracking for diabetes, hypertension, and thyroid care.',
  },
  {
    title: 'Complex multi-system health problems',
    desc: 'Direct consultations with senior specialists who review your complete diagnostic history instead of isolated symptoms.',
  },
  {
    title: 'Metabolic & lifestyle disorders',
    desc: 'Practical, evidence-based medical care combining targeted medication with sustainable dietary and lifestyle guidance.',
  },
  {
    title: 'Preventive health & second opinions',
    desc: 'Unbiased, unhurried specialist reviews of lab reports, surgical recommendations, and ongoing treatment plans.',
  },
];

export default function LandingPage() {
  const navigate = useNavigate();
  const { account } = useAuth();

  // Live API Data State
  const [specialities, setSpecialities] = useState(FALLBACK_SPECIALITIES);
  const [doctors, setDoctors] = useState(FALLBACK_DOCTORS);
  const [loadingDoctors, setLoadingDoctors] = useState(true);
  const [activeSpecId, setActiveSpecId] = useState('');
  const [doctorSearch, setDoctorSearch] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);

  // Symptom Query State
  const [queryText, setQueryText] = useState('');
  const [selectedConcern, setSelectedConcern] = useState(COMMON_CONCERNS[0]);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const isAuthenticated = Boolean(account && account.acceptedPolicy);

  // Fetch live specialities from backend
  useEffect(() => {
    let mounted = true;
    api
      .get('/specialities')
      .then((res) => {
        if (mounted && res.data?.specialities?.length > 0) {
          setSpecialities(res.data.specialities);
        }
      })
      .catch(() => {
        // keep fallback specialities if server is offline
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Fetch live doctors from backend based on filters
  useEffect(() => {
    let mounted = true;
    setLoadingDoctors(true);
    api
      .get('/doctors', {
        params: {
          specialityId: activeSpecId || undefined,
          q: doctorSearch.trim() || undefined,
          availableOnly: availableOnly || undefined,
        },
      })
      .then((res) => {
        if (mounted && Array.isArray(res.data?.doctors)) {
          setDoctors(res.data.doctors);
        }
      })
      .catch(() => {
        // fallback if server is offline
      })
      .finally(() => {
        if (mounted) setLoadingDoctors(false);
      });
    return () => {
      mounted = false;
    };
  }, [activeSpecId, doctorSearch, availableOnly]);

  const goToLoginOrApp = () => {
    setMobileNavOpen(false);
    if (isAuthenticated) {
      if (account.role === 'DOCTOR') return navigate('/doctor');
      if (account.role === 'ADMIN') return navigate('/admin');
      return navigate('/patient');
    }
    return navigate('/login');
  };

  const goToPatientRoute = (path) => {
    setMobileNavOpen(false);
    if (isAuthenticated) {
      if (account.role === 'DOCTOR') return navigate('/doctor');
      if (account.role === 'ADMIN') return navigate('/admin');
      return navigate(path);
    }
    return navigate('/login');
  };

  const handleBookDoctor = (doc) => {
    setMobileNavOpen(false);
    if (isAuthenticated && account.role === 'PATIENT') {
      const url = `/patient/book?doctorId=${encodeURIComponent(doc.id)}${
        doc.specialityId ? `&specialityId=${encodeURIComponent(doc.specialityId)}` : ''
      }`;
      return navigate(url, { state: { doctorId: doc.id, specialityId: doc.specialityId } });
    }
    return goToLoginOrApp();
  };

  const handleBookSpeciality = (spec) => {
    setMobileNavOpen(false);
    const specName = typeof spec === 'string' ? spec : spec?.name;
    const specId = typeof spec === 'object' ? spec?.id : undefined;
    if (isAuthenticated && account.role === 'PATIENT') {
      if (specId && !String(specId).startsWith('spec-')) {
        return navigate(`/patient/doctors?specialityId=${encodeURIComponent(specId)}`);
      }
      return navigate(`/patient/doctors?speciality=${encodeURIComponent(specName || '')}`);
    }
    return goToLoginOrApp();
  };

  const handleQuerySubmit = (e) => {
    if (e) e.preventDefault();
    if (queryText.trim()) {
      try {
        sessionStorage.setItem('tuskmed_draft_query', queryText.trim());
      } catch {
        // ignore storage errors
      }
    }
    if (isAuthenticated) {
      if (account.role === 'DOCTOR') return navigate('/doctor');
      if (account.role === 'ADMIN') return navigate('/admin');
      return navigate('/patient/post-query');
    }
    return navigate('/login');
  };

  const scrollToSection = (id) => {
    setMobileNavOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 font-sans overflow-x-clip">
      {/* 1. CLEAN TOP NAVIGATION BAR */}
      <header className="sticky top-0 z-50 bg-white/95 backdrop-blur border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-2 sm:gap-4">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center focus:outline-none cursor-pointer shrink-0"
          >
            <TuskMedWordmark className="h-7 sm:h-11 w-auto" primaryColor="#0F172A" accentColor="#059669" />
          </button>

          <nav className="hidden lg:flex items-center gap-7 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => scrollToSection('doctors-directory')}
              className="hover:text-emerald-700 transition-colors cursor-pointer"
            >
              Doctors &amp; Slots
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('specialities')}
              className="hover:text-emerald-700 transition-colors cursor-pointer"
            >
              Departments
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('post-query')}
              className="hover:text-emerald-700 transition-colors cursor-pointer"
            >
              Post a Query
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('how-it-works')}
              className="hover:text-emerald-700 transition-colors cursor-pointer"
            >
              How It Works
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('what-we-do')}
              className="hover:text-emerald-700 transition-colors cursor-pointer"
            >
              What We Do
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('our-focus')}
              className="hover:text-emerald-700 transition-colors cursor-pointer"
            >
              Our Focus
            </button>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => goToPatientRoute('/patient/book')}
              className="hidden sm:inline-flex btn-secondary !py-2.5 !px-4 text-xs sm:text-sm font-semibold whitespace-nowrap"
            >
              Book Appointment
            </button>
            <button
              type="button"
              onClick={goToLoginOrApp}
              className="btn-primary !py-2 !px-3 sm:!py-2.5 sm:!px-5 text-xs sm:text-sm font-semibold whitespace-nowrap"
            >
              <span className="sm:hidden">{isAuthenticated ? 'Dashboard' : 'Sign In'}</span>
              <span className="hidden sm:inline">{isAuthenticated ? 'Open Dashboard' : 'Sign In / Register'}</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
              aria-label="Toggle Menu"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="w-5 h-5">
                {mobileNavOpen ? <path d="M18 6 6 18M6 6l12 12" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
              </svg>
            </button>
          </div>
        </div>

        <AnimatePresence>
          {mobileNavOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="lg:hidden bg-white border-b border-slate-200 px-4 py-3 space-y-1 max-h-[calc(100dvh-4rem)] overflow-y-auto"
            >
              {[
                { id: 'doctors-directory', label: 'Find a Doctor & Book' },
                { id: 'specialities', label: 'Clinical Departments' },
                { id: 'post-query', label: 'Post a Health Query' },
                { id: 'how-it-works', label: 'How It Works & Patient Tools' },
                { id: 'what-we-do', label: 'What We Do' },
                { id: 'our-focus', label: 'Our Focus' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  {item.label}
                </button>
              ))}
              <div className="sm:hidden pt-2 mt-1 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => goToPatientRoute('/patient/book')}
                  className="w-full btn-primary !py-2.5 text-sm font-semibold"
                >
                  Book Appointment
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* 2. HERO SECTION — DISTINCT EDITORIAL SPLIT WITH QUICK CARE FINDER */}
      <section className="bg-white border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* Left 7 Columns: Core Brand Message + Direct Actions */}
            <div className="lg:col-span-7 space-y-5 sm:space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-emerald-50 text-emerald-800 text-xs font-semibold border border-emerald-200/80">
                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-600" />
                <span>Verified Specialist Video &amp; In-Clinic Consultations</span>
              </div>

              <h1 className="text-3xl sm:text-5xl font-bold text-slate-900 font-display leading-[1.14] tracking-tight">
                Healthcare was never meant to be confusing.
              </h1>

              <p className="text-sm sm:text-lg text-slate-600 leading-relaxed max-w-2xl">
                It was meant to be guided by trust, free of noise. Consult verified specialist doctors face-to-face from home, receive your signed digital prescription immediately, and manage your whole family&apos;s care under one account.
              </p>

              {/* Two Clear Primary Actions */}
              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => scrollToSection('doctors-directory')}
                  className="btn-primary w-full sm:w-auto !px-5 sm:!px-6 !py-3.5 text-sm sm:text-base font-semibold"
                >
                  Choose a Doctor &amp; Book
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('post-query')}
                  className="btn-secondary w-full sm:w-auto !px-5 sm:!px-6 !py-3.5 text-sm sm:text-base font-semibold"
                >
                  Not sure who to see? Post a Query
                </button>
              </div>

              {/* Practical Patient Highlights */}
              <div className="grid grid-cols-3 gap-2.5 sm:gap-4 pt-4 border-t border-slate-100 max-w-xl">
                <div>
                  <div className="text-sm sm:text-xl font-bold text-slate-900 font-display">Verified MD/MS</div>
                  <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5">Experienced specialists</div>
                </div>
                <div>
                  <div className="text-sm sm:text-xl font-bold text-slate-900 font-display">Instant ℞ Slip</div>
                  <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5">A4 printable prescription</div>
                </div>
                <div>
                  <div className="text-sm sm:text-xl font-bold text-slate-900 font-display">Family Profiles</div>
                  <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5">Parents, spouse &amp; kids</div>
                </div>
              </div>
            </div>

            {/* Right 5 Columns: Quick Symptom & Department Triage Card */}
            <div className="lg:col-span-5">
              <div className="bg-[#F8FAFC] rounded-2xl border border-slate-200/90 p-5 sm:p-6 space-y-4 shadow-sm">
                <div className="space-y-1">
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">
                    What do you need help with today?
                  </h2>
                  <p className="text-xs text-slate-500">
                    Describe your symptoms or tap a concern below to get matched with the right specialist.
                  </p>
                </div>

                <form onSubmit={handleQuerySubmit} className="space-y-3">
                  <textarea
                    rows={3}
                    value={queryText}
                    onChange={(e) => setQueryText(e.target.value)}
                    placeholder="Example: Fever and sore throat since 2 days, or need to review blood pressure reports..."
                    className="input bg-white text-sm"
                  />
                  <button type="submit" className="btn-primary w-full !py-2.5 text-sm font-semibold">
                    Find Matching Specialist &rarr;
                  </button>
                </form>

                <div className="space-y-2 pt-1">
                  <div className="text-xs font-medium text-slate-500">Common reasons patients visit:</div>
                  <div className="flex flex-wrap gap-1.5">
                    {COMMON_CONCERNS.map((c) => (
                      <button
                        key={c.label}
                        type="button"
                        onClick={() => {
                          setQueryText(c.prompt);
                          setSelectedConcern(c);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 border border-slate-200 hover:border-emerald-300 text-xs font-medium transition-colors cursor-pointer"
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. LIVE DOCTORS DIRECTORY FETCHED FROM BACKEND (#doctors-directory) */}
      <section id="doctors-directory" className="py-14 sm:py-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                Live Doctor Directory
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 font-display mt-1">
                Book an appointment with our specialists
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Filter by department or search by doctor name to book a video consultation or in-clinic visit.
              </p>
            </div>

            {/* Search & Availability Controls */}
            <div className="w-full md:w-auto flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
              <input
                type="text"
                value={doctorSearch}
                onChange={(e) => setDoctorSearch(e.target.value)}
                placeholder="Search doctor name..."
                className="input w-full sm:w-64 !py-2 text-xs sm:text-sm bg-white"
              />
              <label className="inline-flex items-center gap-2 text-xs sm:text-sm text-slate-700 bg-white border border-slate-200 rounded-xl px-3.5 py-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={availableOnly}
                  onChange={(e) => setAvailableOnly(e.target.checked)}
                  className="accent-emerald-600"
                />
                <span>Available slots only</span>
              </label>
            </div>
          </div>

          {/* Live Speciality Filter Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setActiveSpecId('')}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap border transition-colors cursor-pointer ${
                activeSpecId === ''
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              All Departments
            </button>
            {specialities.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveSpecId(String(s.id).startsWith('spec-') ? '' : s.id)}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap border transition-colors cursor-pointer ${
                  activeSpecId === s.id
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>

          {/* Doctors Cards Grid */}
          {loadingDoctors ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 animate-pulse">
                  <div className="h-5 bg-slate-200 rounded w-2/3" />
                  <div className="h-4 bg-slate-100 rounded w-1/2" />
                  <div className="h-12 bg-slate-100 rounded w-full" />
                  <div className="h-9 bg-slate-200 rounded-xl w-full" />
                </div>
              ))}
            </div>
          ) : doctors.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
              <p className="text-slate-600 text-sm">No doctors match your current filter.</p>
              <button
                type="button"
                onClick={() => {
                  setActiveSpecId('');
                  setDoctorSearch('');
                  setAvailableOnly(false);
                }}
                className="btn-secondary text-xs"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {doctors.slice(0, 6).map((d) => {
                const initials = (d.name || 'DR')
                  .replace(/^Dr\.?\s*/i, '')
                  .split(' ')
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((p) => p[0])
                  .join('')
                  .toUpperCase();

                return (
                  <div
                    key={d.id}
                    className="bg-white rounded-2xl border border-slate-200/90 hover:border-emerald-400 p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="h-12 w-12 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center font-bold text-sm shrink-0">
                            {initials}
                          </div>
                          <div>
                            <h3 className="font-bold text-slate-900 text-base leading-snug">{d.name}</h3>
                            <p className="text-xs font-semibold text-emerald-700">{d.speciality}</p>
                          </div>
                        </div>
                        {d.rating && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200/70 text-xs font-semibold shrink-0">
                            ★ {d.rating}
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-slate-600 space-y-1 bg-[#F8FAFC] p-3 rounded-xl border border-slate-100">
                        <div>
                          <span className="text-slate-400">Experience: </span>
                          <strong className="text-slate-700">{d.experienceYrs} years</strong>
                          {d.registrationNo ? ` · Reg. ${d.registrationNo}` : ''}
                        </div>
                        <div>
                          <span className="text-slate-400">Languages: </span>
                          <span className="text-slate-700">{(d.languages || []).join(', ') || 'English, Hindi'}</span>
                        </div>
                        <div>
                          <span className="text-slate-400">Next slot: </span>
                          <span className="text-emerald-700 font-medium">
                            {d.nextAvailableSlot
                              ? `${new Date(d.nextAvailableSlot.start).toLocaleString([], {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })} (${d.nextAvailableSlot.mode === 'VIDEO' ? 'Video' : 'In-Clinic'})`
                              : 'Check schedule on booking'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 flex items-center justify-between gap-3">
                      <div>
                        <span className="text-[11px] text-slate-400 block">Consultation Fee</span>
                        <span className="text-base font-bold text-slate-900">₹{Number(d.fee || 499).toFixed(0)}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleBookDoctor(d)}
                        className="btn-primary !py-2 !px-4 text-xs font-semibold"
                      >
                        Book Appointment &rarr;
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 4. CLINICAL DEPARTMENTS EXPLAINED IN PLAIN LANGUAGE (#specialities) */}
      <section id="specialities" className="py-14 sm:py-20 px-4 sm:px-6 lg:px-8 bg-white border-y border-slate-200/80">
        <div className="max-w-7xl mx-auto space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                Clinical Departments
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 font-display mt-1">
                Browse by medical speciality
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Each department is staffed by verified specialists for both video and in-clinic consultations.
              </p>
            </div>
            <button
              type="button"
              onClick={() => goToPatientRoute('/patient/doctors')}
              className="text-sm font-semibold text-emerald-700 hover:underline self-start sm:self-auto cursor-pointer"
            >
              See all departments &rarr;
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {specialities.map((s) => {
              const meta = SPECIALITY_META[s.name] || {
                subtitle: 'Specialist Care',
                treats: 'Comprehensive diagnosis, treatment planning, and follow-up consultations',
              };
              return (
                <div
                  key={s.id}
                  onClick={() => handleBookSpeciality(s)}
                  className="bg-[#F8FAFC] hover:bg-white rounded-2xl border border-slate-200/90 hover:border-emerald-400 p-5 transition-all cursor-pointer flex flex-col justify-between space-y-4 shadow-sm"
                >
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-emerald-700">{meta.subtitle}</div>
                    <h3 className="text-lg font-bold text-slate-900">{s.name}</h3>
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed pt-1">{meta.treats}</p>
                  </div>
                  <div className="pt-3 border-t border-slate-200/70 flex items-center justify-between text-xs font-semibold text-emerald-700">
                    <span>Consult {s.name} Doctors</span>
                    <span>&rarr;</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. POST A HEALTH QUERY (#post-query) */}
      <section id="post-query" className="py-14 sm:py-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto bg-white rounded-3xl border border-slate-200/90 p-6 sm:p-10 shadow-sm">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            <div className="lg:col-span-5 space-y-4">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                Post a Health Query
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 font-display leading-snug">
                Your health. At your fingertips.
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Not sure which doctor to book? Write down your symptoms in plain words and our symptom triage tool will recommend the right specialist department for you.
              </p>

              <div className="space-y-2 pt-2">
                <div className="text-xs font-semibold text-slate-500">Tap an example to auto-fill:</div>
                <div className="space-y-1.5">
                  {COMMON_CONCERNS.map((item) => {
                    const active = selectedConcern?.label === item.label;
                    return (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => {
                          setSelectedConcern(item);
                          setQueryText(item.prompt);
                        }}
                        className={`w-full text-left px-3.5 py-2 rounded-xl border text-xs sm:text-sm transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                          active
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold'
                            : 'bg-[#F8FAFC] border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span className="min-w-0">{item.label}</span>
                        <span className="text-xs text-emerald-700 shrink-0 text-right">{item.speciality}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              <form
                onSubmit={handleQuerySubmit}
                className="bg-[#F8FAFC] rounded-2xl border border-slate-200 p-5 sm:p-7 space-y-4"
              >
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <label className="text-sm font-bold text-slate-900">
                    Describe what you or your family member is experiencing
                  </label>
                  {selectedConcern && (
                    <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
                      Recommended: {selectedConcern.speciality}
                    </span>
                  )}
                </div>

                <textarea
                  rows={5}
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  placeholder="Write your symptoms, how many days you've had them, and any questions for the doctor..."
                  className="input bg-white text-sm leading-relaxed"
                />

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                  <span className="text-xs text-slate-500">
                    Your note is saved so you don&apos;t have to re-type it after signing in.
                  </span>
                  <button type="submit" className="btn-primary !px-6 !py-3 text-sm font-semibold shrink-0">
                    Match Specialist &amp; Continue &rarr;
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </section>

      {/* 6. HOW IT WORKS & COMPLETE PATIENT PORTAL FEATURES (#how-it-works) */}
      <section id="how-it-works" className="py-14 sm:py-20 px-4 sm:px-6 lg:px-8 bg-white border-t border-slate-200/80">
        <div className="max-w-7xl mx-auto space-y-12">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
              Simple &amp; Transparent
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 font-display mt-1">
              How your consultation works
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Every feature is built into your browser — no extra downloads or complicated setup.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                num: '1',
                title: 'Sign in & pick a family profile',
                desc: 'Log in with your mobile number via OTP. You can create separate profiles for yourself, your parents, spouse, or children.',
              },
              {
                num: '2',
                title: 'Book a video or clinic slot',
                desc: 'Choose a doctor, pick an open slot from the live 14-day schedule, and attach any symptoms or promo codes.',
              },
              {
                num: '3',
                title: 'Consult face-to-face on video',
                desc: 'Test your mic and camera in the pre-call check, then speak with your specialist over encrypted HD video and chat.',
              },
              {
                num: '4',
                title: 'Print your prescription (℞)',
                desc: 'Your signed digital prescription appears immediately in your account, ready for A4 printing or pharmacy use.',
              },
            ].map((step) => (
              <div key={step.num} className="bg-[#F8FAFC] rounded-2xl border border-slate-200/90 p-5 space-y-2.5">
                <div className="h-8 w-8 rounded-lg bg-emerald-600 text-white font-bold text-xs flex items-center justify-center">
                  {step.num}
                </div>
                <h3 className="font-bold text-slate-900 text-base">{step.title}</h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>

          {/* All Patient Portal Features Shortcuts */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
            {[
              {
                title: 'Appointments & Digital Prescriptions (℞)',
                desc: 'Join active video calls, review doctor diagnosis notes, and print official A4 prescriptions.',
                path: '/patient/past-records',
              },
              {
                title: 'Medical Documents Vault',
                desc: 'Upload lab test PDFs, blood reports, and scans before your appointment so your doctor can view them.',
                path: '/patient/upload-documents',
              },
              {
                title: 'Health & Vitals Logbook',
                desc: 'Track blood pressure, blood sugar, SpO2, heart rate, temperature, and weight over time.',
                path: '/patient/health-monitoring',
              },
              {
                title: 'Doctor Message Box',
                desc: 'Send follow-up messages to your doctor and receive direct video consultation join links.',
                path: '/patient/messages',
              },
              {
                title: 'Family & Dependent Profiles',
                desc: 'Register family members and switch active patient records in one click.',
                path: '/patient/change-patient',
              },
              {
                title: '24/7 Patient Help & Support Tickets',
                desc: 'Reach our support channels or raise a tracked assistance ticket for booking and billing help.',
                path: '/patient/support',
              },
            ].map((tool) => (
              <button
                key={tool.title}
                type="button"
                onClick={() => goToPatientRoute(tool.path)}
                className="text-left p-5 rounded-2xl bg-white hover:bg-emerald-50/40 border border-slate-200 hover:border-emerald-400 transition-all cursor-pointer flex flex-col justify-between space-y-3 shadow-sm"
              >
                <div className="space-y-1">
                  <div className="font-bold text-slate-900 text-sm sm:text-base">{tool.title}</div>
                  <p className="text-xs text-slate-500 leading-relaxed">{tool.desc}</p>
                </div>
                <div className="text-xs font-semibold text-emerald-700">Open feature &rarr;</div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 7. WHAT WE DO & OUR FOCUS (#what-we-do & #our-focus) */}
      <section id="what-we-do" className="py-14 sm:py-20 px-4 sm:px-6 lg:px-8 bg-slate-900 text-white">
        <div className="max-w-7xl mx-auto space-y-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            <div className="lg:col-span-5 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                What We Do
              </p>
              <h2 className="text-3xl sm:text-4xl font-bold font-display leading-tight">
                Built by doctors.
                <br />
                <span className="text-emerald-400">Designed for patients.</span>
              </h2>
            </div>

            <div className="lg:col-span-7 space-y-4 text-sm sm:text-base text-slate-300 leading-relaxed">
              <p>
                Modern healthcare systems are increasingly shaped by technology platforms built around{' '}
                <strong className="text-white">processes rather than patient needs.</strong> MediCore Solutions was created to change that. It is a specialist-led teleconsultation platform designed by doctors who understand the real gaps patients face while navigating complex health systems.
              </p>
              <p>
                Instead of blind referrals or fragmented opinions, MediCore Solutions connects patients directly with{' '}
                <strong className="text-white">verified specialists</strong> who can guide them toward the right care from the very beginning — regardless of geography.
              </p>
            </div>
          </div>

          <div id="our-focus" className="pt-10 border-t border-slate-800 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                  Our Promise to Every Patient
                </p>
                <h3 className="text-2xl sm:text-3xl font-bold text-white font-display mt-1">
                  The right specialist. No detours. No delays.
                </h3>
              </div>
              <button
                type="button"
                onClick={goToLoginOrApp}
                className="btn-primary self-start sm:self-auto text-xs sm:text-sm"
              >
                Book a Specialist Consultation &rarr;
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {FOCUS_AREAS.map((item) => (
                <div
                  key={item.title}
                  onClick={goToLoginOrApp}
                  className="p-5 sm:p-6 rounded-2xl bg-slate-800/70 hover:bg-slate-800 border border-slate-700/80 hover:border-emerald-500/60 transition-colors cursor-pointer space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-bold text-white text-base">{item.title}</h4>
                    <span className="text-emerald-400 text-xs font-semibold shrink-0 whitespace-nowrap">Consult &rarr;</span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 8. FOOTER */}
      <footer className="bg-slate-950 text-slate-400 py-12 px-4 sm:px-6 lg:px-8 border-t border-slate-800">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 pb-8 border-b border-slate-800/80">
          <div className="space-y-2">
            <TuskMedWordmark className="h-9 w-auto" primaryColor="#FFFFFF" accentColor="#10B981" />
            <p className="text-xs sm:text-sm text-slate-400 max-w-sm">
              Specialist-led teleconsultation guided by trust, clinical excellence, and patient-first care.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs sm:text-sm text-slate-300">
            <button type="button" onClick={() => scrollToSection('doctors-directory')} className="hover:text-white cursor-pointer">
              Doctors
            </button>
            <button type="button" onClick={() => scrollToSection('specialities')} className="hover:text-white cursor-pointer">
              Departments
            </button>
            <button type="button" onClick={() => scrollToSection('post-query')} className="hover:text-white cursor-pointer">
              Post a Query
            </button>
            <button type="button" onClick={() => scrollToSection('what-we-do')} className="hover:text-white cursor-pointer">
              What We Do
            </button>
            <button type="button" onClick={() => scrollToSection('our-focus')} className="hover:text-white cursor-pointer">
              Our Focus
            </button>
            <button type="button" onClick={goToLoginOrApp} className="text-emerald-400 hover:text-emerald-300 font-semibold cursor-pointer">
              {isAuthenticated ? 'Open Dashboard' : 'Login / Sign Up'}
            </button>
          </div>
        </div>

        <div className="max-w-7xl mx-auto pt-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <div>© {new Date().getFullYear()} MediCore Solutions. All rights reserved.</div>
          <div>Confidential Doctor-Patient Telemedicine Platform</div>
        </div>
      </footer>
    </div>
  );
}
