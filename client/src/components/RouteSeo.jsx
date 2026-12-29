import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const SITE_ORIGIN = 'https://arogyadisha.com';
const DEFAULT_IMAGE = `${SITE_ORIGIN}/hero-slides/slide-doctor.jpg`;

function upsertMeta(attrName, attrValue, content) {
  let el = document.head.querySelector(`meta[${attrName}="${attrValue}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href) {
  let el = document.head.querySelector('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

function resolveSeo(pathname, search) {
  const params = new URLSearchParams(search);
  const roleParam = String(params.get('role') || '').trim().toLowerCase();
  const modeParam = String(params.get('mode') || '').trim().toLowerCase();

  if (pathname === '/' || pathname === '') {
    return {
      title: 'ArogyaDisha — Digital Healthcare Platform for Online Doctor Consultations & Family Care',
      description:
        'ArogyaDisha connects patients, verified specialist doctors, hospitals, clinics, diagnostic labs, and pharmacies across India. Book HD video or in-clinic doctor consultations, get signed digital prescriptions, and manage family health records.',
      canonical: `${SITE_ORIGIN}/`,
      robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
      image: DEFAULT_IMAGE,
    };
  }

  if (pathname === '/login') {
    if (roleParam === 'doctor') {
      return {
        title: 'Doctor Sign In — ArogyaDisha Clinical Workspace',
        description:
          'Sign in to the ArogyaDisha Doctor Portal to manage appointments, run encrypted HD video consultations, and issue signed digital prescriptions.',
        canonical: `${SITE_ORIGIN}/login?role=doctor`,
        robots: 'index, follow',
        image: DEFAULT_IMAGE,
      };
    }
    if (roleParam === 'admin') {
      return {
        title: 'Admin Console Sign In — ArogyaDisha',
        description: 'Authorized platform administrator access for ArogyaDisha operations.',
        canonical: `${SITE_ORIGIN}/login?role=admin`,
        robots: 'noindex, nofollow',
        image: `${SITE_ORIGIN}/hero-slides/slide-admin.jpg`,
      };
    }
    if (modeParam === 'register') {
      return {
        title: 'Patient Registration — Create Your ArogyaDisha Account',
        description:
          'Create your free ArogyaDisha patient and family healthcare account to book verified specialist doctors, join video consultations, and store digital prescriptions.',
        canonical: `${SITE_ORIGIN}/login?role=patient`,
        robots: 'index, follow',
        image: `${SITE_ORIGIN}/hero-slides/slide-family.jpg`,
      };
    }
    return {
      title: 'Patient Sign In & Register — ArogyaDisha Healthcare Portal',
      description:
        'Sign in or register on ArogyaDisha to book online video or in-clinic doctor appointments, access prescriptions, and manage your family health profiles.',
      canonical: `${SITE_ORIGIN}/login?role=patient`,
      robots: 'index, follow',
      image: `${SITE_ORIGIN}/hero-slides/slide-family.jpg`,
    };
  }

  if (pathname.startsWith('/consultation/') || pathname.endsWith('/call')) {
    return {
      title: 'Live Video Consultation Room — ArogyaDisha',
      description: 'Encrypted private teleconsultation video room on ArogyaDisha.',
      canonical: `${SITE_ORIGIN}/`,
      robots: 'noindex, nofollow',
      image: DEFAULT_IMAGE,
    };
  }

  if (pathname.startsWith('/patient')) {
    return {
      title: 'Patient Portal — ArogyaDisha',
      description: 'Manage appointments, digital prescriptions, medical reports, and family health profiles on ArogyaDisha.',
      canonical: `${SITE_ORIGIN}/`,
      robots: 'noindex, nofollow',
      image: DEFAULT_IMAGE,
    };
  }

  if (pathname.startsWith('/doctor')) {
    return {
      title: 'Doctor Clinical Workspace — ArogyaDisha',
      description: 'Manage patient consultations, schedules, digital prescriptions, and clinical records on ArogyaDisha.',
      canonical: `${SITE_ORIGIN}/`,
      robots: 'noindex, nofollow',
      image: DEFAULT_IMAGE,
    };
  }

  if (pathname.startsWith('/admin')) {
    return {
      title: 'Admin Operations Console — ArogyaDisha',
      description: 'ArogyaDisha platform operations and administration console.',
      canonical: `${SITE_ORIGIN}/`,
      robots: 'noindex, nofollow',
      image: DEFAULT_IMAGE,
    };
  }

  return {
    title: 'ArogyaDisha — Digital Healthcare Platform for the Nation',
    description:
      'Discover verified specialist doctors, book online video or in-clinic consultations, and manage family healthcare through ArogyaDisha.',
    canonical: `${SITE_ORIGIN}/`,
    robots: 'noindex, follow',
    image: DEFAULT_IMAGE,
  };
}

export default function RouteSeo() {
  const { pathname, search } = useLocation();

  useEffect(() => {
    const seo = resolveSeo(pathname, search);
    document.title = seo.title;
    upsertMeta('name', 'description', seo.description);
    upsertMeta('name', 'robots', seo.robots);
    upsertCanonical(seo.canonical);

    upsertMeta('property', 'og:title', seo.title);
    upsertMeta('property', 'og:description', seo.description);
    upsertMeta('property', 'og:url', seo.canonical);
    upsertMeta('property', 'og:image', seo.image);

    upsertMeta('name', 'twitter:title', seo.title);
    upsertMeta('name', 'twitter:description', seo.description);
    upsertMeta('name', 'twitter:url', seo.canonical);
    upsertMeta('name', 'twitter:image', seo.image);
  }, [pathname, search]);

  return null;
}
