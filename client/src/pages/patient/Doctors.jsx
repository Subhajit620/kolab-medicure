import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import api from '../../api/client';
import { Skeleton } from '../../components/motion';
import { PatientIcon, getInitials } from './PatientIcons';

export default function Doctors() {
  const [specialities, setSpecialities] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [specialityId, setSpecialityId] = useState('');
  const [q, setQ] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const reqSpecName = params.get('speciality');
    const reqSpecId = params.get('specialityId');
    api
      .get('/specialities')
      .then((res) => {
        const list = res.data.specialities || [];
        setSpecialities(list);
        if (reqSpecId) {
          setSpecialityId(reqSpecId);
        } else if (reqSpecName) {
          const match = list.find((s) => s.name.toLowerCase() === reqSpecName.toLowerCase());
          if (match) setSpecialityId(match.id);
        }
      })
      .catch(() => {});
  }, [location.search]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    api
      .get('/doctors', {
        params: { specialityId: specialityId || undefined, q: q || undefined, availableOnly: availableOnly || undefined },
        signal: controller.signal,
      })
      .then((res) => {
        if (active) setDoctors(res.data.doctors || []);
      })
      .catch(() => {
        if (active) setDoctors([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [specialityId, q, availableOnly]);

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Find a doctor</h1>
        <p className="mt-1 text-sm text-slate-500">
          Browse verified specialists by department, availability, and consultation fee.
        </p>
      </header>

      {/* Filter Bar */}
      <div className="card !p-4 flex flex-col sm:flex-row sm:flex-wrap lg:flex-nowrap sm:items-end gap-3">
        <div className="flex-1 min-w-0 sm:min-w-[200px]">
          <label className="label" htmlFor="doctor-search">Search</label>
          <div className="relative">
            <PatientIcon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="doctor-search"
              className="input !pl-9"
              placeholder="Search by doctor name..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </div>
        <div className="w-full sm:w-52 shrink-0">
          <label className="label" htmlFor="doctor-speciality">Speciality</label>
          <select
            id="doctor-speciality"
            className="input"
            value={specialityId}
            onChange={(e) => setSpecialityId(e.target.value)}
          >
            <option value="">All specialities</option>
            {specialities.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
        <label className="inline-flex items-center gap-2 text-sm text-slate-700 py-2 cursor-pointer select-none shrink-0">
          <input
            type="checkbox"
            checked={availableOnly}
            onChange={(e) => setAvailableOnly(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
          />
          <span>Available now</span>
        </label>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="card space-y-3">
              <div className="flex items-center gap-3">
                <Skeleton className="h-11 w-11 rounded-xl" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-3/4" />
              <Skeleton className="h-9 w-full rounded-lg mt-2" />
            </div>
          ))}
        </div>
      ) : doctors.length === 0 ? (
        <div className="card py-12 text-center">
          <p className="text-sm font-medium text-slate-700">No doctors match your filters.</p>
          <p className="mt-1 text-xs text-slate-500">Try clearing the search query or selecting all specialities.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {doctors.map((d) => (
            <article
              key={d.id}
              className="card flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 border border-teal-100 text-sm font-semibold text-teal-800">
                      {getInitials(d.name, 'DR')}
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate font-semibold text-slate-900">{d.name}</h2>
                      <p className="truncate text-xs font-medium text-teal-700">{d.speciality}</p>
                    </div>
                  </div>
                  {d.rating && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-200/70 px-2 py-0.5 text-xs font-medium text-amber-800 shrink-0 tabular-nums">
                      <PatientIcon name="star" className="h-3 w-3" />
                      <span>{d.rating}</span>
                    </span>
                  )}
                </div>

                <div className="space-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600">
                  <p>{d.experienceYrs} yrs experience · Reg. {d.registrationNo || 'Verified'}</p>
                  <p className="truncate">Languages: {(d.languages || []).join(', ') || 'English'}</p>
                </div>

                <div className="rounded-lg bg-slate-50/80 border border-slate-100 px-3 py-2 text-xs text-slate-600 tabular-nums">
                  {d.nextAvailableSlot ? (
                    <span>
                      <span className="font-medium text-slate-800">Next slot:</span>{' '}
                      {new Date(d.nextAvailableSlot.start).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}{' '}
                      ({d.nextAvailableSlot.mode === 'VIDEO' ? 'Video' : 'In-clinic'})
                    </span>
                  ) : (
                    <span className="text-slate-500">No upcoming slots available</span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
                <div>
                  <span className="block text-[11px] text-slate-500">Consultation fee</span>
                  <span className="text-base font-semibold text-slate-900 tabular-nums">
                    ₹{Number(d.fee).toFixed(0)}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn-primary !py-2 !px-4 text-xs"
                  onClick={() =>
                    navigate(
                      `/patient/book?doctorId=${encodeURIComponent(d.id)}${
                        d.specialityId ? `&specialityId=${encodeURIComponent(d.specialityId)}` : ''
                      }`,
                      { state: { doctorId: d.id, specialityId: d.specialityId } }
                    )
                  }
                >
                  Book visit
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
