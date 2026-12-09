import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api, { apiErrorMessage } from '../../api/client';
import { motion, Skeleton, StaggerGrid, StaggerItem } from '../../components/motion';
import { useToast } from '../../components/Toast';

const AVATAR_GRADIENTS = [
  'from-teal-600 to-emerald-600',
  'from-sky-600 to-teal-600',
  'from-indigo-600 to-sky-600',
  'from-emerald-600 to-cyan-600',
  'from-slate-700 to-teal-700',
];

function initialsOf(name) {
  return (
    (name || '')
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0])
      .join('')
      .toUpperCase() || '?'
  );
}

function gradientFor(id) {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) % AVATAR_GRADIENTS.length;
  return AVATAR_GRADIENTS[Math.abs(hash)];
}

export default function DoctorPatients() {
  const [patients, setPatients] = useState([]);
  const [q, setQ] = useState('');
  const [genderFilter, setGenderFilter] = useState('ALL');
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'list'
  const [loading, setLoading] = useState(true);
  const [resolvingId, setResolvingId] = useState(null);
  const navigate = useNavigate();
  const toast = useToast();

  useEffect(() => {
    api
      .get('/doctor/patients')
      .then((res) => setPatients(res.data.patients || []))
      .catch((err) => toast.error(apiErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [toast]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return patients.filter((p) => {
      if (genderFilter !== 'ALL' && p.gender !== genderFilter) return false;
      if (!needle) return true;
      return (
        (p.name || '').toLowerCase().includes(needle) ||
        (p.city || '').toLowerCase().includes(needle) ||
        (p.mobile || '').toLowerCase().includes(needle)
      );
    });
  }, [patients, q, genderFilter]);

  const writePrescription = async (patient) => {
    setResolvingId(patient.id);
    try {
      const res = await api.get(`/doctor/patients/${patient.id}`);
      const target = res.data.appointments.find((a) => !a.prescription) || res.data.appointments[0];
      if (!target) {
        toast.error('No visits found for this patient yet.');
        return;
      }
      navigate(`/doctor/appointments/${target.id}#prescription`);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setResolvingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="card !p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {['ALL', 'MALE', 'FEMALE', 'OTHER'].map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGenderFilter(g)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                genderFilter === g
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
              }`}
            >
              {g === 'ALL' ? `All (${patients.length})` : g[0] + g.slice(1).toLowerCase()}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 w-full lg:w-auto min-w-0">
          <input
            className="input !py-1.5 text-xs flex-1 min-w-0 sm:w-60"
            placeholder="Search patient name, phone, city..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`px-2.5 py-1 rounded-md cursor-pointer ${
                viewMode === 'grid' ? 'bg-white text-teal-800 shadow-sm' : 'text-slate-600'
              }`}
            >
              Grid
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-2.5 py-1 rounded-md cursor-pointer ${
                viewMode === 'list' ? 'bg-white text-teal-800 shadow-sm' : 'text-slate-600'
              }`}
            >
              List
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="card !p-4 space-y-2.5">
              <Skeleton className="h-10 w-10 rounded-xl" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-8 w-full rounded-lg mt-1" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="card py-12 text-center space-y-1">
          <p className="text-sm font-semibold text-slate-700">
            {patients.length === 0 ? 'No patients under your care yet.' : 'No patients match your search.'}
          </p>
          {q && (
            <button type="button" onClick={() => { setQ(''); setGenderFilter('ALL'); }} className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer">
              Clear filters
            </button>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {filtered.map((p) => (
            <StaggerItem key={p.id}>
              <motion.div
                whileHover={{ y: -3 }}
                transition={{ duration: 0.2 }}
                className="card !p-4 min-w-0 h-full flex flex-col justify-between gap-3.5 hover:shadow-elevated transition-shadow"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className={`h-11 w-11 shrink-0 rounded-xl bg-gradient-to-br ${gradientFor(p.id)} text-white flex items-center justify-center font-display font-bold text-sm shadow-sm`}>
                    {initialsOf(p.name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm text-slate-900 truncate">{p.name}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {p.age ?? '—'} yrs &middot; {p.gender}
                    </div>
                    {p.city && <div className="text-[11px] text-slate-400 truncate mt-0.5">{p.city}</div>}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                  <Link to={`/doctor/patients/${p.id}`} className="btn-secondary !px-2.5 !py-1.5 text-xs justify-center">
                    View Chart
                  </Link>
                  <button
                    type="button"
                    disabled={resolvingId === p.id}
                    onClick={() => writePrescription(p)}
                    className="btn-primary !px-2.5 !py-1.5 text-xs justify-center disabled:opacity-60"
                  >
                    {resolvingId === p.id ? 'Opening…' : 'Write Rx'}
                  </button>
                </div>
              </motion.div>
            </StaggerItem>
          ))}
        </StaggerGrid>
      ) : (
        <div className="card !p-0 overflow-x-auto">
          <table className="w-full min-w-[540px] text-sm">
            <thead className="bg-slate-50/80 text-left text-xs uppercase tracking-wider text-slate-400 border-b border-slate-100">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Patient</th>
                <th className="px-4 py-2.5 font-semibold">Age / Gender</th>
                <th className="px-4 py-2.5 font-semibold">Location</th>
                <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <span className={`h-8 w-8 shrink-0 rounded-lg bg-gradient-to-br ${gradientFor(p.id)} text-white flex items-center justify-center text-xs font-bold`}>
                        {initialsOf(p.name)}
                      </span>
                      <span className="font-semibold text-slate-900">{p.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                    {p.age ?? '—'} yrs &middot; {p.gender}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">{p.city || '—'}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <Link to={`/doctor/patients/${p.id}`} className="btn-secondary !px-3 !py-1 text-xs">
                        View Chart
                      </Link>
                      <button
                        type="button"
                        disabled={resolvingId === p.id}
                        onClick={() => writePrescription(p)}
                        className="btn-primary !px-3 !py-1 text-xs"
                      >
                        {resolvingId === p.id ? '…' : 'Write Rx'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
