import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { apiErrorMessage } from '../api/client';
import { AnimatePresence, motion } from '../components/motion';
import { useAuth } from '../context/AuthContext';
import ArogyaDishaWordmark from '../components/ArogyaDishaWordmark';

const FALLBACK_SPECIALITIES = [
  { id: 'spec-gm', name: 'General Medicine' },
  { id: 'spec-cardio', name: 'Cardiology' },
  { id: 'spec-neuro', name: 'Neurology' },
  { id: 'spec-ortho', name: 'Orthopaedics' },
  { id: 'spec-peds', name: 'Paediatrics' },
  { id: 'spec-gyn', name: 'Gynaecology' },
  { id: 'spec-derm', name: 'Dermatology' },
  { id: 'spec-dent', name: 'Dentistry' },
  { id: 'spec-oph', name: 'Ophthalmology' },
  { id: 'spec-psych', name: 'Psychiatry & Mental Health' },
  { id: 'spec-pulm', name: 'Pulmonology' },
  { id: 'spec-endo', name: 'Endocrinology' },
];

const FALLBACK_DOCTORS = [
  {
    id: 'doc-1',
    name: 'Dr. Priya Sharma',
    speciality: 'General Medicine',
    experienceYrs: 12,
    rating: 4.9,
    fee: 499,
    city: 'Kolkata',
    languages: ['English', 'Hindi', 'Bengali'],
    registrationNo: 'MCI-48219',
  },
  {
    id: 'doc-2',
    name: 'Dr. Rajesh Menon',
    speciality: 'Cardiology',
    experienceYrs: 16,
    rating: 4.9,
    fee: 799,
    city: 'Bengaluru',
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
    city: 'Mumbai',
    languages: ['English', 'Hindi', 'Marathi'],
    registrationNo: 'MCI-59102',
  },
];

const HERO_SLIDE_INTERVAL_MS = 8000;

const HERO_SLIDES = [
  {
    id: 'specialist-care',
    image: '/hero-slides/slide-doctor.jpg',
    bgImage: '/hero-slides/slide-doctor.jpg',
    alt: 'Verified Indian specialist doctor consulting with a patient in a bright contemporary clinic',
    badge: 'Specialist Care',
    title: 'Consult Trusted Doctors Online & In-Clinic',
    subtitle: 'Connect with verified specialists across 12+ departments and receive instant digital prescriptions.',
    isIllustration: false,
  },
  {
    id: 'family-healthcare',
    image: '/hero-slides/slide-family.jpg',
    bgImage: '/hero-slides/slide-family.jpg',
    alt: 'Indian multi-generational family consulting a verified doctor online from home',
    badge: 'Family Healthcare',
    title: 'Connected Medical Support for Every Generation',
    subtitle: 'Manage appointments, vitals, and health records for parents, spouse, and children in one account.',
    isIllustration: false,
  },
  {
    id: 'connected-ecosystem',
    image: '/hero-slides/slide-ecosystem.svg',
    bgImage: '/hero-slides/bg-hospital-glass.svg',
    alt: 'ArogyaDisha connected healthcare ecosystem linking hospitals, diagnostics, pharmacy and emergency support',
    badge: 'Connected Ecosystem',
    title: 'Hospitals, Labs, Pharmacy & Emergency Care',
    subtitle: 'Discover nearby hospitals, diagnostic centres, pharmacies, and 24×7 healthcare assistance across India.',
    isIllustration: true,
  },
];

const HEALTHCARE_CATEGORIES = [
  'All Services',
  'Doctors',
  'Hospitals',
  'Clinics',
  'Diagnostics & Labs',
  'Pharmacies',
  'Ambulance',
  'Home Healthcare',
];

const COMING_SOON_ITEMS = [
  'Online Doctor Consultation',
  'Digital Health Records',
  'Emergency & Ambulance Assistance',
  'Diagnostic & Lab Services',
  'Medicine & Pharmacy Services',
  'Hospital & Clinic Network',
  'Health Insurance Assistance',
  'Home Healthcare Services',
  'Family Health Profiles',
  'ABHA & ABDM Integration',
  'AI-Assisted Health Information',
  'Blood Bank & Donor Network',
  'Multilingual Healthcare Support',
  'Preventive Healthcare & Wellness',
  'And many more...',
];

const SPECIALITY_DIRECTORY = [
  {
    name: 'General Medicine',
    desc: 'Primary healthcare, diagnosis, treatment and routine health consultations.',
    cta: 'Consult General Physicians',
    icon: 'M4 4v5a4 4 0 0 0 8 0V4M8 13v3a4 4 0 0 0 8 0v-2m0 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z',
  },
  {
    name: 'Cardiology',
    desc: 'Heart health, cardiovascular conditions and cardiac consultations.',
    cta: 'Consult Cardiologists',
    icon: 'M12 21s-7-4.5-9-9.5C1.5 7.5 4.5 4 8 4c2 0 3.5 1.2 4 2.5C12.5 5.2 14 4 16 4c3.5 0 6.5 3.5 5 7.5-2 5-9 9.5-9 9.5Z',
  },
  {
    name: 'Neurology',
    desc: 'Brain, spine, nerve disorders and neurological care.',
    cta: 'Consult Neurologists',
    icon: 'M12 3a6 6 0 0 0-6 6c0 2.2 1.2 4.1 3 5.2V17a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2v-2.8c1.8-1.1 3-3 3-5.2a6 6 0 0 0-6-6Z',
  },
  {
    name: 'Orthopaedics',
    desc: 'Bone, joint, muscle and musculoskeletal care.',
    cta: 'Consult Orthopaedic Specialists',
    icon: 'M12 4v16M7 8h10M7 16h10',
  },
  {
    name: 'Paediatrics',
    desc: 'Healthcare, growth and development support for children.',
    cta: 'Consult Paediatricians',
    icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-6 8a6 6 0 0 1 12 0',
  },
  {
    name: 'Gynaecology',
    desc: "Women's reproductive health, pregnancy and related care.",
    cta: 'Consult Gynaecologists',
    icon: 'M12 14a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0 0v7m-3-3h6',
  },
  {
    name: 'Dermatology',
    desc: 'Skin, hair and nail conditions and treatments.',
    cta: 'Consult Dermatologists',
    icon: 'M12 3c4 4 6 7 6 10a6 6 0 1 1-12 0c0-3 2-6 6-10Z',
  },
  {
    name: 'Dentistry',
    desc: 'Oral health, dental diagnosis and treatment.',
    cta: 'Consult Dentists',
    icon: 'M7 4c-2 0-3 2-3 4 0 4 2 11 4 11 1.5 0 2-3 4-3s2.5 3 4 3c2 0 4-7 4-11 0-2-1-4-3-4-2 0-3.5 1-5 1S9 4 7 4Z',
  },
  {
    name: 'Ophthalmology',
    desc: 'Eye examinations, vision care and eye-related treatments.',
    cta: 'Consult Eye Specialists',
    icon: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  },
  {
    name: 'Psychiatry & Mental Health',
    desc: 'Mental health consultations and professional support.',
    cta: 'Consult Mental Health Specialists',
    icon: 'M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10Zm-4-7c1 1.5 2.5 2 4 2s3-.5 4-2',
  },
  {
    name: 'Pulmonology',
    desc: 'Lung, respiratory and breathing-related conditions.',
    cta: 'Consult Pulmonologists',
    icon: 'M12 4v9M12 9c-2 0-6 1.5-6 6 0 2.5 1.5 4 3.5 4 1.5 0 2.5-1 2.5-3m0-7c2 0 6 1.5 6 6 0 2.5-1.5 4-3.5 4-1.5 0-2.5-1-2.5-3',
  },
  {
    name: 'Endocrinology',
    desc: 'Diabetes, thyroid and hormonal health management.',
    cta: 'Consult Endocrinologists',
    icon: 'M3 12h4l3-7 4 14 3-7h4',
  },
];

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
    label: 'Blood pressure or diabetes consultation',
    speciality: 'General Medicine / Cardiology',
    prompt: 'Need to review my recent blood pressure and blood sugar readings and current medications.',
  },
  {
    label: 'Child fever, cough or health concerns',
    speciality: 'Paediatrics',
    prompt: 'Looking for a paediatric consultation for my child’s cough, fever, and growth guidance.',
  },
  {
    label: 'Back pain, knee pain or joint stiffness',
    speciality: 'Orthopaedics',
    prompt: 'Persistent lower back and knee pain while walking or sitting for long hours.',
  },
  {
    label: 'Eye irritation or vision problems',
    speciality: 'Ophthalmology',
    prompt: 'Experiencing eye redness, dryness, and blurred vision while reading or using screens.',
  },
  {
    label: 'Toothache or dental problems',
    speciality: 'Dentistry',
    prompt: 'Having tooth sensitivity and gum pain for the last few days and need dental evaluation.',
  },
];

const HOW_IT_WORKS_STEPS = [
  {
    num: '01',
    title: 'Create Your Account',
    desc: 'Register using your mobile number and create your personal or family profile to access healthcare services.',
  },
  {
    num: '02',
    title: 'Explore Healthcare Services',
    desc: 'Find doctors, hospitals, clinics, diagnostic centres, pharmacies and other healthcare providers based on your requirements and location.',
  },
  {
    num: '03',
    title: 'Connect & Get Assistance',
    desc: 'Choose available services, request appointments or connect with relevant healthcare providers for consultations and support.',
  },
  {
    num: '04',
    title: 'Manage Your Healthcare',
    desc: 'Keep track of appointments, prescriptions, medical reports and family healthcare information through your account.',
  },
];

const HOW_IT_WORKS_EXTRA = [
  {
    title: 'Access Connected Healthcare Services',
    desc: 'Explore diagnostic testing, medicine services, ambulance assistance and home healthcare through participating partners.',
  },
  {
    title: 'Stay Connected',
    desc: 'Receive appointment updates, healthcare notifications and relevant follow-up information.',
  },
];

const ECOSYSTEM_FEATURES = [
  {
    group: 'care',
    title: 'Appointments & Digital Consultations',
    desc: 'Discover healthcare professionals, book appointments, explore online and in-clinic consultations, and access consultation details.',
    path: '/patient/book',
    live: true,
  },
  {
    group: 'care',
    title: 'Doctors & Medical Specialists',
    desc: 'Find doctors across medical specialities, explore professional profiles, check availability and connect with relevant healthcare providers.',
    path: '/patient/doctors',
    live: true,
  },
  {
    group: 'care',
    title: 'Personal Medical Records & Health Locker',
    desc: 'Organise prescriptions, medical reports, diagnostic results, scans and other important health documents in one secure digital space.',
    path: '/patient/upload-documents',
    live: true,
  },
  {
    group: 'care',
    title: 'Digital Prescriptions',
    desc: 'Access digital prescriptions issued by authorised doctors, including medication details, dosage instructions and follow-up recommendations.',
    path: '/patient/past-records',
    live: true,
  },
  {
    group: 'care',
    title: 'Health & Vitals Tracker',
    desc: 'Maintain records of blood pressure, blood sugar, SpO₂, heart rate, body temperature, weight and other health measurements.',
    path: '/patient/health-monitoring',
    live: true,
  },
  {
    group: 'care',
    title: 'Family & Dependent Health Profiles',
    desc: 'Create and manage profiles for yourself and your family members, including parents, spouse, children and dependents.',
    path: '/patient/change-patient',
    live: true,
  },
  {
    group: 'care',
    title: 'Doctor Communication & Follow-ups',
    desc: 'Stay connected with healthcare professionals through consultation-related messages, follow-up requests and appointment updates.',
    path: '/patient/messages',
    live: true,
  },
  {
    group: 'care',
    title: 'Patient Assistance & Support',
    desc: 'Access help with appointments, service discovery, account-related queries and healthcare coordination.',
    path: '/patient/messages',
    live: true,
  },
  {
    group: 'network',
    title: 'Hospitals, Clinics & Nursing Homes',
    desc: 'Discover hospitals, clinics, nursing homes and healthcare facilities based on your location and requirements.',
  },
  {
    group: 'network',
    title: 'Diagnostic & Laboratory Services',
    desc: 'Discover diagnostic centres, pathology laboratories, imaging facilities and available health testing services.',
  },
  {
    group: 'network',
    title: 'Pharmacy & Medicine Services',
    desc: 'Connect with participating pharmacies and explore medicine availability, prescription-based services and delivery options.',
  },
  {
    group: 'network',
    title: 'Emergency & Ambulance Assistance',
    desc: 'Find emergency healthcare contacts, nearby medical facilities and participating ambulance service providers.',
  },
  {
    group: 'network',
    title: 'Blood Bank & Donor Network',
    desc: 'Explore blood bank services and connect with participating blood donation networks.',
  },
  {
    group: 'network',
    title: 'Home Healthcare & Nursing Services',
    desc: 'Discover home nursing, elderly care, patient assistance and other at-home healthcare services.',
  },
  {
    group: 'network',
    title: 'Health Insurance & Assistance',
    desc: 'Explore health insurance information, participating insurance partners and healthcare-related assistance services.',
  },
  {
    group: 'digital',
    title: 'Smart Notifications & Reminders',
    desc: 'Receive appointment updates, consultation reminders, follow-up notifications and important healthcare alerts.',
  },
  {
    group: 'digital',
    title: 'ABHA & ABDM Integration',
    desc: "Support India's digital healthcare ecosystem through planned integration with the Ayushman Bharat Digital Mission, subject to applicable onboarding and approvals.",
  },
  {
    group: 'digital',
    title: 'Multilingual Healthcare Access',
    desc: 'Make healthcare information and platform services more accessible through support for multiple Indian languages.',
  },
  {
    group: 'digital',
    title: 'AI-Assisted Healthcare Information',
    desc: 'Explore technology-assisted health information, healthcare navigation and relevant service recommendations, without replacing professional medical advice.',
    path: '/patient/post-query',
    live: true,
  },
];

const ECOSYSTEM_TABS = [
  { key: 'care', label: 'Care & Records', count: 8 },
  { key: 'network', label: 'Healthcare Network', count: 7 },
  { key: 'digital', label: 'Smart & Digital', count: 4 },
  { key: 'all', label: 'All Services', count: 19 },
];

const COMMITMENT_CARDS = [
  {
    title: 'Doctor Consultation & Specialist Care',
    desc: 'Connect with healthcare professionals across medical specialities for general consultations, specialist advice and ongoing healthcare support.',
    cta: 'Explore Doctors',
    target: 'doctors-directory',
    icon: 'M4 4v5a4 4 0 0 0 8 0V4M8 13v3a4 4 0 0 0 8 0v-2m0 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z',
  },
  {
    title: 'Hospitals, Clinics & Healthcare Facilities',
    desc: 'Discover hospitals, clinics, nursing homes and healthcare facilities to help you find suitable care based on your needs and location.',
    cta: 'Explore Healthcare Facilities',
    category: 'Hospitals',
    icon: 'M3 21h18M5 21V7l7-4 7 4v14M9 21v-4h6v4M12 9v4m-2-2h4',
  },
  {
    title: 'Diagnostics, Pharmacy & Medical Support',
    desc: 'Explore diagnostic laboratories, medical testing, pharmacy services and other essential healthcare resources through participating partners.',
    cta: 'Explore Healthcare Services',
    category: 'Diagnostics & Labs',
    icon: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3',
  },
  {
    title: 'Preventive Care, Family Health & Wellness',
    desc: "Support your family's healthcare journey with health records, family profiles, preventive health information and ongoing wellness resources.",
    cta: 'Explore Family Healthcare',
    route: '/patient/change-patient',
    icon: 'M12 21s-7-4.5-9-9.5C1.5 7.5 4.5 4 8 4c2 0 3.5 1.2 4 2.5C12.5 5.2 14 4 16 4c3.5 0 6.5 3.5 5 7.5-2 5-9 9.5-9 9.5Z',
  },
];

