import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { apiErrorMessage } from '../../api/client';
import { getSocket } from '../../api/socket';
import { useAuth } from '../../context/AuthContext';
import { PatientIcon, getInitials } from './PatientIcons';

const QUICK_LINKS = [
  { to: '/patient/messages', label: 'Messages', description: 'Care team replies & call links', icon: 'message' },
  { to: '/patient/upload-documents', label: 'Medical reports', description: 'Upload or preview lab documents', icon: 'upload' },
  { to: '/patient/post-query', label: 'Symptom triage', description: 'Match symptoms to a specialist', icon: 'triage' },
  { to: '/patient/personal-info', label: 'Personal information', description: 'Allergies, blood group & contacts', icon: 'user' },
];

const visitTime = (visit) => visit.slot?.start || visit.createdAt;
const visitMode = (visit) => (visit.mode === 'VIDEO' ? 'Video consultation' : 'In-clinic visit');

function displayDate(value, { withTime = false } = {}) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return 'Date unavailable';
  return date.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(withTime && { hour: 'numeric', minute: '2-digit' }),
  });
}

function NextAppointment({ appointment, now }) {
  if (!appointment) {
    return (
      <section
        aria-labelledby="next-appointment"
        className="rounded-xl border border-slate-200/85 bg-white p-6 shadow-card"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
              <PatientIcon name="calendar" className="h-5 w-5" />
            </div>
            <div>
              <h2 id="next-appointment" className="text-base font-semibold text-slate-900">
                No upcoming appointment
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Schedule a video or in-clinic consultation whenever you need care.
              </p>
            </div>
          </div>
          <Link to="/patient/book" className="btn-primary self-start sm:self-center shrink-0">
            Schedule visit
          </Link>
        </div>
      </section>
    );
  }

  const starts = Date.parse(appointment.slot?.start);
  const opens = starts - 15 * 60_000;
  const canJoin = appointment.mode === 'VIDEO' && now >= opens && now < starts + 120 * 60_000;
  const details = '/patient/appointments/' + appointment.id;

  return (
    <section
      aria-labelledby="next-appointment"
      className="overflow-hidden rounded-xl border border-slate-200/85 border-l-4 border-l-teal-700 bg-white shadow-card"
    >
      {/* Subtle Top Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-teal-50/40 px-5 py-3 sm:px-6">
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${canJoin ? 'bg-teal-600' : 'bg-teal-500/80'}`}
            aria-hidden="true"
          />
          <h2 id="next-appointment" className="text-xs font-semibold text-teal-900">
            {canJoin ? 'Video consultation room open' : 'Next scheduled appointment'}
          </h2>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200/80 bg-white px-2.5 py-0.5 text-xs font-medium text-slate-700">
          <PatientIcon name={appointment.mode === 'VIDEO' ? 'video' : 'clinic'} className="h-3.5 w-3.5 text-teal-700" />
          <span>{visitMode(appointment)}</span>
        </span>
      </div>

      {/* Main Content */}
      <div className="p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-teal-50 border border-teal-100 text-sm font-semibold text-teal-800">
              {getInitials(appointment.doctor?.name, 'DR')}
            </div>
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold text-slate-900">
                {appointment.doctor?.name || 'Your doctor'}
              </p>
              {appointment.doctor?.speciality && (
                <p className="text-sm text-slate-600">{appointment.doctor.speciality}</p>
              )}
              <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-slate-700 tabular-nums">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-900">
                  <PatientIcon name="clock" className="h-4 w-4 text-slate-400" />
                  {displayDate(visitTime(appointment), { withTime: true })}
                </span>
              </div>
              {appointment.mode === 'VIDEO' && now < opens && (
                <p className="mt-1.5 text-xs text-slate-500">
                  The video room opens 15 minutes before your scheduled time.
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-4">
          {canJoin && (
            <Link className="btn-primary" to={'/consultation/' + appointment.id}>
              <PatientIcon name="video" className="h-4 w-4" />
              <span>Join video call</span>
            </Link>
          )}
          <Link className={canJoin ? 'btn-secondary' : 'btn-primary'} to={details}>
            View appointment
          </Link>
          <Link className="btn-secondary" to={'/patient/messages/' + appointment.id}>
            <PatientIcon name="message" className="h-4 w-4 text-slate-500" />
            <span>Messages</span>
          </Link>
        </div>
      </div>
    </section>
  );
}

function RecentVisits({ visits }) {
  return (
    <section className="rounded-xl border border-slate-200/85 bg-white shadow-card" aria-labelledby="recent-visits">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 sm:px-6">
        <div>
          <h2 id="recent-visits" className="text-base font-semibold text-slate-900">Recent visits</h2>
          <p className="text-xs text-slate-500 mt-0.5">Completed consultations, reports, and prescriptions</p>
        </div>
        <Link className="text-xs font-semibold text-teal-700 hover:text-teal-800 hover:underline" to="/patient/past-records">
          View all visits
        </Link>
      </div>

      {visits.length ? (
        <ul className="divide-y divide-slate-100 border-t border-slate-100">
          {visits.map((visit) => {
            const tags = [
              visit.report && 'Report',
              visit.prescription && 'Prescription',
              visit.documents?.length > 0 && `${visit.documents.length} file${visit.documents.length > 1 ? 's' : ''}`,
            ].filter(Boolean);
            return (
              <li key={visit.id}>
                <Link
                  to={'/patient/appointments/' + visit.id}
                  className="flex items-center gap-3.5 px-5 py-3.5 hover:bg-slate-50/80 transition-colors sm:px-6"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-semibold text-slate-700">
                    {getInitials(visit.doctor?.name, 'DR')}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="truncate text-sm font-semibold text-slate-900">
                        {visit.doctor?.name || 'Visit record'}
                      </span>
                      {visit.doctor?.speciality && (
                        <span className="text-xs text-slate-500">· {visit.doctor.speciality}</span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                      {displayDate(visitTime(visit))} · {visitMode(visit)}
                    </p>
                    {tags.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {tags.map((tag) => (
                          <span
                            key={tag}
                            className="inline-flex items-center rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <PatientIcon name="chevronRight" className="h-4 w-4 shrink-0 text-slate-400" />
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="border-t border-slate-100 px-5 py-8 text-center sm:px-6">
          <p className="text-sm text-slate-500">Your reports and prescriptions will appear here after your first visit.</p>
        </div>
      )}
    </section>
  );
}

function VitalsSnapshot({ vitals }) {
  const items = [
    { label: 'Blood pressure', value: vitals?.bp, unit: 'mm Hg' },
    { label: 'Pulse', value: vitals?.pulse, unit: 'bpm' },
    { label: 'SpO2', value: vitals?.spo2, unit: '%' },
    { label: 'Temperature', value: vitals?.temp, unit: '°F' },
  ];
  const hasAny = items.some((i) => i.value);

  return (
    <section className="rounded-xl border border-slate-200/85 bg-white p-5 shadow-card" aria-labelledby="vitals-snapshot">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <PatientIcon name="pulse" className="h-4 w-4 text-teal-700" />
          <h2 id="vitals-snapshot" className="text-sm font-semibold text-slate-900">Latest vitals</h2>
        </div>
        <Link to="/patient/health-monitoring" className="text-xs font-semibold text-teal-700 hover:text-teal-800 hover:underline">
          {hasAny ? 'Update' : 'Log reading'}
        </Link>
      </div>

      {hasAny ? (
        <>
          <div className="mt-3.5 grid grid-cols-2 gap-2.5">
            {items.map((item) => (
              <div key={item.label} className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2.5">
                <p className="text-[11px] font-medium text-slate-500">{item.label}</p>
                <p className="mt-0.5 text-base font-semibold text-slate-900 tabular-nums">
                  {item.value || '—'}
                  {item.value && <span className="ml-1 text-[11px] font-normal text-slate-500">{item.unit}</span>}
                </p>
              </div>
            ))}
          </div>
          {vitals?.updatedAt && (
            <p className="mt-3 text-[11px] text-slate-400 tabular-nums">
              Last recorded {displayDate(vitals.updatedAt)}
            </p>
          )}
        </>
      ) : (
        <div className="mt-3 rounded-lg border border-dashed border-slate-200 bg-slate-50/50 px-3.5 py-4 text-center">
          <p className="text-xs text-slate-500">No vitals recorded yet. Track blood pressure, pulse, or SpO2 ahead of your visit.</p>
        </div>
      )}
    </section>
  );
}

export default function PatientDashboard() {
  const { activePatient, loading, refresh } = useAuth();

  if (loading) {
    return (
      <div role="status" className="space-y-4">
        <div className="h-8 w-56 animate-pulse rounded-lg bg-slate-200/70" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl border border-slate-200/80 bg-white" />
          ))}
        </div>
        <div className="h-44 animate-pulse rounded-xl border border-slate-200/80 bg-white" />
      </div>
    );
  }

  if (!activePatient) {
    return (
      <section className="mx-auto max-w-lg rounded-xl border border-slate-200/85 bg-white p-6 shadow-card">
        <h1 className="text-xl font-semibold text-slate-900">Set up a patient profile</h1>
        <p className="mt-2 text-sm text-slate-600">
          Add yourself or a family member to book appointments and manage visit records.
        </p>
        <Link to="/patient/register-patient" className="btn-primary mt-4 inline-flex">
          Add patient profile
        </Link>
      </section>
    );
  }

  return <PatientOverview key={activePatient.id} patient={activePatient} refresh={refresh} />;
}

function PatientOverview({ patient, refresh }) {
  const [dashboard, setDashboard] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const socket = getSocket();
    const sync = () => {
      refresh();
      setReload((count) => count + 1);
    };
    const events = ['connect', 'patient:profile-updated', 'appointment:created', 'appointment:status'];
    events.forEach((event) => socket.on(event, sync));
    if (socket.connected) sync();
    return () => events.forEach((event) => socket.off(event, sync));
  }, [refresh]);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    api
      .get('/patient-portal/dashboard', { signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        if (data.patient?.id !== patient.id) {
          setDashboard(null);
          setError('The active patient changed. Refresh your dashboard to continue.');
          return;
        }
        setDashboard(data);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(apiErrorMessage(failure, 'Could not load your dashboard.'));
      });
    return () => controller.abort();
  }, [patient.id, reload]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const appointment = dashboard?.upcomingAppointments?.find(
    (visit) => now < Date.parse(visitTime(visit)) + 120 * 60_000
  );
  const visits = (dashboard?.pastAppointments || [])
    .filter((visit) => visit.status === 'COMPLETED' || visit.report || visit.prescription || visit.documents?.length)
    .sort((a, b) => Date.parse(visitTime(b)) - Date.parse(visitTime(a)))
    .slice(0, 4);

  const firstName = patient.name?.split(' ')[0] || 'there';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const todayLabel = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

  const stats = [
    { label: 'Upcoming visits', value: dashboard?.stats?.upcomingCount ?? '—', to: '/patient/past-records', icon: 'calendar' },
    { label: 'Prescriptions', value: dashboard?.stats?.prescriptionsCount ?? '—', to: '/patient/past-records', icon: 'rx' },
    { label: 'Medical reports', value: dashboard?.stats?.documentsCount ?? '—', to: '/patient/upload-documents', icon: 'upload' },
    { label: 'Total visits', value: dashboard?.stats?.totalAppointments ?? '—', to: '/patient/past-records', icon: 'records' },
  ];

  return (
    <div className="space-y-6 pb-8">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500">{todayLabel}</p>
          <h1 className="mt-0.5 break-words text-2xl font-semibold tracking-tight text-slate-900">
            {greeting}, {firstName}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event('arogyadisha:replay-welcome'))}
            className="btn-ghost text-xs text-slate-500 hover:text-teal-800"
          >
            Replay greeting
          </button>
          <Link to="/patient/doctors" className="btn-secondary">
            Find a doctor
          </Link>
          <Link to="/patient/book" className="btn-primary">
            <PatientIcon name="plus" className="h-4 w-4" />
            <span>Book appointment</span>
          </Link>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <p>{error}</p>
          <button
            type="button"
            className="font-semibold underline cursor-pointer"
            onClick={() => {
              refresh();
              setReload((count) => count + 1);
            }}
          >
            Try again
          </button>
        </div>
      )}

      {/* Care Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {stats.map((item) => (
          <Link
            key={item.label}
            to={item.to}
            className="group rounded-xl border border-slate-200/85 bg-white p-4 shadow-card hover:border-slate-300 transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">{item.label}</span>
              <PatientIcon name={item.icon} className="h-4 w-4 text-slate-400 group-hover:text-teal-700 transition-colors" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">{item.value}</p>
          </Link>
        ))}
      </div>

      {/* Balanced 12-Column Grid */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-6 lg:col-span-8">
          {dashboard ? (
            <NextAppointment appointment={appointment} now={now} />
          ) : !error && (
            <div role="status" className="rounded-xl border border-slate-200/85 bg-white p-6 text-sm text-slate-500 shadow-card">
              Loading appointments…
            </div>
          )}

          {dashboard && <RecentVisits visits={visits} />}
        </div>

        <div className="min-w-0 space-y-5 lg:col-span-4">
          {dashboard && <VitalsSnapshot vitals={dashboard.vitals} />}

          <section className="rounded-xl border border-slate-200/85 bg-white shadow-card" aria-labelledby="quick-links">
            <h2 id="quick-links" className="px-5 py-3.5 text-sm font-semibold text-slate-900">
              Quick actions
            </h2>
            <ul className="divide-y divide-slate-100 border-t border-slate-100">
              {QUICK_LINKS.map(({ to, label, description, icon }) => (
                <li key={to}>
                  <Link to={to} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50/80 transition-colors">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100/90 text-slate-600">
                      <PatientIcon name={icon} className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-slate-900">{label}</span>
                      <span className="block text-xs text-slate-500">{description}</span>
                    </span>
                    <PatientIcon name="chevronRight" className="h-4 w-4 shrink-0 text-slate-400" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
