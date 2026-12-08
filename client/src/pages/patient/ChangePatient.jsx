import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { apiErrorMessage } from '../../api/client';
import { PatientIcon, getInitials } from './PatientIcons';

export default function ChangePatient() {
  const { patients, activePatient, switchActivePatient } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [switching, setSwitching] = useState(null);
  const [error, setError] = useState('');

  const query = search.trim().toLowerCase();
  const matches = patients.filter(
    (patient) => !query || [patient.name, patient.city].some((value) => value?.toLowerCase().includes(query))
  );

  async function select(id) {
    if (switching || id === activePatient?.id) return;
    setError('');
    setSwitching(id);
    try {
      await switchActivePatient(id);
      navigate('/patient');
    } catch (failure) {
      setError(apiErrorMessage(failure, 'Could not switch patients.'));
    } finally {
      setSwitching(null);
    }
  }

  return (
    <div className="max-w-3xl space-y-5">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Family profiles</h1>
          <p className="mt-1 text-sm text-slate-500">
            Choose whose appointments, prescriptions, and vitals you want to manage.
          </p>
        </div>
        <Link to="/patient/register-patient" className="btn-primary self-start sm:self-auto">
          <PatientIcon name="plus" className="h-4 w-4" />
          <span>Add family member</span>
        </Link>
      </header>

      {patients.length > 3 && (
        <label className="relative block max-w-md">
          <span className="sr-only">Find a patient</span>
          <PatientIcon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            className="input !pl-9"
            placeholder="Search by name or city..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
      )}

      {error && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
          {error}
        </p>
      )}

      {matches.length ? (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200/85 bg-white shadow-card">
          {matches.map((patient) => {
            const selected = activePatient?.id === patient.id;
            const meta = [
              patient.age !== undefined && patient.age !== null ? `${patient.age} yrs` : null,
              patient.gender ? patient.gender.charAt(0) + patient.gender.slice(1).toLowerCase() : null,
              patient.city || null,
            ]
              .filter(Boolean)
              .join(' · ');

            return (
              <li key={patient.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-xs font-semibold ${
                      selected
                        ? 'bg-teal-700 text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {getInitials(patient.name)}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900">{patient.name}</p>
                    {meta && <p className="text-xs text-slate-500">{meta}</p>}
                  </div>
                </div>

                {selected ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="rounded-md bg-teal-50 border border-teal-200/70 px-2.5 py-1 text-xs font-medium text-teal-800">
                      Active profile
                    </span>
                    <Link className="text-xs font-semibold text-teal-700 hover:underline" to="/patient/personal-info">
                      Edit profile
                    </Link>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn-secondary !py-1.5 !px-3.5 text-xs"
                    disabled={Boolean(switching)}
                    onClick={() => select(patient.id)}
                  >
                    {switching === patient.id ? 'Switching…' : 'Switch to profile'}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="card p-8 text-center text-sm text-slate-500">
          {query ? 'No patient profiles match your search.' : 'No patient profiles have been added yet.'}
        </div>
      )}
    </div>
  );
}