const NAV_ITEMS = [
  {
    id: 'doctors-directory',
    label: 'Doctors & Services',
    mobileLabel: 'Live Healthcare Directory',
    desc: 'Doctors, hospitals, clinics & labs',
    icon: 'M4 4v5a4 4 0 0 0 8 0V4M8 13v3a4 4 0 0 0 8 0v-2m0 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z',
  },
  {
    id: 'specialities',
    label: 'Specialities',
    mobileLabel: 'Medical Specialities',
    desc: '12+ core clinical departments',
    icon: 'M4 13h6V4H4v9Zm0 7h6v-5H4v5Zm10 0h6V11h-6v9Zm0-16v5h6V4h-6Z',
  },
  {
    id: 'post-query',
    label: 'Post a Query',
    mobileLabel: 'Post a Health Query',
    desc: 'Describe symptoms to get guided',
    icon: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  },
  {
    id: 'how-it-works',
    label: 'How It Works',
    mobileLabel: 'How ArogyaDisha Works',
    desc: 'Simple, connected healthcare ecosystem',
    icon: 'M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10Zm-1-7 5-3-5-3v6Z',
  },
  {
    id: 'what-we-do',
    label: 'What We Do',
    mobileLabel: 'About ArogyaDisha',
    desc: 'Connecting healthcare, empowering patients',
    icon: 'M12 21s-7-4.5-9-9.5C1.5 7.5 4.5 4 8 4c2 0 3.5 1.2 4 2.5C12.5 5.2 14 4 16 4c3.5 0 6.5 3.5 5 7.5-2 5-9 9.5-9 9.5Z',
  },
  {
    id: 'our-focus',
    label: 'Our Commitment',
    mobileLabel: 'Our Commitment',
    desc: 'One connected healthcare ecosystem',
    icon: 'M12 2 3 7v6c0 5 4 8.5 9 9 5-.5 9-4 9-9V7l-9-5Z',
  },
];

const POLICY_COPY = {
  'Privacy Policy':
    'ArogyaDisha handles your personal health data, consultation records, and family profiles in strict confidence using encrypted storage and transport. Your health information is never sold to third parties.',
  'Terms & Conditions':
    'By registering and using ArogyaDisha, you agree to provide accurate health and contact details, use teleconsultations responsibly, and consult emergency services directly for life-threatening situations.',
  Disclaimer:
    'ArogyaDisha connects users with verified healthcare professionals and participating service providers. Symptom triage and AI-assisted guidance tools help navigate healthcare options and do not constitute a medical diagnosis or replace qualified clinical advice.',
  'Cookie Policy':
    'We use essential session cookies and secure authentication tokens to keep you signed in smoothly across mobile and desktop views without tracking your activity across unrelated websites.',
  'Cancellation & Refund Policy':
    'Appointments cancelled within the permitted window prior to the consultation slot are eligible for rescheduling or refund processing as per platform policy and participating provider terms.',
};

