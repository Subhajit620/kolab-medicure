import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api/client';

const PAGE_SIZES = [5, 10, 25];

export default function DoctorPastAppointments() {
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [mode, setMode] = useState('');
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ appointments: [], total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    api
      .get('/doctor/appointments/past', {
        params: {
          search: search || undefined,
          from: from || undefined,
          to: to || undefined,
          mode: mode || undefined,
          page,
          pageSize,
        },
        signal: controller.signal,
      })
      .then((res) => {
        if (active) setData(res.data);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [search, from, to, mode, page, pageSize]);

  const clearFilters = () => {
    setSearch('');
    setFrom('');
    setTo('');
    setMode('');
    setPage(1);
  };

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <div className="card grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end gap-3">
        <div className="sm:col-span-2 lg:flex-1 lg:min-w-[190px]">
          <label className="label">Search patient</label>
          <input
            className="input"
            placeholder="Patient name..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div>
          <label className="label">From</label>
          <input
            type="date"
            className="input"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div>
          <label className="label">To</label>
          <input
            type="date"
            className="input"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div>
          <label className="label">Mode</label>
          <select
            className="input"
            value={mode}
            onChange={(e) => {
              setMode(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Modes</option>
            <option value="VIDEO">Video</option>
            <option value="IN_CLINIC">In-Clinic</option>
          </select>
        </div>
        <button type="button" className="btn-secondary w-full sm:w-auto self-end" onClick={clearFilters}>
          Reset
        </button>
      </div>

      {/* Results Card */}
      <div className="card !p-0 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 text-xs text-slate-500">
          <span className="font-semibold text-slate-700">Consultation History</span>
          {!loading && (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-600 tabular-nums">
              {data.total} total
            </span>
          )}
        </div>

        {loading ? (
          <p className="p-8 text-center text-sm text-slate-400">Loading past consultations…</p>
        ) : data.appointments.length === 0 ? (
          <p className="p-10 text-center text-sm text-slate-400">No past appointments match these filters.</p>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {data.appointments.map((a) => (
                <div key={a.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Link to={`/doctor/patients/${a.patient.id}`} className="font-bold text-sm text-teal-800 hover:underline">
                        {a.patient.name}
                      </Link>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {new Date(a.slot.start).toLocaleDateString()} &middot;{' '}
                        {new Date(a.slot.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} &middot;{' '}
                        {a.mode === 'VIDEO' ? 'Video' : 'Clinic'}
                      </div>
                    </div>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                      {a.status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    {a.prescriptionSent ? (
                      <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                        ✓ Rx Sent
                      </span>
                    ) : (
                      <span className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-xs font-semibold text-amber-800">
                        Rx Pending
                      </span>
                    )}
                    <Link
                      to={`/doctor/appointments/${a.id}#prescription`}
                      className="text-xs font-semibold text-teal-700 hover:underline"
                    >
                      {a.prescriptionSent ? 'View / Edit Rx →' : 'Write Rx →'}
                    </Link>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[660px] text-sm">
                <thead className="bg-slate-50/80 text-slate-400 text-left text-xs uppercase tracking-wider border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Date &amp; Time</th>
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Patient</th>
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Mode</th>
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Status</th>
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Prescription</th>
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.appointments.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3 whitespace-nowrap tabular-nums text-xs text-slate-700">
                        <div className="font-semibold text-slate-900">{new Date(a.slot.start).toLocaleDateString()}</div>
                        <div className="text-slate-500">
                          {new Date(a.slot.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Link to={`/doctor/patients/${a.patient.id}`} className="text-teal-800 font-semibold hover:underline">
                          {a.patient.name} <span className="text-slate-400 font-normal">({a.patient.age ?? '—'})</span>
                        </Link>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs font-medium text-slate-700">
                        {a.mode === 'VIDEO' ? 'Video' : 'In-Clinic'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                          {a.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {a.prescriptionSent ? (
                          <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                            ✓ Rx Sent
                          </span>
                        ) : (
                          <span className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-xs font-semibold text-amber-800">
                            Rx Pending
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right">
                        <Link
                          to={`/doctor/appointments/${a.id}#prescription`}
                          className="rounded-lg border border-slate-200 bg-white hover:border-teal-300 hover:text-teal-800 px-2.5 py-1 text-xs font-semibold text-slate-700 transition-colors"
                        >
                          {a.prescriptionSent ? 'View Rx' : 'Write Rx'}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between flex-wrap gap-3 text-xs sm:text-sm">
        <div className="flex items-center gap-1.5">
          <span className="text-slate-500">Rows</span>
          {PAGE_SIZES.map((size) => (
            <button
              key={size}
              type="button"
              onClick={() => {
                setPageSize(size);
                setPage(1);
              }}
              className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
                pageSize === size
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {size}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn-secondary !px-3 !py-1.5 text-xs" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </button>
          <span className="text-slate-500 tabular-nums">
            Page {data.page || page} of {data.totalPages || 1}
          </span>
          <button
            type="button"
            className="btn-secondary !px-3 !py-1.5 text-xs"
            disabled={page >= (data.totalPages || 1)}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
