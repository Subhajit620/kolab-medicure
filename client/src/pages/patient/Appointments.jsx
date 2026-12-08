import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { PatientIcon, getInitials } from './PatientIcons';

const READINESS_NOTES = [
  'Supported browsers: Chrome, Safari, Firefox, and Edge.',
  'Allow camera and microphone access when prompted.',
  'Use a stable internet connection for smooth video quality.',
  'Stay signed in for the duration of your consultation.',
];

const JOIN_WINDOW_MINUTES_BEFORE = 15;
const JOIN_WINDOW_MINUTES_AFTER = 120;

function AppointmentCard({ appt }) {
  const start = new Date(appt.slot.start);
  const now = new Date();
  const opensAt = new Date(start.getTime() - JOIN_WINDOW_MINUTES_BEFORE * 60 * 1000);
  const closesAt = new Date(start.getTime() + JOIN_WINDOW_MINUTES_AFTER * 60 * 1000);
  const isExpired = now > closesAt;
  const isPast = now > start;
  const canJoin = appt.mode === 'VIDEO' && appt.status === 'CONFIRMED' && now >= opensAt && !isExpired;
  const isCompleted = appt.status === 'COMPLETED' || appt.status === 'CANCELLED';

  return (
    <article className="card !p-5 space-y-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-50 border border-teal-100 text-xs font-semibold text-teal-800">
            {getInitials(appt.doctor?.name, 'DR')}
          </div>
          <div className="min-w-0">
            <h3 className="truncate font-semibold text-slate-900">{appt.doctor?.name}</h3>
            <p className="truncate text-xs font-medium text-teal-700">{appt.doctor?.speciality}</p>
          </div>
        </div>
        <span
          className={`rounded-md border px-2 py-0.5 text-[11px] font-medium shrink-0 ${
            appt.status === 'CONFIRMED'
              ? 'bg-teal-50 text-teal-800 border-teal-200/80'
              : appt.status === 'COMPLETED'
              ? 'bg-slate-100 text-slate-700 border-slate-200'
              : 'bg-amber-50 text-amber-800 border-amber-200/80'
          }`}
        >
          {appt.status}
        </span>
      </div>

      <p className="text-xs text-slate-500 tabular-nums">
        {start.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })} ·{' '}
        {appt.mode === 'VIDEO' ? 'Video consultation' : 'In-clinic visit'} · {appt.patient?.name}
      </p>

      {!isCompleted && appt.mode === 'VIDEO' && appt.status === 'CONFIRMED' && (
        <div>
          {isExpired ? (
            <span className="inline-block rounded bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-500">
              Meeting window ended
            </span>
          ) : (
            <Link to={`/consultation/${appt.id}`} className="btn-primary !py-2 !px-3.5 text-xs">
              <PatientIcon name="video" className="h-3.5 w-3.5" />
              <span>{canJoin ? 'Join video call' : 'Join video call (pre-check)'}</span>
            </Link>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-4 border-t border-slate-100 pt-3 text-xs font-medium">
        <Link to={`/patient/appointments/${appt.id}`} className="text-teal-700 hover:underline">
          View details
        </Link>
        <Link to={`/patient/messages/${appt.id}`} className="text-teal-700 hover:underline">
          Messages
        </Link>
        {isPast && (appt.report || appt.prescription) && (
          <Link to={`/patient/appointments/${appt.id}`} className="text-teal-700 hover:underline">
            Report &amp; prescription
          </Link>
        )}
      </div>
    </article>
  );
}

export default function Appointments() {
  const { activePatient } = useAuth();
  const [upcoming, setUpcoming] = useState([]);
  const [past, setPast] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!activePatient) {
      setLoading(false);
      return;
    }
    Promise.all([
      api.get('/appointments/mine', { params: { scope: 'upcoming' } }),
      api.get('/appointments/mine', { params: { scope: 'past' } }),
    ])
      .then(([u, p]) => {
        setUpcoming(u.data.appointments || []);
        setPast(p.data.appointments || []);
      })
      .catch(() => {
        setUpcoming([]);
        setPast([]);
      })
      .finally(() => setLoading(false));
  }, [activePatient]);

  if (loading) return <div className="card text-sm text-slate-500">Loading appointments…</div>;

  if (upcoming.length === 0 && past.length === 0) {
    return (
      <div className="card text-center py-14 space-y-3">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-teal-50 text-teal-700 border border-teal-100">
          <PatientIcon name="calendar" className="h-6 w-6" />
        </div>
        <h2 className="text-base font-semibold text-slate-900">No appointments yet</h2>
        <p className="text-slate-500 text-xs">Book your first consultation to see it listed here.</p>
        <Link to="/patient/book" className="btn-primary inline-flex text-xs">
          Book an appointment
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Appointments</h1>
          <p className="mt-1 text-sm text-slate-500">Manage upcoming consultations and past visit history.</p>
        </div>
        <Link to="/patient/book" className="btn-primary">
          <PatientIcon name="plus" className="h-4 w-4" />
          <span>Book appointment</span>
        </Link>
      </header>

      <div className="rounded-xl border border-slate-200/85 bg-slate-50/70 p-4">
        <h2 className="text-xs font-semibold text-slate-800 mb-1.5">Before you join a video consultation</h2>
        <ul className="text-xs text-slate-600 list-disc pl-5 space-y-1">
          {READINESS_NOTES.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </div>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Upcoming ({upcoming.length})</h2>
        {upcoming.length === 0 ? (
          <p className="text-sm text-slate-500">No upcoming appointments scheduled.</p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-4">
            {upcoming.map((a) => <AppointmentCard key={a.id} appt={a} />)}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Past ({past.length})</h2>
        {past.length === 0 ? (
          <p className="text-sm text-slate-500">No past appointments yet.</p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-4">
            {past.map((a) => <AppointmentCard key={a.id} appt={a} />)}
          </div>
        )}
      </section>
    </div>
  );
}
