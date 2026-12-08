import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { apiErrorMessage } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { PatientIcon, getInitials } from './PatientIcons';

const FILTERS = [
  ['all', 'All visits'],
  ['upcoming', 'Upcoming'],
  ['prescription', 'Prescriptions'],
  ['reports', 'Reports'],
];

const STATUS_META = {
  CONFIRMED: { label: 'Confirmed', cls: 'bg-teal-50 text-teal-800 border-teal-200/80' },
  COMPLETED: { label: 'Completed', cls: 'bg-slate-100 text-slate-700 border-slate-200/80' },
  CANCELLED: { label: 'Cancelled', cls: 'bg-rose-50 text-rose-700 border-rose-200/80' },
  NO_SHOW: { label: 'Missed', cls: 'bg-amber-50 text-amber-800 border-amber-200/80' },
  PENDING_PAYMENT: { label: 'Pending', cls: 'bg-amber-50 text-amber-800 border-amber-200/80' },
};

function visitDate(visit) {
  return new Date(visit.slot?.start || visit.createdAt);
}

export default function PastAppointmentsAndPrescriptions() {
  const { activePatient } = useAuth();
  if (!activePatient) {
    return (
      <div className="card text-sm text-slate-600">
        Select a patient to view their visit records.
      </div>
    );
  }
  return <VisitHistory key={activePatient.id} patient={activePatient} />;
}

function VisitHistory({ patient }) {
  const [visits, setVisits] = useState([]);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api
      .get('/appointments/mine', { params: { patientId: patient.id }, signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setVisits(data.appointments || []);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(apiErrorMessage(failure, 'Could not load visit records.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [patient.id, retry]);

  const query = search.trim().toLowerCase();
  const results = visits
    .filter((visit) => {
      if (query && ![visit.doctor?.name, visit.doctor?.speciality].some((value) => value?.toLowerCase().includes(query))) {
        return false;
      }
      if (filter === 'upcoming') return visit.status === 'CONFIRMED' && +visitDate(visit) + 120 * 60_000 > Date.now();
      if (filter === 'prescription') return Boolean(visit.prescription);
      if (filter === 'reports') return Boolean(visit.report || visit.documents?.length);
      return true;
    })
    .sort((a, b) => (filter === 'upcoming' ? +visitDate(a) - +visitDate(b) : +visitDate(b) - +visitDate(a)));

  return (
    <div className="space-y-5">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Visit records</h1>
          <p className="mt-1 text-sm text-slate-500">
            Appointments, doctor reports, and prescriptions for <span className="font-medium text-slate-700">{patient.name}</span>.
          </p>
        </div>
        <Link to="/patient/book" className="btn-primary self-start sm:self-auto">
          <PatientIcon name="plus" className="h-4 w-4" />
          <span>Book appointment</span>
        </Link>
      </header>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-xl border border-slate-200/85 bg-white p-3 shadow-card">
        <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100/80 p-1">
          {FILTERS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                filter === value
                  ? 'bg-white text-slate-900 shadow-card font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <label className="relative block w-full lg:w-72">
          <span className="sr-only">Search by doctor or specialty</span>
          <PatientIcon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            className="input !pl-9 text-sm"
            placeholder="Search doctor or specialty..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
      </div>

      {loading ? (
        <p role="status" className="rounded-xl border border-slate-200/85 bg-white p-6 text-sm text-slate-500 shadow-card">
          Loading visit records…
        </p>
      ) : error ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
          <p>{error}</p>
          <button type="button" className="mt-2 font-semibold underline cursor-pointer" onClick={() => setRetry((count) => count + 1)}>
            Try again
          </button>
        </div>
      ) : results.length ? (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200/85 bg-white shadow-card">
          {results.map((visit) => {
            const status = STATUS_META[visit.status] || { label: visit.status, cls: 'bg-slate-100 text-slate-700 border-slate-200' };
            const labels = [
              visit.report && 'Doctor report',
              visit.prescription && 'Prescription',
              visit.documents?.length && `${visit.documents.length} attachment${visit.documents.length > 1 ? 's' : ''}`,
            ].filter(Boolean);

            return (
              <li key={visit.id}>
                <Link
                  className="flex items-center gap-4 px-5 py-4 hover:bg-slate-50/80 transition-colors"
                  to={'/patient/appointments/' + visit.id}
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-50 border border-teal-100 text-xs font-semibold text-teal-800">
                    {getInitials(visit.doctor?.name, 'DR')}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-baseline gap-x-2 min-w-0">
                        <span className="truncate font-semibold text-slate-900">
                          {visit.doctor?.name || 'Visit record'}
                        </span>
                        {visit.doctor?.speciality && (
                          <span className="text-xs text-slate-500">{visit.doctor.speciality}</span>
                        )}
                      </div>
                      <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${status.cls}`}>
                        {status.label}
                      </span>
                    </div>

                    <p className="mt-1 text-xs text-slate-500 tabular-nums">
                      {visitDate(visit).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })} ·{' '}
                      {visit.mode === 'VIDEO' ? 'Video consultation' : 'In-clinic visit'}
                    </p>

                    {labels.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {labels.map((tag) => (
                          <span key={tag} className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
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
        <div className="rounded-xl border border-slate-200/85 bg-white p-8 text-center shadow-card">
          <p className="text-sm font-medium text-slate-700">
            {query || filter !== 'all' ? 'No visits match your current filter.' : 'No visit records yet.'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {query || filter !== 'all'
              ? 'Try clearing your search or switching tabs.'
              : 'Book your first appointment to see consultations and prescriptions here.'}
          </p>
          {query || filter !== 'all' ? (
            <button
              type="button"
              className="btn-secondary mt-4 text-xs"
              onClick={() => {
                setSearch('');
                setFilter('all');
              }}
            >
              Reset filters
            </button>
          ) : (
            <Link to="/patient/book" className="btn-primary mt-4 inline-flex text-xs">
              Book an appointment
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