function SectionHeader({ eyebrow, title, description, align = 'left', dark = false, action = null }) {
  return (
    <div
      className={`flex flex-col ${
        align === 'center' ? 'items-center text-center mx-auto max-w-2xl' : 'sm:flex-row sm:items-end justify-between'
      } gap-4`}
    >
      <div className={align === 'center' ? 'space-y-2' : 'max-w-2xl space-y-1.5'}>
        <p className={`text-[11px] font-bold uppercase tracking-[0.14em] ${dark ? 'text-sky-300' : 'text-sky-700'}`}>
          {eyebrow}
        </p>
        <h2 className={`text-2xl sm:text-3xl lg:text-[34px] font-bold font-display leading-tight tracking-tight ${dark ? 'text-white' : 'text-slate-900'}`}>
          {title}
        </h2>
        {description && (
          <p className={`text-sm sm:text-[15px] leading-relaxed ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
            {description}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export default function LandingPage() {
  const navigate = useNavigate();
  const { account } = useAuth();

  // Live API Data State
  const [specialities, setSpecialities] = useState(FALLBACK_SPECIALITIES);
  const [doctors, setDoctors] = useState(FALLBACK_DOCTORS);
  const [loadingDoctors, setLoadingDoctors] = useState(true);
  const [activeCategory, setActiveCategory] = useState('All Services');
  const [activeSpecId, setActiveSpecId] = useState('');
  const [doctorSearch, setDoctorSearch] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('q') || '';
    } catch {
      return '';
    }
  });
  const [cityFilter, setCityFilter] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);

  // Clean Progressive-Disclosure States (keeps page calm & uncluttered)
  const [showAllComingSoon, setShowAllComingSoon] = useState(false);
  const [showAllSpecialities, setShowAllSpecialities] = useState(false);
  const [showAllDoctors, setShowAllDoctors] = useState(false);
  const [ecosystemTab, setEcosystemTab] = useState('care');

  // Symptom Query & UI States
  const [queryText, setQueryText] = useState('');
  const [selectedConcern, setSelectedConcern] = useState(COMMON_CONCERNS[0]);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [loginDropdownOpen, setLoginDropdownOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [activeSection, setActiveSection] = useState('');
  const [hoveredNav, setHoveredNav] = useState(null);
  const [profileDoctor, setProfileDoctor] = useState(null);
  const [activePolicy, setActivePolicy] = useState(null);
  const [heroSlideIndex, setHeroSlideIndex] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);
  const loginDropdownRef = useRef(null);

  // Auto-advance hero banner carousel every 8 seconds (pauses cleanly on hover/focus)
  useEffect(() => {
    if (heroPaused) return undefined;
    const timer = window.setInterval(() => {
      setHeroSlideIndex((prev) => (prev + 1) % HERO_SLIDES.length);
    }, HERO_SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [heroPaused, heroSlideIndex]);

  const activeHeroSlide = HERO_SLIDES[heroSlideIndex] || HERO_SLIDES[0];
  const handlePrevHeroSlide = () =>
    setHeroSlideIndex((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length);
  const handleNextHeroSlide = () =>
    setHeroSlideIndex((prev) => (prev + 1) % HERO_SLIDES.length);

  // Join ArogyaDisha Network Modal State & Category-Specific Metadata
  const PARTNER_CATEGORY_CONFIG = useMemo(
    () => ({
      Doctor: {
        nameLabel: 'Doctor Full Name *',
        namePlaceholder: 'e.g. Dr. Amit Verma',
        serviceLabel: 'Medical Speciality *',
        serviceOptions: SPECIALITY_DIRECTORY.map((s) => s.name),
        regLabel: 'NMC / State Medical Council Reg. No. *',
        regPlaceholder: 'e.g. MCI-48219 / WBMC-20411',
        showExperience: true,
      },
      'Hospital / Clinic': {
        nameLabel: 'Hospital / Clinic Name *',
        namePlaceholder: 'e.g. Sunrise Multi-Speciality Hospital',
        serviceLabel: 'Facility Type *',
        serviceOptions: [
          'Multi-Speciality Hospital',
          'Clinic / Polyclinic',
          'Nursing Home',
          'Maternity & Child Care',
          'Daycare Surgical Centre',
        ],
        regLabel: 'Clinical Establishment / NABH Reg. No. *',
        regPlaceholder: 'e.g. CEA-WB-2026-104',
        showExperience: false,
      },
      'Diagnostic Centre': {
        nameLabel: 'Diagnostic Centre / Lab Name *',
        namePlaceholder: 'e.g. Precision Diagnostics & Imaging',
        serviceLabel: 'Diagnostic Services *',
        serviceOptions: [
          'Full Pathology & Blood Tests',
          'Radiology & Imaging (X-Ray / MRI / CT)',
          'Pathology + Imaging Centre',
          'Home Sample Collection Lab',
        ],
        regLabel: 'NABL / Clinical Lab Reg. No. *',
        regPlaceholder: 'e.g. NABL-MC-3412',
        showExperience: false,
      },
      'Pharmacy Partner': {
        nameLabel: 'Pharmacy / Medical Store Name *',
        namePlaceholder: 'e.g. CarePlus Medicos',
        serviceLabel: 'Pharmacy Service Type *',
        serviceOptions: [
          'Retail Pharmacy & Home Delivery',
          '24×7 Emergency Pharmacy',
          'Hospital Pharmacy',
          'Generic & Chronic Care Medicines',
        ],
        regLabel: 'Drug License No. *',
        regPlaceholder: 'e.g. DL-20B-21B-4821',
        showExperience: false,
      },
      'Ambulance Partner': {
        nameLabel: 'Ambulance Service / Operator Name *',
        namePlaceholder: 'e.g. RapidCare Ambulance Services',
        serviceLabel: 'Ambulance Fleet Type *',
        serviceOptions: [
          '24×7 Emergency Multi-Fleet',
          'Basic Life Support (BLS)',
          'Advanced Life Support (ALS / ICU)',
          'Patient Transport Vehicle',
        ],
        regLabel: 'RTO / Ambulance Permit No. *',
        regPlaceholder: 'e.g. WB-02-AMB-8821',
        showExperience: false,
      },
      'Home Healthcare': {
        nameLabel: 'Home Healthcare Agency / Provider *',
        namePlaceholder: 'e.g. Arogya Home Nursing Care',
        serviceLabel: 'Primary Home Care Service *',
        serviceOptions: [
          'Home Nursing & Post-Op Care',
          'Elderly & Attendant Care',
          'Home Physiotherapy',
          'ICU Setup at Home',
        ],
        regLabel: 'Agency Registration / License No. *',
        regPlaceholder: 'e.g. HHC-REG-9021',
        showExperience: false,
      },
      'Healthcare Partner': {
        nameLabel: 'Organization / Partner Name *',
        namePlaceholder: 'e.g. Lifeline Health Services',
        serviceLabel: 'Partnership Area *',
        serviceOptions: [
          'Health Insurance / TPA Assistance',
          'Blood Bank & Donor Network',
          'Corporate Wellness & Preventive Care',
          'Medical Equipment & Support',
        ],
        regLabel: 'Organization Reg. / License No. *',
        regPlaceholder: 'e.g. ORG-REG-2026',
        showExperience: false,
      },
    }),
    []
  );

  const [networkModalOpen, setNetworkModalOpen] = useState(false);
  const [networkSubmitting, setNetworkSubmitting] = useState(false);
  const [networkError, setNetworkError] = useState('');
  const [networkSubmittedApp, setNetworkSubmittedApp] = useState(null);
  const [networkForm, setNetworkForm] = useState({
    partnerType: 'Doctor',
    name: '',
    email: '',
    speciality: 'General Medicine',
    registrationNo: '',
    mobile: '',
    city: '',
    state: '',
    experienceYrs: '',
    notes: '',
  });
  const activePartnerMeta = PARTNER_CATEGORY_CONFIG[networkForm.partnerType] || PARTNER_CATEGORY_CONFIG.Doctor;

  const isAuthenticated = Boolean(account && account.acceptedPolicy);

  // Track scroll elevation, reading progress, and active section for the animated navbar
  useEffect(() => {
    let rafId = null;
    const updateScroll = () => {
      rafId = null;
      const y = window.scrollY || 0;
      setScrolled(y > 16);
      const docHeight = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      setScrollProgress(Math.min(1, Math.max(0, y / docHeight)));

      let current = '';
      for (const item of NAV_ITEMS) {
        const el = document.getElementById(item.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= 140) {
          current = item.id;
        }
      }
      setActiveSection(current);
    };

    const onScroll = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(updateScroll);
      }
    };

    updateScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  // Lock body scroll while mobile navigation drawer is open
  useEffect(() => {
    if (!mobileNavOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMobileNavOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileNavOpen]);

  // Close Login dropdown on outside click or Escape key
  useEffect(() => {
    if (!loginDropdownOpen) return undefined;
    const onPointerDown = (e) => {
      if (loginDropdownRef.current && !loginDropdownRef.current.contains(e.target)) {
        setLoginDropdownOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setLoginDropdownOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [loginDropdownOpen]);

  // Lock body scroll & handle Escape key whenever any modal is open
  useEffect(() => {
    const anyModalOpen = Boolean(profileDoctor || activePolicy || networkModalOpen);
    if (!anyModalOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setProfileDoctor(null);
        setActivePolicy(null);
        setNetworkModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [profileDoctor, activePolicy, networkModalOpen]);

  // Auto-close mobile nav drawer when switching to desktop / desktop-on-phone viewport (>= 920px)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 920px)');
    const onChange = (e) => {
      if (e.matches) setMobileNavOpen(false);
    };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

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
      .catch(() => {});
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
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoadingDoctors(false);
      });
    return () => {
      mounted = false;
    };
  }, [activeSpecId, doctorSearch, availableOnly]);

  // Publish live verified Physician directory structured data (JSON-LD) for search engines
  useEffect(() => {
    const scriptId = 'arogyadisha-doctors-jsonld';
    const existing = document.getElementById(scriptId);
    if (!doctors || doctors.length === 0) {
      existing?.remove();
      return undefined;
    }
    const schema = {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: 'Verified Specialist Doctors on ArogyaDisha',
      itemListElement: doctors.slice(0, 20).map((doc, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        item: {
          '@type': 'Physician',
          name: doc.name,
          medicalSpecialty: doc.speciality?.name || doc.speciality || 'General Medicine',
          url: 'https://arogyadisha.com/#doctors-directory',
          ...(doc.fee ? { priceRange: `₹${Number(doc.fee).toFixed(0)}` } : {}),
          ...(Array.isArray(doc.languages) && doc.languages.length ? { knowsLanguage: doc.languages } : {}),
          ...(doc.city ? { address: { '@type': 'PostalAddress', addressLocality: doc.city, addressCountry: 'IN' } } : {}),
        },
      })),
    };
    const script = existing || document.createElement('script');
    script.id = scriptId;
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify(schema);
    if (!existing) document.head.appendChild(script);
    return () => {
      document.getElementById(scriptId)?.remove();
    };
  }, [doctors]);

  const filteredDoctors = useMemo(() => {
    const cityQ = cityFilter.trim().toLowerCase();
    if (!cityQ) return doctors;
    return doctors.filter((d) => {
      const hay = `${d.city || ''} ${d.state || ''} ${d.clinicLocation || ''} ${d.address || ''}`.toLowerCase();
      return hay.includes(cityQ);
    });
  }, [doctors, cityFilter]);

  const visibleSpecialities = showAllSpecialities ? SPECIALITY_DIRECTORY : SPECIALITY_DIRECTORY.slice(0, 6);
  const visibleEcosystem = useMemo(() => {
    if (ecosystemTab === 'all') return ECOSYSTEM_FEATURES;
    return ECOSYSTEM_FEATURES.filter((item) => item.group === ecosystemTab);
  }, [ecosystemTab]);

  const goToLoginOrApp = () => {
    setMobileNavOpen(false);
    setLoginDropdownOpen(false);
    if (isAuthenticated) {
      if (account.role === 'DOCTOR') return navigate('/doctor');
      if (account.role === 'ADMIN') return navigate('/admin');
      return navigate('/patient');
    }
    return navigate('/login');
  };

  const goToRoleLogin = (roleParam) => {
    setMobileNavOpen(false);
    setLoginDropdownOpen(false);
    const upper = String(roleParam || '').toUpperCase();
    if (isAuthenticated && account.role === upper) {
      if (upper === 'DOCTOR') return navigate('/doctor');
      if (upper === 'ADMIN') return navigate('/admin');
      return navigate('/patient');
    }
    return navigate(`/login?role=${encodeURIComponent(roleParam)}`);
  };

  const openNetworkModal = (rawPartnerType = 'Doctor') => {
    const PARTNER_TYPE_MAP = {
      Doctor: 'Doctor',
      Doctors: 'Doctor',
      Hospitals: 'Hospital / Clinic',
      Clinics: 'Hospital / Clinic',
      'Hospital / Clinic': 'Hospital / Clinic',
      'Diagnostics & Labs': 'Diagnostic Centre',
      'Diagnostic Centre': 'Diagnostic Centre',
      Pharmacies: 'Pharmacy Partner',
      'Pharmacy Partner': 'Pharmacy Partner',
      Ambulance: 'Ambulance Partner',
      'Ambulance Partner': 'Ambulance Partner',
      'Home Healthcare': 'Home Healthcare',
      Partner: 'Healthcare Partner',
      'Healthcare Partner': 'Healthcare Partner',
    };
    const partnerType = PARTNER_TYPE_MAP[rawPartnerType] || 'Healthcare Partner';
    const meta = PARTNER_CATEGORY_CONFIG[partnerType] || PARTNER_CATEGORY_CONFIG.Doctor;
    setMobileNavOpen(false);
    setLoginDropdownOpen(false);
    setNetworkError('');
    setNetworkSubmittedApp(null);
    setNetworkForm({
      partnerType,
      name: '',
      email: '',
      speciality: meta.serviceOptions[0] || '',
      registrationNo: '',
      mobile: '',
      city: '',
      state: '',
      experienceYrs: '',
      notes: '',
    });
    setNetworkModalOpen(true);
  };

  const selectPartnerType = (nextType) => {
    const meta = PARTNER_CATEGORY_CONFIG[nextType] || PARTNER_CATEGORY_CONFIG.Doctor;
    setNetworkError('');
    setNetworkForm((f) => ({
      ...f,
      partnerType: nextType,
      speciality: meta.serviceOptions[0] || '',
      experienceYrs: meta.showExperience ? f.experienceYrs : '',
    }));
  };

  const handleNetworkSubmit = async (e) => {
    e.preventDefault();
    setNetworkError('');

    const cleanName = networkForm.name.trim();
    const cleanEmail = networkForm.email.trim().toLowerCase();
    const digits = networkForm.mobile.replace(/[^\d]/g, '').replace(/^0+/, '');
    const mobile10 = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
    const cleanReg = networkForm.registrationNo.trim();
    const cleanCity = networkForm.city.trim();

    if (cleanName.length < 2) {
      setNetworkError('Please enter a valid full name or organization name.');
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setNetworkError('Please enter a valid email address so our onboarding team can reach you.');
      return;
    }
    if (mobile10.length !== 10) {
      setNetworkError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (cleanReg.length < 3) {
      setNetworkError('Please enter a valid registration or license number.');
      return;
    }
    if (cleanCity.length < 2) {
      setNetworkError('Please enter your city or service location.');
      return;
    }

    setNetworkSubmitting(true);
    try {
      const res = await api.post('/network/apply', {
        partnerType: networkForm.partnerType,
        name: cleanName,
        email: cleanEmail,
        mobile: `+91${mobile10}`,
        speciality: networkForm.speciality,
        registrationNo: cleanReg,
        city: cleanCity,
        state: networkForm.state.trim() || undefined,
        experienceYrs:
          networkForm.partnerType === 'Doctor' && networkForm.experienceYrs !== ''
            ? Number(networkForm.experienceYrs)
            : undefined,
        notes: networkForm.notes.trim() || undefined,
      });
      setNetworkSubmittedApp(res.data?.application || {
        reference: 'AD-NET-PENDING',
        partnerType: networkForm.partnerType,
        name: cleanName,
        email: cleanEmail,
        mobile: `+91${mobile10}`,
        registrationNo: cleanReg,
        city: cleanCity,
      });
    } catch (err) {
      setNetworkError(apiErrorMessage(err));
    } finally {
      setNetworkSubmitting(false);
    }
  };

  const goToPatientRoute = (path) => {
    setMobileNavOpen(false);
    setLoginDropdownOpen(false);
    if (isAuthenticated) {
      if (account.role === 'DOCTOR') return navigate('/doctor');
      if (account.role === 'ADMIN') return navigate('/admin');
      return navigate(path);
    }
    return navigate('/login?role=patient');
  };

  const handleBookDoctor = (doc) => {
    setMobileNavOpen(false);
    setProfileDoctor(null);
    if (isAuthenticated && account.role === 'PATIENT') {
      const url = `/patient/book?doctorId=${encodeURIComponent(doc.id)}${
        doc.specialityId ? `&specialityId=${encodeURIComponent(doc.specialityId)}` : ''
      }`;
      return navigate(url, { state: { doctorId: doc.id, specialityId: doc.specialityId } });
    }
    return goToRoleLogin('patient');
  };

  const handleExploreSpeciality = (specName) => {
    setMobileNavOpen(false);
    const SPECIALITY_ALIASES = {
      'general medicine': ['general physician', 'general medicine'],
      paediatrics: ['pediatrics', 'paediatrics'],
      gynaecology: ['gynecology', 'gynaecology'],
      orthopaedics: ['orthopedics', 'orthopaedics'],
      'psychiatry & mental health': ['psychiatry', 'mental health'],
    };
    const lower = specName.toLowerCase();
    const candidates = SPECIALITY_ALIASES[lower] || [lower];
    const matched = specialities.find((s) => {
      const sName = String(s.name || '').toLowerCase();
      return candidates.some((c) => sName === c || sName.includes(c) || c.includes(sName));
    });
    if (isAuthenticated && account.role === 'PATIENT') {
      if (matched && !String(matched.id).startsWith('spec-')) {
        return navigate(`/patient/doctors?specialityId=${encodeURIComponent(matched.id)}`);
      }
      return navigate(`/patient/doctors?speciality=${encodeURIComponent(specName)}`);
    }
    setActiveCategory('Doctors');
    setCityFilter('');
    if (matched && !String(matched.id).startsWith('spec-')) {
      setDoctorSearch('');
      setActiveSpecId(matched.id);
    } else {
      setActiveSpecId('');
      setDoctorSearch(candidates[0]);
    }
    scrollToSection('doctors-directory');
    return undefined;
  };

  const handleQuerySubmit = (e) => {
    if (e) e.preventDefault();
    if (queryText.trim()) {
      try {
        sessionStorage.setItem('arogyadisha_draft_query', queryText.trim());
      } catch {
        // ignore storage errors
      }
    }
    if (isAuthenticated) {
      if (account.role === 'DOCTOR') return navigate('/doctor');
      if (account.role === 'ADMIN') return navigate('/admin');
      return navigate('/patient/post-query');
    }
    return navigate('/login?role=patient');
  };

  const scrollToSection = (id) => {
    setMobileNavOpen(false);
    setLoginDropdownOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const isDoctorCategory = activeCategory === 'All Services' || activeCategory === 'Doctors';

  return (
    <div className="relative min-h-screen bg-[#E4F3FE] text-slate-900 font-sans overflow-x-clip">
      {/* Executive Sky-Blue Ambient Glass Backdrop (matches Admin Panel) */}
      <div aria-hidden="true" className="portal-ambient-bg pointer-events-none">
        <span className="portal-ambient-wash portal-wash-sky" />
        <span className="portal-ambient-wash portal-wash-mint" />
        <span className="portal-ambient-wash portal-wash-lavender" />
      </div>

      {/* 1. FROSTED GLASSBAR TOP NAVIGATION */}
      <header
        className={`sticky top-0 z-50 transition-all duration-300 ${
          scrolled
            ? 'bg-white/85 backdrop-blur-xl border-b border-white/90 shadow-[0_10px_30px_-14px_rgba(2,132,199,0.18)]'
            : 'bg-white/75 backdrop-blur-lg border-b border-white/80 shadow-[0_1px_0_rgba(15,23,42,0.06)]'
        }`}
      >
        <div
          className={`max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-3 transition-all duration-300 ${
            scrolled ? 'h-[52px] sm:h-[66px]' : 'h-14 sm:h-[76px]'
          }`}
        >
          {/* Brand Logo */}
          <motion.button
            type="button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center focus:outline-none cursor-pointer shrink-0 min-w-0 max-w-[54vw] sm:max-w-none rounded-xl"
            title="ArogyaDisha Home"
          >
            <ArogyaDishaWordmark
              className={`w-auto max-w-full transition-all duration-300 ${
                scrolled ? 'h-6 min-[380px]:h-7 sm:h-8 xl:h-9' : 'h-6 min-[380px]:h-7 sm:h-9 xl:h-10'
              }`}
              primaryColor="#0F172A"
              accentColor="#0369A1"
            />
          </motion.button>

          {/* Animated Frosted Glassbar Pill Rail (Desktop & Desktop-on-Phone >= 920px) */}
          <nav
            aria-label="Primary navigation"
            onMouseLeave={() => setHoveredNav(null)}
            className="hidden min-[920px]:flex items-center gap-0.5 rounded-full bg-white/70 backdrop-blur-md border border-white/90 ring-1 ring-slate-900/[0.06] p-1 shadow-sm"
          >
            {NAV_ITEMS.map((item) => {
              const isHighlighted = hoveredNav ? hoveredNav === item.id : activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setHoveredNav(item.id)}
                  onFocus={() => setHoveredNav(item.id)}
                  onBlur={() => setHoveredNav(null)}
                  onClick={() => scrollToSection(item.id)}
                  className={`relative px-2.5 xl:px-3.5 py-1.5 rounded-full text-xs xl:text-[13px] font-semibold whitespace-nowrap transition-colors duration-200 cursor-pointer ${
                    isHighlighted ? 'text-sky-900' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {isHighlighted && (
                    <motion.span
                      layoutId="landing-nav-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-sky-50/95 shadow-sm ring-1 ring-sky-200/80"
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => goToPatientRoute('/patient/book')}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-sky-200/80 bg-white/85 backdrop-blur-md hover:bg-sky-50 text-slate-800 hover:text-sky-900 px-2.5 xl:px-3.5 py-2 text-xs xl:text-sm font-semibold shadow-sm transition-all whitespace-nowrap cursor-pointer"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5 text-sky-700 shrink-0">
                <rect x="3" y="4" width="18" height="18" rx="2" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
              </svg>
              <span className="xl:hidden">Book</span>
              <span className="hidden xl:inline">Book Appointment</span>
            </motion.button>

            {isAuthenticated ? (
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.98 }}
                onClick={goToLoginOrApp}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white px-2.5 min-[380px]:px-3 xl:px-4 py-1.5 sm:py-2 text-[11px] min-[380px]:text-xs xl:text-sm font-semibold shadow-sm hover:shadow-md transition-all whitespace-nowrap cursor-pointer"
              >
                <span className="h-2 w-2 rounded-full bg-sky-200 animate-pulse shrink-0" />
                <span className="xl:hidden">Dashboard</span>
                <span className="hidden xl:inline">Open Dashboard</span>
              </motion.button>
            ) : (
              <div ref={loginDropdownRef} className="relative">
                <motion.button
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => {
                    setMobileNavOpen(false);
                    setLoginDropdownOpen((v) => !v);
                  }}
                  aria-expanded={loginDropdownOpen}
                  aria-haspopup="menu"
                  className={`inline-flex items-center gap-1 sm:gap-1.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white px-2.5 min-[380px]:px-3 xl:px-4 py-1.5 sm:py-2 text-[11px] min-[380px]:text-xs xl:text-sm font-semibold shadow-sm hover:shadow-md transition-all whitespace-nowrap cursor-pointer ${
                    loginDropdownOpen ? 'ring-2 ring-sky-400/50 ring-offset-1' : ''
                  }`}
                >
                  <span className="xl:hidden">Sign In</span>
                  <span className="hidden xl:inline">Sign In / Register</span>
                  <motion.svg
                    animate={{ rotate: loginDropdownOpen ? 180 : 0 }}
                    transition={{ type: 'spring', stiffness: 360, damping: 26 }}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0"
                  >
                    <polyline points="6 9 12 15 18 9" />
                  </motion.svg>
                </motion.button>

                <AnimatePresence>
                  {loginDropdownOpen && (
                    <motion.div
                      role="menu"
                      aria-label="Sign In or Register Options"
                      initial={{ opacity: 0, y: 10, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.97 }}
                      transition={{ type: 'spring', stiffness: 440, damping: 30 }}
                      className="absolute right-[-2.75rem] min-[920px]:right-0 mt-2.5 w-[min(17.5rem,calc(100vw-1.5rem))] rounded-2xl bg-white/95 backdrop-blur-xl border border-white/90 shadow-[0_20px_50px_-15px_rgba(15,23,42,0.22)] ring-1 ring-slate-900/[0.06] overflow-hidden z-50"
                    >
                      <div className="px-3.5 py-2.5 bg-sky-50/85 border-b border-sky-100 flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                          Sign In / Register as:
                        </span>
                        <span className="text-[10px] font-bold text-sky-800 bg-white border border-sky-200/80 px-2 py-0.5 rounded-full">
                          ArogyaDisha
                        </span>
                      </div>

                      <div className="p-2 space-y-1">
                        {[
                          {
                            role: 'doctor',
                            title: 'Doctor',
                            desc: 'Doctor ID & password login',
                            icon: 'M4 4v5a4 4 0 0 0 8 0V4M8 13v3a4 4 0 0 0 8 0v-2m0 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z',
                          },
                          {
                            role: 'patient',
                            title: 'Patient',
                            desc: 'Register or sign in for care',
                            icon: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
                          },
                          {
                            role: 'admin',
                            title: 'Admin',
                            desc: 'Platform operations console',
                            icon: 'M12 2 3 7v6c0 5 4 8.5 9 9 5-.5 9-4 9-9V7l-9-5Z',
                          },
                        ].map((opt, idx) => (
                          <motion.button
                            key={opt.role}
                            type="button"
                            role="menuitem"
                            initial={{ opacity: 0, x: -6 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ duration: 0.16, delay: idx * 0.035 }}
                            onClick={() => goToRoleLogin(opt.role)}
                            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left hover:bg-sky-50/80 active:bg-sky-100/70 transition-all cursor-pointer group"
                          >
                            <span className="h-9 w-9 rounded-xl bg-sky-50 border border-sky-200/80 text-sky-700 group-hover:bg-sky-700 group-hover:text-white group-hover:border-sky-700 flex items-center justify-center shrink-0 transition-all duration-200">
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
                                <path d={opt.icon} />
                              </svg>
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-bold text-slate-900 leading-tight group-hover:text-sky-900 transition-colors">
                                {opt.title}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">{opt.desc}</div>
                            </div>
                            <span className="text-slate-300 group-hover:text-sky-700 group-hover:translate-x-0.5 transition-all text-sm font-bold">
                              &rarr;
                            </span>
                          </motion.button>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            {/* Animated Morphing Mobile Menu Button (< 920px) */}
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => {
                setLoginDropdownOpen(false);
                setMobileNavOpen((v) => !v);
              }}
              className={`min-[920px]:hidden relative h-9 w-9 sm:h-10 sm:w-10 rounded-xl border flex flex-col items-center justify-center gap-[4.5px] transition-colors cursor-pointer shrink-0 ${
                mobileNavOpen
                  ? 'border-sky-300 bg-sky-50 text-sky-800'
                  : 'border-sky-200/80 bg-white/85 text-slate-700 hover:bg-sky-50'
              }`}
              aria-expanded={mobileNavOpen}
              aria-label="Toggle Menu"
            >
              <motion.span
                animate={mobileNavOpen ? { rotate: 45, y: 6 } : { rotate: 0, y: 0 }}
                transition={{ duration: 0.2 }}
                className="block h-[2px] w-4 rounded-full bg-current origin-center"
              />
              <motion.span
                animate={mobileNavOpen ? { opacity: 0, scaleX: 0 } : { opacity: 1, scaleX: 1 }}
                transition={{ duration: 0.15 }}
                className="block h-[2px] w-4 rounded-full bg-current"
              />
              <motion.span
                animate={mobileNavOpen ? { rotate: -45, y: -6 } : { rotate: 0, y: 0 }}
                transition={{ duration: 0.2 }}
                className="block h-[2px] w-4 rounded-full bg-current origin-center"
              />
            </motion.button>
          </div>
        </div>

        {/* Web-Style Swipeable Horizontal Nav Strip for Phone & Tablet (< 920px) */}
        <nav
          aria-label="Quick section navigation"
          className="min-[920px]:hidden flex items-center gap-1.5 overflow-x-auto no-scrollbar px-3 sm:px-6 py-1.5 border-t border-slate-200/60 bg-white/55"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.id)}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 border transition-all cursor-pointer ${
                  isActive
                    ? 'bg-sky-700 text-white border-sky-700 shadow-sm'
                    : 'bg-white/85 text-slate-700 border-slate-200/80 hover:bg-sky-50 hover:text-sky-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Subtle Sky-Blue Scroll Progress Line */}
        <div aria-hidden="true" className="h-[2px] w-full bg-transparent overflow-hidden">
          <div
            style={{ transform: `scaleX(${scrollProgress})`, transformOrigin: 'left center' }}
            className="h-full w-full bg-sky-600 transition-transform duration-100 ease-out"
          />
        </div>

        {/* Responsive Animated Mobile / Tablet Overlay Drawer (< 920px, zero layout shift) */}
        <AnimatePresence>
          {mobileNavOpen && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                onClick={() => setMobileNavOpen(false)}
                className="min-[920px]:hidden absolute inset-x-0 top-full h-[100dvh] bg-slate-950/30 backdrop-blur-[2px] z-40"
              />
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                className="min-[920px]:hidden absolute inset-x-0 top-full z-50 bg-white/95 backdrop-blur-xl border-b border-sky-100 shadow-2xl px-3.5 sm:px-6 py-4 space-y-3 max-h-[calc(100dvh-6rem)] overflow-y-auto"
              >
                <div className="space-y-1">
                  <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Explore ArogyaDisha
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                    {NAV_ITEMS.map((item, idx) => {
                      const isActive = activeSection === item.id;
                      return (
                        <motion.button
                          key={item.id}
                          type="button"
                          initial={{ opacity: 0, x: -8 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ duration: 0.16, delay: idx * 0.025 }}
                          onClick={() => scrollToSection(item.id)}
                          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-sky-50 text-sky-950 ring-1 ring-sky-200/80'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span
                            className={`h-8 w-8 rounded-lg border flex items-center justify-center shrink-0 ${
                              isActive
                                ? 'bg-sky-700 border-sky-700 text-white'
                                : 'bg-white border-slate-200 text-slate-500'
                            }`}
                          >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
                              <path d={item.icon} />
                            </svg>
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className={`text-sm leading-tight ${isActive ? 'font-bold text-sky-950' : 'font-semibold text-slate-900'}`}>
                              {item.mobileLabel}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate mt-0.5">{item.desc}</div>
                          </div>
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <div className="px-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Sign In / Register as:
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => goToRoleLogin('doctor')}
                      className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-sky-50 hover:border-sky-300 text-xs font-bold text-slate-800 transition-colors cursor-pointer"
                    >
                      Doctor
                    </button>
                    <button
                      type="button"
                      onClick={() => goToRoleLogin('patient')}
                      className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-sky-50 hover:border-sky-300 text-xs font-bold text-slate-800 transition-colors cursor-pointer"
                    >
                      Patient
                    </button>
                    <button
                      type="button"
                      onClick={() => goToRoleLogin('admin')}
                      className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-sky-50 hover:border-sky-300 text-xs font-bold text-slate-800 transition-colors cursor-pointer"
                    >
                      Admin
                    </button>
                    <button
                      type="button"
                      onClick={() => openNetworkModal('Doctor')}
                      className="min-h-[40px] px-3 py-2 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-xs font-bold text-sky-800 transition-colors cursor-pointer"
                    >
                      Join Our Network
                    </button>
                  </div>
                </div>

                <div className="sm:hidden pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => goToPatientRoute('/patient/book')}
                    className="w-full min-h-[44px] rounded-xl bg-sky-700 hover:bg-sky-800 text-white py-2.5 text-sm font-bold shadow-sm cursor-pointer transition-colors"
                  >
                    Book Appointment &rarr;
                  </button>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </header>

      <main id="main-content">
      {/* 2. HERO SECTION — EXECUTIVE SKY-BLUE FROSTED GLASSBAR + 8s AUTO-SLIDING BANNER */}
      <section className="relative z-10 border-b border-white/80 overflow-hidden">
        {/* Auto-Changing Low-Opacity Full-Bleed Hero Background Images (Synced Every 8s) */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
          <AnimatePresence initial={false}>
            <motion.img
              key={`hero-bg-${activeHeroSlide.id}`}
              src={activeHeroSlide.bgImage || activeHeroSlide.image}
              alt=""
              initial={{ opacity: 0, scale: 1.07 }}
              animate={{ opacity: 0.24, scale: 1.01 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0 w-full h-full object-cover object-center select-none"
            />
          </AnimatePresence>
          {/* Soft Sky-Blue Frosted Veil to Keep Headline, Buttons & Glassbars Crisp */}
          <div className="absolute inset-0 bg-gradient-to-br from-[#E4F3FE]/75 via-[#EFF8FF]/65 to-[#E4F3FE]/80" />
          <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#E4F3FE] to-transparent" />
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 lg:py-16 space-y-7 sm:space-y-9">
          {/* Top Split: Editorial Copy (Left 6) + 8-Second Auto-Sliding Banner Showcase (Right 6) */}
          <div className="grid grid-cols-1 min-[920px]:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* Left 6 Columns */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              className="min-[920px]:col-span-6 space-y-5"
            >
              <h1 className="text-3xl sm:text-4xl lg:text-[46px] font-bold text-slate-900 font-display leading-[1.12] tracking-tight">
                Access healthcare services through{' '}
                <span className="text-sky-700">
                  one connected platform.
                </span>
              </h1>

              <p className="text-sm sm:text-base lg:text-[17px] text-slate-600 leading-relaxed max-w-xl">
                Discover doctors and healthcare providers, explore consultation options, manage health information and connect with medical support for you and your family.
              </p>

              {/* Two Clean Primary Actions — Compact Single Row on Mobile & Desktop */}
              <div className="flex flex-nowrap items-stretch gap-2 sm:gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => scrollToSection('doctors-directory')}
                  className="flex-1 sm:flex-none min-h-[42px] sm:min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white px-2.5 min-[400px]:px-3.5 sm:px-5 py-2.5 text-[11px] min-[400px]:text-xs sm:text-sm font-semibold shadow-sm hover:shadow-md transition-all cursor-pointer text-center leading-tight whitespace-nowrap"
                >
                  <span>Find Healthcare Services</span>
                  <span aria-hidden="true">&rarr;</span>
                </button>
                <button
                  type="button"
                  onClick={() => openNetworkModal('Doctor')}
                  className="flex-1 sm:flex-none min-h-[42px] sm:min-h-[44px] inline-flex items-center justify-center rounded-xl border border-white/90 ring-1 ring-slate-900/[0.08] bg-white/85 backdrop-blur-md hover:bg-white text-slate-800 hover:text-sky-800 px-2.5 min-[400px]:px-3.5 sm:px-5 py-2.5 text-[11px] min-[400px]:text-xs sm:text-sm font-semibold shadow-sm transition-all cursor-pointer text-center leading-tight whitespace-nowrap"
                >
                  Join ArogyaDisha Network
                </button>
              </div>

              {/* Responsive Quick Portal Access Strip (Clean 2x2 Frosted Grid on Mobile, Inline Pills on Desktop) */}
              <div className="rounded-2xl bg-white/75 backdrop-blur-md border border-white/90 ring-1 ring-slate-900/[0.06] p-3 space-y-2.5 shadow-sm sm:rounded-none sm:bg-transparent sm:backdrop-blur-none sm:border-0 sm:ring-0 sm:p-0 sm:shadow-none sm:space-y-0 sm:flex sm:flex-wrap sm:items-center sm:gap-1.5 sm:pt-1 text-xs">
                <span className="block sm:inline text-[11px] sm:text-xs font-bold sm:font-semibold uppercase sm:normal-case tracking-wider sm:tracking-normal text-slate-500 sm:text-slate-600 sm:mr-1">
                  Sign In / Register as:
                </span>
                <div className="grid grid-cols-2 gap-2 sm:contents">
                  {[
                    {
                      label: 'Doctor',
                      onClick: () => goToRoleLogin('doctor'),
                      icon: 'M4 4v5a4 4 0 0 0 8 0V4M8 13v3a4 4 0 0 0 8 0v-2',
                    },
                    {
                      label: 'Patient',
                      onClick: () => goToRoleLogin('patient'),
                      icon: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
                    },
                    {
                      label: 'Admin',
                      onClick: () => goToRoleLogin('admin'),
                      icon: 'M12 2 3 7v6c0 5 4 8.5 9 9 5-.5 9-4 9-9V7l-9-5Z',
                    },
                  ].map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={item.onClick}
                      className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1 rounded-xl sm:rounded-full bg-white/90 hover:bg-sky-700 text-slate-700 hover:text-white border border-slate-200/80 sm:border-white/90 sm:ring-1 sm:ring-slate-900/[0.06] font-semibold transition-colors cursor-pointer shadow-sm"
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5 sm:hidden shrink-0">
                        <path d={item.icon} />
                      </svg>
                      <span>{item.label}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => openNetworkModal('Doctor')}
                    className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1 rounded-xl sm:rounded-full bg-sky-50/95 hover:bg-sky-100 text-sky-800 border border-sky-200/90 font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="w-3.5 h-3.5 sm:hidden shrink-0">
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                    <span>Join Our Network</span>
                  </button>
                </div>
              </div>
            </motion.div>

            {/* Right 6 Columns: 8-Second Auto-Sliding Frosted Glass Hero Banner Carousel */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
              className="min-[920px]:col-span-6 min-w-0"
            >
              <div
                onMouseEnter={() => setHeroPaused(true)}
                onMouseLeave={() => setHeroPaused(false)}
                className="relative rounded-3xl bg-white/80 backdrop-blur-xl border border-white/90 ring-1 ring-slate-900/[0.06] p-2 sm:p-2.5 shadow-[0_20px_50px_-24px_rgba(2,132,199,0.22)]"
              >
                {/* Responsive Auto-Sliding Banner Viewport (taller on phones so overlay never crowds photo) */}
                <div className="relative aspect-[4/3] min-[480px]:aspect-[16/10] w-full rounded-2xl overflow-hidden bg-sky-100">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={activeHeroSlide.id}
                      initial={{ opacity: 0, scale: activeHeroSlide.isIllustration ? 1.01 : 1.05 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute inset-0"
                    >
                      <img
                        src={activeHeroSlide.image}
                        alt={activeHeroSlide.alt}
                        fetchPriority={heroSlideIndex === 0 ? 'high' : 'auto'}
                        decoding="async"
                        className="w-full h-full object-cover object-center"
                      />
                      {/* Subtle bottom scrim for clean frosted glass caption legibility */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-slate-900/40 via-slate-900/10 to-transparent"
                      />
                    </motion.div>
                  </AnimatePresence>

                  {/* Top Controls Glassbar Row */}
                  <div className="absolute top-2.5 inset-x-2.5 sm:top-3.5 sm:inset-x-3.5 z-10 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/85 backdrop-blur-md border border-white/90 text-[11px] font-bold text-sky-900 shadow-sm">
                      <span className="h-2 w-2 rounded-full bg-sky-600" />
                      <span>{activeHeroSlide.badge}</span>
                    </span>

                    <div className="inline-flex items-center gap-1 rounded-full bg-white/85 backdrop-blur-md border border-white/90 p-1 shadow-sm">
                      <button
                        type="button"
                        onClick={handlePrevHeroSlide}
                        aria-label="Previous hero banner"
                        className="h-7 w-7 rounded-full hover:bg-sky-50 text-slate-700 hover:text-sky-700 flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
                          <path d="m15 18-6-6 6-6" />
                        </svg>
                      </button>
                      <span className="px-1.5 text-[11px] font-mono font-bold text-slate-600 select-none">
                        0{heroSlideIndex + 1}/0{HERO_SLIDES.length}
                      </span>
                      <button
                        type="button"
                        onClick={handleNextHeroSlide}
                        aria-label="Next hero banner"
                        className="h-7 w-7 rounded-full hover:bg-sky-50 text-slate-700 hover:text-sky-700 flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
                          <path d="m9 18 6-6-6-6" />
                        </svg>
                      </button>
                    </div>
                  </div>

                  {/* Bottom Frosted Glassbar Caption + 8-Second Progress Bar */}
                  <div className="absolute inset-x-2.5 bottom-2.5 sm:inset-x-3.5 sm:bottom-3.5 z-10 rounded-2xl bg-white/85 backdrop-blur-xl border border-white/95 px-3.5 py-2.5 sm:px-4 sm:py-3 shadow-[0_12px_30px_-12px_rgba(15,23,42,0.28)] space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-bold text-slate-900 font-display leading-snug">
                          {activeHeroSlide.title}
                        </div>
                        <p className="hidden min-[400px]:block text-[11px] sm:text-xs text-slate-600 leading-snug mt-0.5 line-clamp-2">
                          {activeHeroSlide.subtitle}
                        </p>
                      </div>

                      {/* Slide Indicator Pills */}
                      <div className="flex items-center gap-1.5 shrink-0 pt-1">
                        {HERO_SLIDES.map((s, idx) => {
                          const active = idx === heroSlideIndex;
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => setHeroSlideIndex(idx)}
                              aria-label={`View banner ${idx + 1}: ${s.badge}`}
                              className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                                active ? 'bg-sky-700 w-6' : 'w-2 bg-slate-300 hover:bg-sky-400'
                              }`}
                            />
                          );
                        })}
                      </div>
                    </div>

                    {/* 8-Second Auto-Advance Progress Rail */}
                    <div className="h-1 w-full rounded-full bg-slate-200/80 overflow-hidden">
                      {!heroPaused ? (
                        <motion.div
                          key={`progress-${heroSlideIndex}`}
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: 1 }}
                          transition={{ duration: HERO_SLIDE_INTERVAL_MS / 1000, ease: 'linear' }}
                          style={{ transformOrigin: '0% 50%' }}
                          className="h-full w-full bg-sky-600"
                        />
                      ) : (
                        <div className="h-full w-1/3 rounded-full bg-sky-600/60" />
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>

          {/* Full-Width Frosted Glassbar: Quick Help Finder */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
            className="rounded-2xl sm:rounded-3xl bg-white/80 backdrop-blur-xl border border-white/90 ring-1 ring-slate-900/[0.06] overflow-hidden shadow-card"
          >
            <div className="p-4 sm:p-6 space-y-4">
              <div className="grid grid-cols-1 min-[920px]:grid-cols-12 gap-4 lg:gap-6 items-center">
                <div className="min-[920px]:col-span-4 flex items-start gap-3">
                  <span className="h-10 w-10 rounded-xl bg-sky-700 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
                      <circle cx="11" cy="11" r="8" />
                      <path d="m21 21-4.3-4.3" />
                    </svg>
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-base sm:text-lg font-bold text-slate-900 font-display leading-snug">
                      How can we help you today?
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      Tell us what healthcare service you are looking for. We aim to help you find relevant healthcare providers and services.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleQuerySubmit} className="min-[920px]:col-span-8 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <input
                    type="text"
                    value={queryText}
                    onChange={(e) => setQueryText(e.target.value)}
                    placeholder="Describe your health concern or healthcare requirement..."
                    className="input flex-1 bg-white/95 focus:bg-white rounded-xl text-sm py-3 border-slate-200 focus:border-sky-500"
                  />
                  <button
                    type="submit"
                    className="min-h-[46px] rounded-xl bg-sky-700 hover:bg-sky-800 text-white px-5 py-3 text-sm font-semibold shadow-sm hover:shadow-md transition-all cursor-pointer shrink-0"
                  >
                    Explore Healthcare Options &rarr;
                  </button>
                </form>
              </div>

              <div className="space-y-2 sm:space-y-0 sm:flex sm:flex-wrap sm:items-center sm:gap-1.5 pt-2.5 border-t border-slate-200/70">
                <span className="block sm:inline text-[11px] font-bold uppercase tracking-wider text-slate-500 sm:mr-1">
                  Popular Searches:
                </span>
                <div className="grid grid-cols-2 gap-1.5 sm:contents">
                  {COMMON_CONCERNS.slice(0, 4).map((c) => (
                    <button
                      key={c.label}
                      type="button"
                      onClick={() => {
                        setQueryText(c.prompt);
                        setSelectedConcern(c);
                      }}
                      className="text-left px-2.5 py-2 sm:px-3 sm:py-1 rounded-xl sm:rounded-full bg-sky-50/80 hover:bg-sky-100 text-slate-700 hover:text-sky-900 border border-sky-200/70 text-[11px] sm:text-xs font-medium leading-tight sm:leading-snug transition-colors cursor-pointer flex items-center"
                    >
                      <span className="line-clamp-2 sm:line-clamp-none">{c.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>

          {/* Bottom Highlights — 3 Crisp Frosted Sky-Blue Pillar Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
            {[
              {
                title: 'Doctor Discovery',
                desc: 'Connect with healthcare professionals.',
                icon: 'M4 4v5a4 4 0 0 0 8 0V4M8 13v3a4 4 0 0 0 8 0v-2m0 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z',
              },
              {
                title: 'Healthcare Network',
                desc: 'Hospitals, clinics, labs & pharmacies.',
                icon: 'M3 21h18M5 21V7l7-4 7 4v14M9 21v-4h6v4',
              },
              {
                title: 'Family Healthcare',
                desc: 'Healthcare support for your loved ones.',
                icon: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm14 10v-2a4 4 0 0 0-3-3.87',
              },
            ].map((h) => (
              <div
                key={h.title}
                className="flex items-start gap-3.5 rounded-2xl bg-white/80 backdrop-blur-lg border border-white/90 ring-1 ring-slate-900/[0.06] hover:bg-white/95 p-4 shadow-sm transition-all"
              >
                <span className="h-10 w-10 rounded-xl bg-sky-50 border border-sky-200/80 text-sky-700 flex items-center justify-center shrink-0">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
                    <path d={h.icon} />
                  </svg>
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 font-display leading-snug">{h.title}</div>
                  <div className="text-xs text-slate-600 mt-0.5 leading-snug">{h.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. COMING SOON FROSTED GLASSBAR STRIP */}
      <section className="relative z-10 bg-white/60 backdrop-blur-lg border-b border-white/85 py-5 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-sky-600" />
              <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Coming Soon
              </span>
              <span className="hidden sm:inline text-xs text-slate-600">
                &middot; Expanding our connected healthcare ecosystem
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowAllComingSoon((v) => !v)}
              className="text-xs font-semibold text-sky-700 hover:text-sky-900 cursor-pointer"
            >
              {showAllComingSoon ? 'Show less ↑' : `View all ${COMING_SOON_ITEMS.length} upcoming →`}
            </button>
          </div>

          <div className="flex flex-nowrap items-center gap-2 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 sm:pb-0 sm:flex-wrap sm:overflow-visible">
            {(showAllComingSoon ? COMING_SOON_ITEMS : COMING_SOON_ITEMS.slice(0, 7)).map((item) => (
              <span
                key={item}
                className={`px-3 py-1.5 sm:py-1 rounded-full text-xs font-medium border whitespace-nowrap shrink-0 ${
                  item === 'And many more...'
                    ? 'bg-sky-700 border-sky-700 text-white font-semibold shadow-sm'
                    : 'bg-white/85 border-white/90 ring-1 ring-slate-900/[0.06] text-slate-700 shadow-sm'
                }`}
              >
                {item}
              </span>
            ))}
            {!showAllComingSoon && (
              <button
                type="button"
                onClick={() => setShowAllComingSoon(true)}
                className="px-3 py-1.5 sm:py-1 rounded-full text-xs font-semibold bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200/80 shadow-sm cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                +{COMING_SOON_ITEMS.length - 7} more...
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 4. LIVE HEALTHCARE DIRECTORY (#doctors-directory) */}
      <section id="doctors-directory" className="relative z-10 scroll-mt-16 sm:scroll-mt-20 py-14 sm:py-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto space-y-7">
          <SectionHeader
            eyebrow="Live Healthcare Directory"
            title="Find the Right Healthcare Support for Your Needs"
            description="Discover doctors, hospitals, clinics and other healthcare service providers through one connected platform. Explore available services and connect with healthcare professionals for your medical needs."
          />

          {/* Frosted Glassbar Unified Search & Filter Panel */}
          <div className="bg-white/80 backdrop-blur-xl rounded-2xl sm:rounded-3xl border border-white/90 ring-1 ring-sky-900/[0.06] p-3.5 sm:p-4 shadow-[0_12px_36px_-18px_rgba(14,116,144,0.16)] space-y-3.5">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
              <div className="md:col-span-5 relative">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400">
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
                <input
                  type="text"
                  value={doctorSearch}
                  onChange={(e) => setDoctorSearch(e.target.value)}
                  placeholder="Search doctor, hospital or healthcare provider..."
                  className="input !pl-10 !py-2.5 text-xs sm:text-sm bg-slate-50/70 focus:bg-white rounded-xl"
                />
              </div>
              <div className="md:col-span-3 lg:col-span-4 relative">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400">
                  <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0Z" />
                  <circle cx="12" cy="10" r="3" />
                </svg>
                <input
                  type="text"
                  value={cityFilter}
                  onChange={(e) => setCityFilter(e.target.value)}
                  placeholder="Location / City"
                  className="input !pl-10 !py-2.5 text-xs sm:text-sm bg-slate-50/70 focus:bg-white rounded-xl"
                />
              </div>
              <div className="md:col-span-4 lg:col-span-3">
                <label className="w-full inline-flex items-center justify-center md:justify-start gap-2 text-xs sm:text-sm font-medium text-slate-700 bg-slate-50/70 hover:bg-slate-100/80 border border-slate-200 rounded-xl px-3.5 py-2.5 cursor-pointer select-none transition-colors whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={availableOnly}
                    onChange={(e) => setAvailableOnly(e.target.checked)}
                    className="accent-sky-700 h-4 w-4 rounded shrink-0"
                  />
                  <span className="truncate">Available Services Only</span>
                </label>
              </div>
            </div>

            {/* Healthcare Categories Rail */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar border-t border-slate-100 pt-3">
              {HEALTHCARE_CATEGORIES.map((cat) => {
                const active = activeCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setActiveCategory(cat)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition-all cursor-pointer shrink-0 ${
                      active
                        ? 'bg-sky-700 text-white border-sky-700 shadow-sm'
                        : 'bg-white/90 text-slate-600 border-slate-200 hover:bg-sky-50 hover:border-sky-300 hover:text-sky-900'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            {/* Speciality Quick Filter (only when viewing Doctors / All Services) */}
            {isDoctorCategory && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                <button
                  type="button"
                  onClick={() => setActiveSpecId('')}
                  className={`px-3 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap border transition-colors cursor-pointer shrink-0 ${
                    activeSpecId === ''
                      ? 'bg-sky-50 text-sky-800 border-sky-300'
                      : 'bg-white/70 text-slate-500 border-slate-200/80 hover:text-slate-800'
                  }`}
                >
                  All Specialities
                </button>
                {specialities.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setActiveSpecId(String(s.id).startsWith('spec-') ? '' : s.id)}
                    className={`px-3 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap border transition-colors cursor-pointer shrink-0 ${
                      activeSpecId === s.id
                        ? 'bg-sky-50 text-sky-800 border-sky-300'
                        : 'bg-white/70 text-slate-500 border-slate-200/80 hover:text-slate-800'
                    }`}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Directory Listings */}
          {!isDoctorCategory ? (
            <div className="bg-white rounded-3xl border border-slate-200/90 p-8 sm:p-12 text-center space-y-4 shadow-sm">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                <span className="h-2 w-2 rounded-full bg-emerald-600" />
                {activeCategory} Network — Onboarding Partners
              </div>
              <h3 className="text-xl sm:text-2xl font-bold text-slate-900 font-display">
                Verified {activeCategory} Are Joining ArogyaDisha
              </h3>
              <p className="text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
                We are actively expanding our verified {activeCategory.toLowerCase()} network across cities. Book live doctor consultations today or register your facility as a partner.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveCategory('All Services')}
                  className="btn-secondary text-xs sm:text-sm font-semibold"
                >
                  Browse Doctors
                </button>
                <button
                  type="button"
                  onClick={() => openNetworkModal(activeCategory)}
                  className="btn-primary text-xs sm:text-sm font-semibold"
                >
                  Join ArogyaDisha Network &rarr;
                </button>
              </div>
            </div>
          ) : loadingDoctors ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 min-[920px]:grid-cols-3 gap-4 lg:gap-5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="bg-white/85 rounded-2xl sm:rounded-3xl border border-white/90 p-4 sm:p-5 space-y-3 animate-pulse">
                  <div className="h-5 bg-slate-200 rounded w-2/3" />
                  <div className="h-4 bg-slate-100 rounded w-1/2" />
                  <div className="h-20 bg-slate-100 rounded-xl w-full" />
                  <div className="h-9 bg-slate-200 rounded-xl w-full" />
                </div>
              ))}
            </div>
          ) : filteredDoctors.length === 0 ? (
            <div className="bg-white/85 backdrop-blur-md rounded-2xl border border-white/90 p-8 sm:p-10 text-center space-y-3">
              <p className="text-slate-600 text-sm">No healthcare providers match your current search or location filter.</p>
              <button
                type="button"
                onClick={() => {
                  setActiveSpecId('');
                  setDoctorSearch('');
                  setCityFilter('');
                  setAvailableOnly(false);
                }}
                className="btn-secondary text-xs"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 min-[920px]:grid-cols-3 gap-4 lg:gap-5 items-stretch">
                {(showAllDoctors ? filteredDoctors : filteredDoctors.slice(0, 6)).map((d, idx) => {
                  const initials = (d.name || 'DR')
                    .replace(/^Dr\.?\s*/i, '')
                    .split(' ')
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((p) => p[0])
                    .join('')
                    .toUpperCase();
                  const locationText = d.city || d.clinicLocation || 'Online & Clinic';
                  const languagesText = (d.languages || []).join(', ') || 'English, Hindi';
                  const consultModes =
                    d.nextAvailableSlot?.mode === 'IN_CLINIC'
                      ? 'In-Clinic / Online'
                      : 'Online / In-Clinic';
                  const slotModeLabel = d.nextAvailableSlot?.mode === 'IN_CLINIC' ? 'In-Clinic' : 'Video';
                  const availabilityText = d.nextAvailableSlot
                    ? new Date(d.nextAvailableSlot.start).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : 'Next Available Slot';

                  return (
                    <motion.article
                      key={d.id}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3, delay: Math.min(idx * 0.04, 0.2), ease: [0.22, 1, 0.36, 1] }}
                      className="group relative h-full bg-white/85 backdrop-blur-xl rounded-2xl border border-white/90 ring-1 ring-slate-900/[0.06] hover:ring-sky-400/50 overflow-hidden shadow-card hover:shadow-[0_16px_36px_-16px_rgba(2,132,199,0.24)] hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-between min-w-0"
                    >
                      {/* Clean Sky-Blue Top Accent */}
                      <div
                        aria-hidden="true"
                        className="h-[3px] w-full bg-sky-600 opacity-85 group-hover:opacity-100 transition-opacity duration-300 shrink-0"
                      />

                      {/* Compact Frosted Sky Header */}
                      <div className="bg-gradient-to-br from-sky-50/90 to-white/60 px-3.5 py-2.5 border-b border-slate-100">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <div className="relative h-9 w-9 rounded-xl bg-sky-700 text-white flex items-center justify-center font-display font-bold text-xs shadow-sm ring-2 ring-white group-hover:scale-105 transition-transform duration-300 shrink-0">
                              {initials}
                              <span
                                title="Verified Healthcare Professional"
                                className="absolute -bottom-1 -right-1 h-3.5 w-3.5 rounded-full bg-emerald-500 text-white text-[8px] flex items-center justify-center ring-2 ring-white font-bold shadow-sm"
                              >
                                ✓
                              </span>
                            </div>
                            <div className="min-w-0 flex-1">
                              <h3
                                title={d.name}
                                className="font-bold text-slate-900 group-hover:text-sky-900 text-sm leading-tight truncate transition-colors"
                              >
                                {d.name}
                              </h3>
                              <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                                <p title={d.speciality} className="text-[11px] font-semibold text-sky-700 truncate">
                                  {d.speciality}
                                </p>
                                <span className="text-slate-300 text-[10px] shrink-0">&middot;</span>
                                <span className="text-[10px] font-semibold text-slate-500 shrink-0">Verified</span>
                              </div>
                            </div>
                          </div>

                          {d.rating && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg bg-white text-slate-800 border border-slate-200/80 text-[11px] font-bold shadow-sm shrink-0">
                              <span className="text-amber-500">★</span>
                              <span>{d.rating}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Compact 2x2 Metadata Body */}
                      <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
                        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                          <div className="rounded-lg bg-slate-50/90 group-hover:bg-sky-50/50 border border-slate-200/70 px-2 py-1.5 transition-colors min-w-0">
                            <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-2.5 h-2.5 text-sky-700 shrink-0">
                                <rect x="2" y="7" width="20" height="14" rx="2" />
                                <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" />
                              </svg>
                              <span className="truncate">Exp</span>
                            </div>
                            <div className="font-bold text-slate-800 mt-0.5 truncate">{d.experienceYrs} yrs</div>
                          </div>

                          <div className="rounded-lg bg-slate-50/90 group-hover:bg-sky-50/50 border border-slate-200/70 px-2 py-1.5 transition-colors min-w-0">
                            <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-2.5 h-2.5 text-sky-700 shrink-0">
                                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0Z" />
                                <circle cx="12" cy="10" r="3" />
                              </svg>
                              <span className="truncate">Location</span>
                            </div>
                            <div title={locationText} className="font-semibold text-slate-800 mt-0.5 truncate">
                              {locationText}
                            </div>
                          </div>

                          <div className="rounded-lg bg-slate-50/90 group-hover:bg-sky-50/50 border border-slate-200/70 px-2 py-1.5 transition-colors min-w-0">
                            <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-2.5 h-2.5 text-sky-700 shrink-0">
                                <circle cx="12" cy="12" r="10" />
                                <path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                              </svg>
                              <span className="truncate">Languages</span>
                            </div>
                            <div title={languagesText} className="text-slate-700 font-medium mt-0.5 truncate">
                              {languagesText}
                            </div>
                          </div>

                          <div className="rounded-lg bg-slate-50/90 group-hover:bg-sky-50/50 border border-slate-200/70 px-2 py-1.5 transition-colors min-w-0">
                            <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-2.5 h-2.5 text-sky-700 shrink-0">
                                <polygon points="23 7 16 12 23 17 23 7" />
                                <rect x="1" y="5" width="15" height="14" rx="2" />
                              </svg>
                              <span className="truncate">Mode</span>
                            </div>
                            <div title={consultModes} className="text-slate-700 font-semibold mt-0.5 truncate">
                              {consultModes}
                            </div>
                          </div>
                        </div>

                        {/* Slim Live Availability Strip */}
                        <div className="rounded-lg bg-sky-50/85 border border-sky-200/80 px-2.5 py-1.5 flex items-center justify-between gap-2 min-w-0">
                          <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 shrink-0">
                            <span className="relative flex h-2 w-2 shrink-0">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                            </span>
                            <span>Next</span>
                          </span>
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-sky-900 min-w-0">
                            <span className="truncate">{availabilityText}</span>
                            {d.nextAvailableSlot && (
                              <span className="rounded bg-white border border-sky-200 px-1.5 py-0.5 text-[9.5px] font-semibold text-sky-700 shrink-0">
                                {slotModeLabel}
                              </span>
                            )}
                          </span>
                        </div>
                      </div>

                      {/* Compact Fee & Action Footer */}
                      <div className="px-3.5 py-2.5 bg-white/75 border-t border-slate-100 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-slate-500 truncate">
                            Fee <span className="text-sky-700 font-semibold">&middot; Instant ℞</span>
                          </span>
                          <span className="text-base sm:text-lg font-extrabold text-slate-900 font-display tracking-tight shrink-0">
                            ₹{Number(d.fee || 499).toFixed(0)}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setProfileDoctor(d)}
                            className="min-h-[36px] rounded-xl border border-slate-200 bg-white hover:bg-sky-50 hover:border-sky-300 text-slate-800 hover:text-sky-900 px-2.5 py-1.5 text-[11px] font-bold shadow-sm transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
                          >
                            View Profile
                          </button>
                          <button
                            type="button"
                            onClick={() => handleBookDoctor(d)}
                            className="group/btn relative overflow-hidden min-h-[36px] rounded-xl bg-sky-700 hover:bg-sky-800 text-white px-2.5 py-1.5 text-[11px] font-bold shadow-sm hover:shadow-md transition-all active:scale-[0.98] cursor-pointer inline-flex items-center justify-center gap-1 whitespace-nowrap"
                          >
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/25 to-transparent group-hover/btn:translate-x-[320%] transition-transform duration-700 ease-out"
                            />
                            <span className="relative z-10">Book Now</span>
                            <span className="relative z-10 inline-block group-hover/btn:translate-x-0.5 transition-transform">&rarr;</span>
                          </button>
                        </div>
                      </div>
                    </motion.article>
                  );
                })}
              </div>

              {filteredDoctors.length > 6 && (
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => setShowAllDoctors((v) => !v)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-white/90 ring-1 ring-slate-900/[0.06] bg-white/85 hover:bg-white hover:ring-sky-300 text-xs sm:text-sm font-semibold text-slate-700 hover:text-sky-900 shadow-sm transition-colors cursor-pointer"
                  >
                    <span>
                      {showAllDoctors
                        ? 'Show Fewer Providers'
                        : `View All ${filteredDoctors.length} Providers (+${filteredDoctors.length - 6} more)`}
                    </span>
                    <span>{showAllDoctors ? '↑' : '↓'}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 5. HEALTHCARE SPECIALITIES & SERVICES (#specialities) */}
      <section id="specialities" className="relative z-10 scroll-mt-16 sm:scroll-mt-20 py-14 sm:py-20 px-4 sm:px-6 lg:px-8 bg-white/55 backdrop-blur-sm border-y border-white/85">
        <div className="max-w-7xl mx-auto space-y-8">
          <SectionHeader
            eyebrow="Healthcare Specialities & Services"
            title="Explore Healthcare by Speciality"
            description="Find the right healthcare support across medical specialities and services. Connect with doctors and healthcare providers for consultations, diagnosis, treatment and ongoing care."
            action={
              <button
                type="button"
                onClick={() => goToPatientRoute('/patient/doctors')}
                className="text-sm font-semibold text-sky-700 hover:text-sky-900 hover:underline cursor-pointer"
              >
                See All Specialities &rarr;
              </button>
            }
          />

          <div className="flex flex-wrap justify-center gap-3 sm:gap-4 items-stretch">
            {visibleSpecialities.map((spec) => (
              <div
                key={spec.name}
                onClick={() => handleExploreSpeciality(spec.name)}
                className="w-[calc((100%-0.75rem)/2)] sm:w-[calc((100%-1rem)/2)] min-[920px]:w-[calc((100%-2rem)/3)] bg-white/85 backdrop-blur-md rounded-2xl border border-white/90 ring-1 ring-slate-900/[0.06] hover:ring-sky-300/90 hover:bg-white p-3.5 sm:p-4 xl:p-5 transition-all duration-200 cursor-pointer flex flex-col justify-between gap-3 sm:gap-4 shadow-sm hover:shadow-md hover:-translate-y-0.5 group min-w-0"
              >
                <div className="flex flex-col items-start text-left sm:flex-row sm:items-start gap-2.5 sm:gap-3.5">
                  <span className="h-10 w-10 sm:h-11 sm:w-11 rounded-xl sm:rounded-2xl bg-sky-50 border border-sky-200/80 text-sky-700 group-hover:bg-sky-700 group-hover:border-sky-700 group-hover:text-white flex items-center justify-center shrink-0 transition-all shadow-sm">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
                      <path d={spec.icon} />
                    </svg>
                  </span>
                  <div className="space-y-1 min-w-0 flex-1 w-full">
                    <h3 className="text-[13px] sm:text-base font-bold text-slate-900 group-hover:text-sky-900 transition-colors leading-snug break-words">
                      {spec.name}
                    </h3>
                    <p className="text-[11px] sm:text-[13px] text-slate-600 leading-relaxed line-clamp-3 sm:line-clamp-none">
                      {spec.desc}
                    </p>
                  </div>
                </div>
                <div className="pt-2.5 sm:pt-3 border-t border-slate-200/70 flex items-center justify-between gap-1.5 sm:gap-2 text-[11px] sm:text-xs font-semibold text-sky-700">
                  <span className="leading-snug truncate sm:whitespace-normal">{spec.cta}</span>
                  <span className="h-5 w-5 sm:h-6 sm:w-6 rounded-full bg-sky-50 text-sky-700 group-hover:bg-sky-700 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                    &rarr;
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Clean Show All / Collapse Toggle */}
          <div className="text-center pt-1">
            <button
              type="button"
              onClick={() => setShowAllSpecialities((v) => !v)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-white/90 ring-1 ring-slate-900/[0.06] bg-white/85 backdrop-blur-md hover:bg-white text-xs sm:text-sm font-semibold text-slate-700 hover:text-sky-900 shadow-sm transition-colors cursor-pointer"
            >
              <span>
                {showAllSpecialities
                  ? 'Show Featured Specialities'
                  : `Explore All ${SPECIALITY_DIRECTORY.length} Specialities (+${SPECIALITY_DIRECTORY.length - 6} more)`}
              </span>
              <span>{showAllSpecialities ? '↑' : '↓'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* 6. YOUR HEALTHCARE, OUR PRIORITY (#post-query) */}
      <section id="post-query" className="relative z-10 scroll-mt-16 sm:scroll-mt-20 py-12 sm:py-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto bg-white/85 backdrop-blur-xl rounded-2xl sm:rounded-3xl border border-white/90 ring-1 ring-slate-900/[0.06] overflow-hidden shadow-card">
          <div className="h-1 w-full bg-sky-600" />
          <div className="p-4 sm:p-8 lg:p-10">
            <div className="grid grid-cols-1 min-[920px]:grid-cols-12 gap-7 lg:gap-10 items-start">
              <div className="min-[920px]:col-span-5 space-y-4 min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-sky-700">
                  Your Healthcare, Our Priority
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 font-display leading-snug">
                  Not Sure Where to Start? We&apos;re Here to Guide You.
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Describe your health concern or healthcare requirement in simple words. ArogyaDisha helps you explore relevant medical specialities and healthcare services for yourself and your family.
                </p>

                <div className="space-y-2.5 pt-1">
                  <div className="text-xs font-semibold text-slate-500">Try an example:</div>
                  <div className="flex flex-wrap justify-center gap-2 min-[920px]:flex-col min-[920px]:flex-nowrap items-stretch">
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
                          className={`w-[calc((100%-0.5rem)/2)] min-[920px]:w-full text-left px-3 py-2.5 rounded-xl border text-[11px] sm:text-xs transition-all cursor-pointer flex flex-col items-start justify-between min-[920px]:flex-row min-[920px]:items-center gap-2 min-[920px]:gap-3 ${
                            active
                              ? 'bg-sky-50 border-sky-300 text-sky-950 font-semibold shadow-sm'
                              : 'bg-white/80 border-slate-200/80 text-slate-700 hover:bg-white hover:border-sky-300'
                          }`}
                        >
                          <span className="leading-snug">{item.label}</span>
                          <span className="inline-flex items-center max-w-full rounded-full bg-white border border-sky-200/80 px-2 py-0.5 text-[10px] sm:text-[11px] text-sky-700 shrink-0 font-semibold leading-tight">
                            <span className="truncate">{item.speciality}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="min-[920px]:col-span-7 min-w-0">
                <form
                  onSubmit={handleQuerySubmit}
                  className="bg-sky-50/55 backdrop-blur-md rounded-2xl border border-sky-100 p-4 sm:p-6 lg:p-7 space-y-4 shadow-sm"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start sm:items-center justify-between flex-wrap gap-2">
                      <h3 className="text-base sm:text-lg font-bold text-slate-900 font-display">
                        Tell Us What You Need Help With
                      </h3>
                      {selectedConcern && (
                        <span className="text-[11px] font-semibold text-sky-800 bg-white px-2.5 py-1 rounded-full border border-sky-200">
                          Suggested: {selectedConcern.speciality}
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-slate-600">
                      Describe what you or your family member is experiencing.
                    </p>
                  </div>

                  <textarea
                    rows={5}
                    value={queryText}
                    onChange={(e) => setQueryText(e.target.value)}
                    placeholder="Write your symptoms, healthcare requirements, how long you have experienced them, and any questions for a healthcare professional..."
                    className="input bg-white rounded-xl text-sm leading-relaxed py-3 border-slate-200 focus:border-sky-500"
                  />

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                    <span className="text-xs text-slate-500">
                      Your information will be handled according to our privacy policy.
                    </span>
                    <button
                      type="submit"
                      className="w-full sm:w-auto min-h-[44px] rounded-xl bg-sky-700 hover:bg-sky-800 text-white px-5 py-3 text-sm font-semibold shadow-sm hover:shadow-md transition-all cursor-pointer shrink-0"
                    >
                      Find Relevant Healthcare Support &rarr;
                    </button>
                  </div>

                  <p className="text-[11px] text-slate-500 leading-relaxed pt-2.5 border-t border-slate-200/80">
                    This feature helps guide you towards relevant healthcare services. It does not provide a medical diagnosis or replace professional medical advice.
                  </p>
                </form>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. HOW AROGYADISHA WORKS & CONNECTED ECOSYSTEM (#how-it-works) */}
      <section id="how-it-works" className="relative z-10 scroll-mt-16 sm:scroll-mt-20 py-14 sm:py-20 px-4 sm:px-6 lg:px-8 bg-white/55 backdrop-blur-sm border-t border-white/85">
        <div className="max-w-7xl mx-auto space-y-14 sm:space-y-16">
          {/* 4 Simple Steps */}
          <div className="space-y-7 sm:space-y-8">
            <SectionHeader
              eyebrow="Simple, Connected & Accessible Healthcare"
              title="How ArogyaDisha Works"
              description="Your healthcare journey, simplified. Discover healthcare providers, explore services, connect with professionals and manage your healthcare needs through one connected platform."
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 min-[920px]:grid-cols-4 gap-3.5 sm:gap-4 items-stretch">
              {HOW_IT_WORKS_STEPS.map((step) => (
                <div
                  key={step.num}
                  className="relative h-full overflow-hidden bg-white/85 backdrop-blur-md rounded-2xl border border-white/90 ring-1 ring-slate-900/[0.06] p-4 xl:p-5 space-y-3 shadow-sm hover:ring-sky-300/90 hover:shadow-md hover:-translate-y-0.5 transition-all flex flex-col"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex h-9 w-9 rounded-xl bg-sky-700 text-white font-mono font-bold text-xs items-center justify-center shadow-sm">
                      {step.num}
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Step {step.num}
                    </span>
                  </div>
                  <h3 className="font-bold text-slate-900 text-base font-display leading-snug">{step.title}</h3>
                  <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed">{step.desc}</p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
              {HOW_IT_WORKS_EXTRA.map((item) => (
                <div
                  key={item.title}
                  className="rounded-2xl bg-sky-50/80 backdrop-blur-md border border-sky-200/80 p-4 sm:px-5 sm:py-4 flex items-start gap-3.5 shadow-sm"
                >
                  <span className="h-8 w-8 rounded-xl bg-sky-700 text-white flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 shadow-sm">
                    ✓
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-bold text-slate-900 text-sm sm:text-[15px] leading-snug">{item.title}</h3>
                    <p className="text-xs sm:text-[13px] text-slate-600 mt-1 leading-relaxed">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Connected Ecosystem — Clean Tabbed Showcase (All 19 Features, Zero Clutter) */}
          <div className="pt-10 sm:pt-12 border-t border-white/80 space-y-6 sm:space-y-7">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
              <div className="max-w-2xl space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-sky-700">
                  Connected Ecosystem
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 font-display">
                  Your Healthcare. Your Family. All Connected.
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Discover a connected digital healthcare ecosystem designed to simplify healthcare access, improve coordination and help you manage your family&apos;s healthcare needs through one platform.
                </p>
              </div>

              {/* Clean Frosted Segmented Tabs */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar shrink-0">
                {ECOSYSTEM_TABS.map((t) => {
                  const active = ecosystemTab === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setEcosystemTab(t.key)}
                      className={`px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap border transition-all cursor-pointer shrink-0 ${
                        active
                          ? 'bg-sky-700 text-white border-sky-700 shadow-sm'
                          : 'bg-white/85 backdrop-blur-sm text-slate-700 border-white/90 ring-1 ring-slate-200/80 hover:bg-white hover:text-sky-900'
                      }`}
                    >
                      {t.label}{' '}
                      <span className={`ml-1 text-[10px] ${active ? 'text-sky-100' : 'text-slate-400'}`}>
                        {t.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 min-[920px]:grid-cols-3 gap-3.5 sm:gap-4 items-stretch">
              {visibleEcosystem.map((feat) => (
                <div
                  key={feat.title}
                  onClick={() => (feat.path ? goToPatientRoute(feat.path) : openNetworkModal('Healthcare Partner'))}
                  className="h-full p-4 xl:p-5 rounded-2xl bg-white/85 backdrop-blur-md border border-white/90 ring-1 ring-slate-900/[0.06] hover:ring-sky-300/90 hover:bg-white transition-all duration-200 cursor-pointer flex flex-col justify-between space-y-3.5 shadow-sm hover:shadow-md hover:-translate-y-0.5 group min-w-0"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                          feat.live
                            ? 'bg-sky-50 text-sky-800 border border-sky-200'
                            : 'bg-slate-100 text-slate-600 border border-slate-200'
                        }`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${feat.live ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                        {feat.live ? 'Active' : 'Network'}
                      </span>
                    </div>
                    <h3 className="font-bold text-slate-900 text-[15px] sm:text-sm leading-snug group-hover:text-sky-900 transition-colors">
                      {feat.title}
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{feat.desc}</p>
                  </div>
                  <div className="pt-2.5 border-t border-slate-200/70 flex items-center justify-between text-xs font-semibold text-sky-700">
                    <span>{feat.live ? 'Open feature' : 'Learn more'}</span>
                    <span className="group-hover:translate-x-0.5 transition-transform">&rarr;</span>
                  </div>
                </div>
              ))}
            </div>

            {/* National Vision Strip — Executive Deep Sky-Slate Banner */}
            <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-gradient-to-r from-slate-900 via-sky-950 to-slate-900 text-white p-5 sm:px-10 sm:py-9 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-lg border border-white/10">
              <div aria-hidden="true" className="pointer-events-none absolute -top-12 right-12 h-40 w-40 rounded-full bg-sky-400/20 blur-2xl" />
              <div className="relative space-y-1.5 min-w-0">
                <div className="text-lg sm:text-2xl font-bold font-display text-white leading-snug">
                  ArogyaDisha – Digital Healthcare Platform for the Nation.
                </div>
                <p className="text-xs sm:text-sm text-sky-200 font-medium">
                  Connecting Patients. Empowering Providers. Simplifying Healthcare.
                </p>
              </div>
              <button
                type="button"
                onClick={() => goToRoleLogin('patient')}
                className="relative w-full sm:w-auto min-h-[44px] rounded-xl bg-white text-slate-900 hover:bg-sky-50 px-5 py-2.5 text-xs sm:text-sm font-bold shadow-sm transition-colors self-stretch sm:self-start md:self-auto shrink-0 cursor-pointer"
              >
                Get Started &rarr;
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 8. WHAT WE DO & OUR COMMITMENT TO EVERYONE (#what-we-do & #our-focus) */}
      <section id="what-we-do" className="scroll-mt-16 sm:scroll-mt-20 relative z-10 py-14 sm:py-20 px-4 sm:px-6 lg:px-8 bg-slate-950 text-white overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 -left-16 w-96 h-96 rounded-full bg-sky-500/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 right-0 w-96 h-96 rounded-full bg-sky-400/10 blur-3xl"
        />
        <div className="relative max-w-7xl mx-auto space-y-12 sm:space-y-14">
          <div className="grid grid-cols-1 min-[920px]:grid-cols-12 gap-8 lg:gap-12 items-start">
            <div className="min-[920px]:col-span-5 space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-sky-300">
                What We Do
              </p>
              <h2 className="text-3xl sm:text-4xl font-bold font-display leading-tight text-white">
                Connecting Healthcare.
                <br />
                <span className="text-sky-400">
                  Empowering Patients.
                </span>
              </h2>
            </div>

            <div className="min-[920px]:col-span-7 space-y-4 text-sm sm:text-[15px] text-slate-300 leading-relaxed">
              <p>
                <strong className="text-white">ArogyaDisha</strong> is a digital healthcare platform designed to make healthcare more accessible, connected and convenient. We aim to bring patients, doctors, hospitals, clinics, diagnostic centres, pharmacies and other healthcare service providers together through one integrated platform.
              </p>
              <p>
                Healthcare should not be fragmented or difficult to navigate. Our vision is to simplify the patient journey by helping individuals discover relevant medical professionals, explore healthcare services, manage health information and connect with the right healthcare support.
              </p>
              <p>
                From doctor discovery and digital consultations to medical records, diagnostic services, emergency assistance and family healthcare management, ArogyaDisha is working towards building a connected healthcare ecosystem that puts people and their healthcare needs first.
              </p>
              <p className="text-sky-300 font-medium">
                Our mission is to make trusted healthcare services more accessible, coordinated and convenient for everyone.
              </p>
            </div>
          </div>

          <div id="our-focus" className="scroll-mt-20 sm:scroll-mt-24 pt-10 border-t border-white/10 space-y-7">
            <SectionHeader
              dark
              eyebrow="Our Commitment to Everyone"
              title="The Right Care. The Right Connection. One Healthcare Ecosystem."
              action={
                <button
                  type="button"
                  onClick={() => scrollToSection('doctors-directory')}
                  className="w-full sm:w-auto min-h-[42px] rounded-xl bg-sky-600 hover:bg-sky-500 text-white px-5 py-2.5 text-xs sm:text-sm font-semibold shadow-sm transition-all cursor-pointer"
                >
                  Explore Healthcare Services &rarr;
                </button>
              }
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
              {COMMITMENT_CARDS.map((item) => (
                <div
                  key={item.title}
                  onClick={() => {
                    if (item.route) {
                      goToPatientRoute(item.route);
                    } else if (item.category) {
                      setActiveCategory(item.category);
                      scrollToSection('doctors-directory');
                    } else {
                      setActiveCategory('Doctors');
                      scrollToSection(item.target || 'doctors-directory');
                    }
                  }}
                  className="p-4 sm:p-6 rounded-2xl bg-white/[0.06] backdrop-blur-md hover:bg-white/[0.1] border border-white/10 hover:border-sky-400/50 transition-all duration-200 cursor-pointer space-y-3.5 flex flex-col justify-between group min-w-0"
                >
                  <div className="flex items-start gap-3 sm:gap-3.5">
                    <span className="h-10 w-10 rounded-xl bg-sky-500/15 border border-sky-400/30 text-sky-300 flex items-center justify-center shrink-0">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
                        <path d={item.icon} />
                      </svg>
                    </span>
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <h3 className="font-bold text-white text-[15px] sm:text-base leading-snug">{item.title}</h3>
                      <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{item.desc}</p>
                    </div>
                  </div>
                  <div className="pt-2.5 border-t border-white/10 sm:border-0 sm:pt-0 sm:pl-[54px] flex items-center justify-between sm:justify-start gap-2 text-sky-300 text-xs sm:text-sm font-semibold">
                    <span>{item.cta}</span>
                    <span className="inline-block group-hover:translate-x-0.5 transition-transform">&rarr;</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
      </main>

      {/* 9. EXECUTIVE SKY-GLASS 5-COLUMN FOOTER */}
      <footer className="relative z-10 overflow-hidden bg-gradient-to-b from-slate-950 via-[#071526] to-[#040B16] text-slate-300 pt-10 sm:pt-16 pb-7 sm:pb-10 px-3.5 sm:px-6 lg:px-8 border-t border-sky-400/20">
        {/* Top Luminous Sky-Blue Accent Line & Subtle Ambient Glows */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-sky-400/60 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-sky-500/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 right-0 h-80 w-80 rounded-full bg-sky-400/10 blur-3xl"
        />

        <div className="relative max-w-7xl mx-auto space-y-7 sm:space-y-12">
          {/* Top Frosted Glass Action Strip */}
          <div className="rounded-2xl sm:rounded-3xl bg-white/[0.05] backdrop-blur-xl border border-white/10 p-4 sm:px-7 sm:py-6 flex flex-col min-[920px]:flex-row min-[920px]:items-center justify-between gap-4 shadow-[0_16px_40px_-20px_rgba(2,132,199,0.35)]">
            <div className="space-y-1 min-w-0">
              <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.14em] text-sky-300">
                Connected Care Across India
              </p>
              <h3 className="text-base sm:text-xl font-bold font-display text-white leading-snug">
                Ready to consult a specialist or partner with ArogyaDisha?
              </h3>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                Book an appointment in minutes or onboard your clinic, hospital, diagnostic centre, or pharmacy.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:flex sm:flex-row items-stretch sm:items-center gap-2 sm:gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => goToPatientRoute('/patient/book')}
                className="min-h-[42px] sm:min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white px-3 sm:px-5 py-2.5 text-[11px] min-[400px]:text-xs sm:text-sm font-semibold shadow-sm transition-all cursor-pointer whitespace-nowrap"
              >
                <span>Book Appointment</span>
                <span aria-hidden="true">&rarr;</span>
              </button>
              <button
                type="button"
                onClick={() => openNetworkModal('Healthcare Partner')}
                className="min-h-[42px] sm:min-h-[44px] inline-flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white px-3 sm:px-5 py-2.5 text-[11px] min-[400px]:text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap"
              >
                Join Our Network
              </button>
            </div>
          </div>

          {/* Main 5-Column Grid (Brand Full-Width + 2x2 Frosted Cards on Phone, 5 Columns on Desktop) */}
          <div className="grid grid-cols-2 min-[920px]:grid-cols-12 gap-3 sm:gap-5 min-[920px]:gap-7 items-stretch">
            {/* Brand Frosted Card */}
            <div className="col-span-2 min-[920px]:col-span-4">
              <div className="h-full rounded-2xl bg-white/[0.04] backdrop-blur-md border border-white/10 p-4 sm:p-6 space-y-3.5 sm:space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center rounded-xl bg-white/95 px-3 py-1.5 sm:px-3.5 sm:py-2 shadow-sm">
                    <ArogyaDishaWordmark className="h-7 sm:h-8 w-auto" primaryColor="#0F172A" accentColor="#0369A1" />
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/15 border border-sky-400/25 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-sky-200 min-[920px]:hidden">
                    <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
                    National Platform
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="hidden min-[920px]:inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
                    Digital Healthcare Platform for the Nation
                  </div>
                  <p className="text-xs sm:text-[13px] text-slate-400 leading-relaxed">
                    Connecting patients, doctors, hospitals, clinics and healthcare service providers through one integrated digital healthcare ecosystem.
                  </p>
                </div>

                <div className="pt-2.5 border-t border-white/10 grid grid-cols-1 min-[440px]:grid-cols-2 min-[920px]:grid-cols-1 gap-2 text-xs">
                  <a
                    href="mailto:connect@arogyadisha.com"
                    className="flex items-center gap-2 rounded-xl bg-white/[0.04] hover:bg-sky-500/15 border border-white/10 hover:border-sky-400/40 px-2.5 py-2 text-slate-200 hover:text-white transition-all min-w-0"
                  >
                    <span className="h-7 w-7 rounded-lg bg-sky-500/15 text-sky-300 flex items-center justify-center shrink-0">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
                        <rect x="2" y="4" width="20" height="16" rx="2" />
                        <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                      </svg>
                    </span>
                    <span className="truncate font-medium text-[11px] sm:text-xs">connect@arogyadisha.com</span>
                  </a>
                  <a
                    href="https://www.arogyadisha.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 rounded-xl bg-white/[0.04] hover:bg-sky-500/15 border border-white/10 hover:border-sky-400/40 px-2.5 py-2 text-slate-200 hover:text-white transition-all min-w-0"
                  >
                    <span className="h-7 w-7 rounded-lg bg-sky-500/15 text-sky-300 flex items-center justify-center shrink-0">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
                        <circle cx="12" cy="12" r="10" />
                        <path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                      </svg>
                    </span>
                    <span className="truncate font-medium text-[11px] sm:text-xs">www.arogyadisha.com</span>
                  </a>
                </div>
              </div>
            </div>

            {/* Quick Links */}
            <div className="col-span-1 min-[920px]:col-span-2 rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3.5 sm:p-4 min-[920px]:rounded-none min-[920px]:bg-transparent min-[920px]:border-0 min-[920px]:p-0 min-[920px]:pt-1 space-y-3 min-w-0">
              <div className="space-y-1.5">
                <div className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-white">Quick Links</div>
                <div className="h-0.5 w-7 rounded-full bg-sky-500" />
              </div>
              <ul className="space-y-2 text-[11.5px] sm:text-[13px] text-slate-400">
                <li>
                  <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="block w-full text-left leading-snug py-0.5 hover:text-sky-300 transition-colors cursor-pointer">
                    Home
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => scrollToSection('what-we-do')} className="block w-full text-left leading-snug py-0.5 hover:text-sky-300 transition-colors cursor-pointer">
                    About Us
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => { setActiveCategory('Doctors'); scrollToSection('doctors-directory'); }} className="block w-full text-left leading-snug py-0.5 hover:text-sky-300 transition-colors cursor-pointer">
                    Doctors
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => { setActiveCategory('All Services'); scrollToSection('doctors-directory'); }} className="block w-full text-left leading-snug py-0.5 hover:text-sky-300 transition-colors cursor-pointer">
                    Healthcare Services
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => scrollToSection('specialities')} className="block w-full text-left leading-snug py-0.5 hover:text-sky-300 transition-colors cursor-pointer">
                    Medical Specialities
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => scrollToSection('post-query')} className="block w-full text-left leading-snug py-0.5 hover:text-sky-300 transition-colors cursor-pointer">
                    Post a Health Query
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => openNetworkModal('Healthcare Partner')} className="block w-full text-left leading-snug py-0.5 hover:text-sky-300 transition-colors cursor-pointer">
                    Become a Partner
                  </button>
                </li>
                <li>
                  <a href="mailto:connect@arogyadisha.com" className="block w-full text-left leading-snug py-0.5 hover:text-sky-300 transition-colors">
                    Contact Us
                  </a>
                </li>
              </ul>
            </div>

            {/* For Our Network */}
            <div className="col-span-1 min-[920px]:col-span-2 rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3.5 sm:p-4 min-[920px]:rounded-none min-[920px]:bg-transparent min-[920px]:border-0 min-[920px]:p-0 min-[920px]:pt-1 space-y-3 min-w-0">
              <div className="space-y-1.5">
                <div className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-white">For Our Network</div>
                <div className="h-0.5 w-7 rounded-full bg-sky-500" />
              </div>
              <ul className="space-y-2 text-[11.5px] sm:text-[13px] text-slate-400">
                {[
                  { label: 'For Doctors', type: 'Doctor' },
                  { label: 'For Hospitals & Clinics', type: 'Hospital / Clinic' },
                  { label: 'For Diagnostic Centres', type: 'Diagnostic Centre' },
                  { label: 'For Pharmacy Partners', type: 'Pharmacy Partner' },
                  { label: 'For Ambulance Partners', type: 'Ambulance Partner' },
                  { label: 'Become a Healthcare Partner', type: 'Healthcare Partner' },
                ].map((item) => (
                  <li key={item.label}>
                    <button
                      type="button"
                      onClick={() => openNetworkModal(item.type)}
                      className="block w-full text-left leading-snug py-0.5 hover:text-sky-300 transition-colors cursor-pointer"
                    >
                      {item.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            {/* Patient Support */}
            <div className="col-span-1 min-[920px]:col-span-2 rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3.5 sm:p-4 min-[920px]:rounded-none min-[920px]:bg-transparent min-[920px]:border-0 min-[920px]:p-0 min-[920px]:pt-1 space-y-3 min-w-0">
              <div className="space-y-1.5">
                <div className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-white">Patient Support</div>
                <div className="h-0.5 w-7 rounded-full bg-sky-500" />
              </div>
              <ul className="space-y-2 text-[11.5px] sm:text-[13px] text-slate-400">
                <li>
                  <button type="button" onClick={() => goToRoleLogin('patient')} className="block w-full text-left leading-snug py-0.5 hover:text-sky-300 transition-colors cursor-pointer">
                    Patient Login / Sign Up
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => goToPatientRoute('/patient/upload-documents')} className="block w-full text-left leading-snug py-0.5 hover:text-sky-300 transition-colors cursor-pointer">
                    Health Records
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => goToPatientRoute('/patient/past-records')} className="block w-full text-left leading-snug py-0.5 hover:text-sky-300 transition-colors cursor-pointer">
                    Appointments
                  </button>
                </li>
                <li>
                  <a href="mailto:connect@arogyadisha.com" className="block w-full text-left leading-snug py-0.5 hover:text-sky-300 transition-colors">
                    Help &amp; Support
                  </a>
                </li>
              </ul>
            </div>

            {/* Legal & Policies */}
            <div className="col-span-1 min-[920px]:col-span-2 rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3.5 sm:p-4 min-[920px]:rounded-none min-[920px]:bg-transparent min-[920px]:border-0 min-[920px]:p-0 min-[920px]:pt-1 space-y-3 min-w-0">
              <div className="space-y-1.5">
                <div className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-white">Legal &amp; Policies</div>
                <div className="h-0.5 w-7 rounded-full bg-sky-500" />
              </div>
              <ul className="space-y-2 text-[11.5px] sm:text-[13px] text-slate-400">
                {Object.keys(POLICY_COPY).map((policyName) => (
                  <li key={policyName}>
                    <button
                      type="button"
                      onClick={() => setActivePolicy(policyName)}
                      className="block w-full text-left leading-snug py-0.5 hover:text-sky-300 transition-colors cursor-pointer"
                    >
                      {policyName}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Bottom Frosted Initiative & Copyright Glassbar */}
          <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 sm:px-6 sm:py-3.5 flex flex-col min-[920px]:flex-row items-center justify-between gap-2.5 text-center min-[920px]:text-left text-[11px] sm:text-xs text-slate-400">
            <div>© 2026 ArogyaDisha. All Rights Reserved.</div>
            <div className="text-slate-300 leading-relaxed">
              An Initiative by <span className="text-sky-300 font-semibold">KolAb enGineer</span>{' '}
              <span className="hidden sm:inline">|</span>
              <span className="block sm:inline"> Innovation for the Nation.</span>
            </div>
            <div className="w-full min-[920px]:w-auto pt-2 min-[920px]:pt-0 border-t border-white/10 min-[920px]:border-0 flex items-center justify-between min-[920px]:justify-end gap-3">
              <span className="text-slate-400">Connecting Care. Simplifying Healthcare.</span>
              <button
                type="button"
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                aria-label="Back to top"
                title="Back to top"
                className="h-8 px-2.5 min-[920px]:w-8 min-[920px]:px-0 rounded-full bg-white/10 hover:bg-sky-600 border border-white/15 hover:border-sky-500 text-white inline-flex items-center justify-center gap-1 transition-all cursor-pointer shrink-0 text-[11px] font-semibold"
              >
                <span className="min-[920px]:hidden">Top</span>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
                  <path d="m18 15-6-6-6 6" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* DOCTOR QUICK PROFILE MODAL */}
      <AnimatePresence>
        {profileDoctor && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setProfileDoctor(null)}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden"
            >
              <div className="bg-gradient-to-r from-slate-900 to-teal-950 px-6 py-5 text-white flex items-start justify-between gap-3">
                <div>
                  <span className="inline-block px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-[10px] font-bold uppercase tracking-wider">
                    Verified Healthcare Professional
                  </span>
                  <h3 className="text-lg font-bold text-white font-display mt-1.5">{profileDoctor.name}</h3>
                  <p className="text-xs text-emerald-300 font-semibold">{profileDoctor.speciality}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setProfileDoctor(null)}
                  className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                  aria-label="Close profile"
                >
                  ✕
                </button>
              </div>
              <div className="p-6 space-y-4 text-sm text-slate-600">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <div className="text-slate-400">Experience</div>
                    <div className="font-bold text-slate-900 mt-0.5">{profileDoctor.experienceYrs} years</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <div className="text-slate-400">Consultation Fee</div>
                    <div className="font-bold text-slate-900 mt-0.5">₹{Number(profileDoctor.fee || 499).toFixed(0)}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 col-span-2">
                    <div className="text-slate-400">Languages</div>
                    <div className="font-semibold text-slate-800 mt-0.5">
                      {(profileDoctor.languages || []).join(', ') || 'English, Hindi'}
                    </div>
                  </div>
                  {profileDoctor.registrationNo && (
                    <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 col-span-2">
                      <div className="text-slate-400">Medical Registration</div>
                      <div className="font-mono font-semibold text-slate-800 mt-0.5">{profileDoctor.registrationNo}</div>
                    </div>
                  )}
                </div>
                {profileDoctor.bio && <p className="text-xs leading-relaxed text-slate-600">{profileDoctor.bio}</p>}
                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setProfileDoctor(null)}
                    className="btn-secondary flex-1 py-2.5 text-xs font-semibold justify-center rounded-xl"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBookDoctor(profileDoctor)}
                    className="btn-primary flex-1 py-2.5 text-xs font-semibold justify-center rounded-xl"
                  >
                    Book Appointment &rarr;
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* LEGAL / POLICY INFO MODAL */}
      <AnimatePresence>
        {activePolicy && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setActivePolicy(null)}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-2xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-bold text-slate-900 font-display">{activePolicy}</h3>
                <button
                  type="button"
                  onClick={() => setActivePolicy(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                  aria-label="Close policy dialog"
                >
                  ✕
                </button>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">{POLICY_COPY[activePolicy]}</p>
              <div className="pt-2 flex items-center justify-between text-xs text-slate-500 border-t border-slate-100">
                <span>Contact: connect@arogyadisha.com</span>
                <button type="button" onClick={() => setActivePolicy(null)} className="btn-primary !py-1.5 !px-4 text-xs">
                  Close
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* JOIN AROGYADISHA NETWORK MODAL — EXECUTIVE SKY-GLASS PARTNER ONBOARDING */}
      <AnimatePresence>
        {networkModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setNetworkModalOpen(false)}
            className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl bg-white/95 backdrop-blur-2xl rounded-3xl border border-white/90 ring-1 ring-slate-900/10 shadow-[0_28px_80px_-20px_rgba(2,132,199,0.38)] overflow-hidden max-h-[92dvh] flex flex-col"
            >
              {/* Executive Deep Sky-Slate Header */}
              <div className="relative overflow-hidden bg-gradient-to-br from-slate-900 via-sky-950 to-sky-900 px-5 py-5 sm:px-7 sm:py-6 text-white shrink-0">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-16 -right-12 h-48 w-48 rounded-full bg-sky-400/20 blur-3xl"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-16 left-10 h-36 w-36 rounded-full bg-sky-500/15 blur-2xl"
                />

                <div className="relative flex items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/20 border border-sky-400/30 text-sky-200 text-[11px] font-bold uppercase tracking-wider">
                      <span className="h-1.5 w-1.5 rounded-full bg-sky-300 animate-pulse" />
                      ArogyaDisha Partner Network
                    </span>
                    <h3 className="text-xl sm:text-2xl font-bold text-white font-display leading-tight">
                      Join ArogyaDisha Network
                    </h3>
                    <p className="text-xs sm:text-[13px] text-sky-100/80 leading-relaxed max-w-lg">
                      Onboard as a verified doctor, hospital, clinic, diagnostic centre, pharmacy, or ambulance partner. Our admin team verifies credentials and issues official portal access.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setNetworkModalOpen(false)}
                    className="h-9 w-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-slate-200 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    aria-label="Close modal"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="w-4 h-4">
                      <path d="M18 6 6 18M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                {/* 3-Step Onboarding Progress Pill Strip */}
                <div className="relative mt-4 pt-3.5 border-t border-white/10 grid grid-cols-1 min-[420px]:grid-cols-3 gap-2 text-[11px]">
                  {[
                    { num: '01', label: 'Apply Online' },
                    { num: '02', label: 'Admin Verification' },
                    { num: '03', label: 'Portal Access' },
                  ].map((s, idx) => (
                    <div
                      key={s.num}
                      className={`flex items-center gap-2 rounded-xl px-2.5 py-1.5 border ${
                        (!networkSubmittedApp && idx === 0) || (networkSubmittedApp && idx <= 1)
                          ? 'bg-white/15 border-sky-300/40 text-white font-semibold'
                          : 'bg-white/[0.05] border-white/10 text-sky-200/75'
                      }`}
                    >
                      <span className="font-mono text-[10px] font-bold text-sky-300">{s.num}</span>
                      <span className="truncate">{s.label}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Scrollable Modal Body */}
              <div className="p-5 sm:p-7 overflow-y-auto">
                {networkSubmittedApp ? (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="text-center space-y-5 py-3"
                  >
                    <motion.div
                      initial={{ scale: 0.6 }}
                      animate={{ scale: 1 }}
                      transition={{ type: 'spring', stiffness: 320, damping: 20 }}
                      className="mx-auto h-16 w-16 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shadow-sm"
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-8 h-8">
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                    </motion.div>

                    <div className="space-y-1.5 max-w-md mx-auto">
                      <span className="inline-block rounded-full bg-sky-100 border border-sky-200 px-3 py-0.5 font-mono text-xs font-bold text-sky-900">
                        Ref: {networkSubmittedApp.reference}
                      </span>
                      <h4 className="text-xl font-bold text-slate-900 font-display">
                        Partner Application Received
                      </h4>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        Thank you, <strong className="text-slate-900">{networkSubmittedApp.name}</strong>. Your application is queued for our ArogyaDisha admin team. We will verify your credentials and contact you on <strong className="text-slate-800">{networkSubmittedApp.email}</strong>.
                      </p>
                    </div>

                    {/* Submitted Summary Card */}
                    <div className="max-w-md mx-auto rounded-2xl bg-sky-50/75 border border-sky-200/80 p-4 text-left grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Category</span>
                        <span className="font-bold text-slate-900">{networkSubmittedApp.partnerType}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Mobile</span>
                        <span className="font-mono font-bold text-slate-900">{networkSubmittedApp.mobile}</span>
                      </div>
                      <div className="col-span-2">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Email</span>
                        <span className="font-semibold text-sky-800 break-all">{networkSubmittedApp.email}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Registration No.</span>
                        <span className="font-semibold text-slate-900">{networkSubmittedApp.registrationNo}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">City</span>
                        <span className="font-semibold text-slate-800">
                          {[networkSubmittedApp.city, networkSubmittedApp.state].filter(Boolean).join(', ')}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setNetworkModalOpen(false)}
                        className="min-h-[44px] rounded-xl bg-sky-700 hover:bg-sky-800 text-white px-6 py-2.5 text-sm font-semibold shadow-sm transition-colors cursor-pointer"
                      >
                        Done
                      </button>
                      {networkSubmittedApp.partnerType === 'Doctor' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setNetworkModalOpen(false);
                            goToRoleLogin('doctor');
                          }}
                          className="min-h-[44px] rounded-xl border border-slate-200 bg-white hover:bg-sky-50 hover:border-sky-300 text-slate-800 hover:text-sky-900 px-5 py-2.5 text-sm font-semibold transition-colors cursor-pointer"
                        >
                          Doctor Portal Sign In &rarr;
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openNetworkModal(networkSubmittedApp.partnerType)}
                          className="min-h-[44px] rounded-xl border border-slate-200 bg-white hover:bg-sky-50 hover:border-sky-300 text-slate-800 hover:text-sky-900 px-5 py-2.5 text-sm font-semibold transition-colors cursor-pointer"
                        >
                          Submit Another Request
                        </button>
                      )}
                    </div>
                  </motion.div>
                ) : (
                  <form onSubmit={handleNetworkSubmit} className="space-y-4">
                    {networkError && (
                      <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-rose-700 flex items-start gap-2">
                        <span className="shrink-0">⚠️</span>
                        <span>{networkError}</span>
                      </div>
                    )}

                    {/* Interactive Visual Partner Category Selector */}
                    <div className="space-y-2">
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                        Select Partner Category *
                      </label>
                      <div className="flex flex-wrap gap-1.5 sm:gap-2">
                        {[
                          { label: 'Doctor', icon: 'M4 4v5a4 4 0 0 0 8 0V4M8 13v3a4 4 0 0 0 8 0v-2' },
                          { label: 'Hospital / Clinic', icon: 'M3 21h18M5 21V7l7-4 7 4v14M9 21v-4h6v4' },
                          { label: 'Diagnostic Centre', icon: 'M9 3h6M10 3v6l-4.5 7.5A2 2 0 0 0 7.2 20h9.6a2 2 0 0 0 1.7-3.5L14 9V3' },
                          { label: 'Pharmacy Partner', icon: 'M10.5 20.5 3.5 13.5a4.95 4.95 0 1 1 7-7l7 7a4.95 4.95 0 1 1-7 7Z' },
                          { label: 'Ambulance Partner', icon: 'M12 5v14M5 12h14' },
                          { label: 'Home Healthcare', icon: 'M3 10.5 12 3l9 7.5V21a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-10.5Z' },
                          { label: 'Healthcare Partner', icon: 'M12 2 3 7v6c0 5 4 8.5 9 9 5-.5 9-4 9-9V7l-9-5Z' },
                        ].map((cat) => {
                          const active = networkForm.partnerType === cat.label;
                          return (
                            <button
                              key={cat.label}
                              type="button"
                              onClick={() => selectPartnerType(cat.label)}
                              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                                active
                                  ? 'bg-sky-700 text-white border-sky-700 shadow-sm'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-sky-50 hover:border-sky-300 hover:text-sky-900'
                              }`}
                            >
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5 shrink-0">
                                <path d={cat.icon} />
                              </svg>
                              <span>{cat.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Structured Frosted Input Container */}
                    <div className="rounded-2xl bg-sky-50/50 border border-sky-100 p-4 sm:p-5 space-y-3.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className="label text-slate-700">{activePartnerMeta.nameLabel}</label>
                          <input
                            type="text"
                            required
                            className="input bg-white text-sm py-2.5 rounded-xl border-slate-200 focus:border-sky-500"
                            placeholder={activePartnerMeta.namePlaceholder}
                            value={networkForm.name}
                            onChange={(e) => setNetworkForm((f) => ({ ...f, name: e.target.value }))}
                          />
                        </div>
                        <div>
                          <label className="label text-slate-700">{activePartnerMeta.serviceLabel}</label>
                          <select
                            className="input bg-white text-sm py-2.5 rounded-xl border-slate-200 focus:border-sky-500"
                            value={networkForm.speciality}
                            onChange={(e) => setNetworkForm((f) => ({ ...f, speciality: e.target.value }))}
                          >
                            {activePartnerMeta.serviceOptions.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className="label text-slate-700">Email Address *</label>
                          <input
                            type="email"
                            required
                            autoComplete="email"
                            className="input bg-white text-sm py-2.5 rounded-xl border-slate-200 focus:border-sky-500"
                            placeholder={networkForm.partnerType === 'Doctor' ? 'e.g. dr.amit@clinic.com' : 'e.g. contact@organization.com'}
                            value={networkForm.email}
                            onChange={(e) => setNetworkForm((f) => ({ ...f, email: e.target.value }))}
                          />
                        </div>
                        <div>
                          <label className="label text-slate-700">Mobile Number *</label>
                          <div className="flex rounded-xl bg-white border border-slate-200 overflow-hidden focus-within:ring-2 focus-within:ring-sky-500/20 focus-within:border-sky-500 transition-all">
                            <div className="flex items-center px-3 bg-sky-50/80 text-xs font-bold text-sky-900 border-r border-slate-200 select-none shrink-0">
                              +91
                            </div>
                            <input
                              type="tel"
                              maxLength={10}
                              required
                              className="min-w-0 w-full flex-1 bg-transparent px-3 py-2.5 text-sm font-medium text-slate-900 focus:outline-none placeholder:text-slate-400"
                              placeholder="10-digit mobile number"
                              value={networkForm.mobile}
                              onChange={(e) =>
                                setNetworkForm((f) => ({
                                  ...f,
                                  mobile: e.target.value.replace(/[^\d]/g, '').slice(0, 10),
                                }))
                              }
                            />
                          </div>
                        </div>
                      </div>

                      <div className={`grid grid-cols-1 ${activePartnerMeta.showExperience ? 'sm:grid-cols-2' : ''} gap-3.5`}>
                        <div>
                          <label className="label text-slate-700">{activePartnerMeta.regLabel}</label>
                          <input
                            type="text"
                            required
                            className="input bg-white text-sm py-2.5 rounded-xl border-slate-200 focus:border-sky-500"
                            placeholder={activePartnerMeta.regPlaceholder}
                            value={networkForm.registrationNo}
                            onChange={(e) => setNetworkForm((f) => ({ ...f, registrationNo: e.target.value }))}
                          />
                        </div>
                        {activePartnerMeta.showExperience && (
                          <div>
                            <label className="label text-slate-700">Years of Experience</label>
                            <input
                              type="number"
                              min={0}
                              max={80}
                              className="input bg-white text-sm py-2.5 rounded-xl border-slate-200 focus:border-sky-500"
                              placeholder="e.g. 8"
                              value={networkForm.experienceYrs}
                              onChange={(e) => setNetworkForm((f) => ({ ...f, experienceYrs: e.target.value }))}
                            />
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className="label text-slate-700">City / Location *</label>
                          <input
                            type="text"
                            required
                            className="input bg-white text-sm py-2.5 rounded-xl border-slate-200 focus:border-sky-500"
                            placeholder="e.g. Kolkata, Bengaluru, Mumbai"
                            value={networkForm.city}
                            onChange={(e) => setNetworkForm((f) => ({ ...f, city: e.target.value }))}
                          />
                        </div>
                        <div>
                          <label className="label text-slate-700">State</label>
                          <input
                            type="text"
                            className="input bg-white text-sm py-2.5 rounded-xl border-slate-200 focus:border-sky-500"
                            placeholder="e.g. West Bengal"
                            value={networkForm.state}
                            onChange={(e) => setNetworkForm((f) => ({ ...f, state: e.target.value }))}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="label text-slate-700">Additional Details (Optional)</label>
                        <textarea
                          rows={2}
                          maxLength={500}
                          className="input bg-white text-sm py-2 rounded-xl border-slate-200 focus:border-sky-500 resize-none"
                          placeholder={
                            networkForm.partnerType === 'Doctor'
                              ? 'Qualifications (MBBS, MD/MS), clinic timings, or languages spoken...'
                              : 'Facility address, operating hours, or key services offered...'
                          }
                          value={networkForm.notes}
                          onChange={(e) => setNetworkForm((f) => ({ ...f, notes: e.target.value }))}
                        />
                      </div>
                    </div>

                    {/* Trust Footer & Submit Action */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                      {networkForm.partnerType === 'Doctor' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setNetworkModalOpen(false);
                            goToRoleLogin('doctor');
                          }}
                          className="text-xs font-semibold text-sky-700 hover:text-sky-900 hover:underline cursor-pointer text-left"
                        >
                          Already have a Doctor ID? Sign in &rarr;
                        </button>
                      ) : (
                        <span className="text-xs text-slate-500">
                          Verified by ArogyaDisha Admin within 24–48 hours.
                        </span>
                      )}

                      <button
                        type="submit"
                        disabled={networkSubmitting}
                        className="group/btn relative overflow-hidden w-full sm:w-auto min-h-[46px] rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-60 text-white px-6 py-2.5 text-sm font-semibold shadow-sm hover:shadow-md transition-all active:scale-[0.98] cursor-pointer inline-flex items-center justify-center gap-2"
                      >
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/25 to-transparent group-hover/btn:translate-x-[320%] transition-transform duration-700 ease-out"
                        />
                        <span className="relative z-10">
                          {networkSubmitting ? 'Submitting Request…' : 'Submit Partner Request'}
                        </span>
                        {!networkSubmitting && (
                          <span className="relative z-10 inline-block group-hover/btn:translate-x-0.5 transition-transform">&rarr;</span>
                        )}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
