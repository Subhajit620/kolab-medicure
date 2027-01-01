import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api, { apiErrorMessage } from '../../../api/client';
import { AnimatePresence, motion } from '../../../components/motion';
import { useToast } from '../../../components/Toast';
import { useConfirm } from '../../../components/ConfirmDialog';

const emptyPatientForm = {
  name: '',
  mobile: '',
  email: '',
  age: '',
  gender: 'MALE',
  city: '',
  state: '',
};

const ICONS = {
  search: 'M21 21l-4.35-4.35M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z',
  plus: 'M12 5v14M5 12h14',
  edit: 'M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5Z',
  trash: 'M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2',
  eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Zm11 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  close: 'M6 6l12 12M18 6l-12 12',
  mail: 'M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2Zm16 2-8 5-8-5',
  phone: 'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92Z',
  calendar: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2Z',
};

function Icon({ path, className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

function getInitials(name = '') {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() || '')
      .join('') || 'PT'
  );
}

function formatShortDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function csvCell(val) {
  const str = String(val ?? '');
  return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export default function AllPatientsPanel({ onNavigate, onMetricsSync }) {
  const toast = useToast();
  const confirm = useConfirm();
  const metricsSyncRef = useRef(onMetricsSync);
  metricsSyncRef.current = onMetricsSync;

  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterChip, setFilterChip] = useState('ALL'); // ALL | MALE | FEMALE | OTHER | WITH_EMAIL | HAS_VISITS
  const [sortBy, setSortBy] = useState('newest'); // newest | oldest | name | visits

  const [viewingPatient, setViewingPatient] = useState(null);
  const [patientModal, setPatientModal] = useState(null); // null | { mode: 'create' } | { mode: 'edit', patient }
  const [modalForm, setModalForm] = useState(emptyPatientForm);
  const [savingModal, setSavingModal] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const loadPatients = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/patients');
      const list = res.data.patients || [];
      setPatients(list);
      metricsSyncRef.current?.({ patients: list.length });
    } catch (err) {
      toast?.error(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadPatients();
  }, [loadPatients]);

  const stats = useMemo(() => {
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const total = patients.length;
    const withEmail = patients.filter((p) => Boolean(p.email)).length;
    const withVisits = patients.filter((p) => (p.appointmentsCount || 0) > 0).length;
    const recentWeek = patients.filter((p) => p.createdAt && new Date(p.createdAt).getTime() >= sevenDaysAgo).length;
    return { total, withEmail, withVisits, recentWeek };
  }, [patients]);

  const filteredPatients = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = patients.filter((p) => {
      if (filterChip === 'MALE' || filterChip === 'FEMALE' || filterChip === 'OTHER') {
        if (String(p.gender || '').toUpperCase() !== filterChip) return false;
      } else if (filterChip === 'WITH_EMAIL') {
        if (!p.email) return false;
      } else if (filterChip === 'HAS_VISITS') {
        if ((p.appointmentsCount || 0) === 0) return false;
      }

      if (!q) return true;
      return (
        (p.name || '').toLowerCase().includes(q) ||
        (p.mobile || '').toLowerCase().includes(q) ||
        (p.email || '').toLowerCase().includes(q) ||
        (p.city || '').toLowerCase().includes(q) ||
        (p.state || '').toLowerCase().includes(q)
      );
    });

    if (sortBy === 'name') {
      list = [...list].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    } else if (sortBy === 'visits') {
      list = [...list].sort((a, b) => (b.appointmentsCount || 0) - (a.appointmentsCount || 0));
    } else if (sortBy === 'oldest') {
      list = [...list].sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
    } else {
      list = [...list].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    }
    return list;
  }, [patients, search, filterChip, sortBy]);

  const copyText = (text, label) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => {});
    toast?.success(`${label} copied`);
  };

  const exportCsv = () => {
    const headers = ['Name', 'Mobile', 'Email', 'Gender', 'Age', 'City', 'State', 'Visits', 'Registered On'];
    const rows = filteredPatients.map((p) => [
      csvCell(p.name),
      csvCell(p.mobile),
      csvCell(p.email || ''),
      csvCell(p.gender || ''),
      csvCell(p.age ?? ''),
      csvCell(p.city || ''),
      csvCell(p.state || ''),
      csvCell(p.appointmentsCount || 0),
      csvCell(formatShortDate(p.createdAt)),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arogyadisha-patients-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast?.success(`Exported ${filteredPatients.length} patient records to CSV.`);
  };

  const openCreateModal = () => {
    setModalForm(emptyPatientForm);
    setPatientModal({ mode: 'create' });
  };

  const openEditModal = (p) => {
    setViewingPatient(null);
    setModalForm({
      name: p.name || '',
      mobile: p.mobile || '',
      email: p.email || '',
      age: p.age !== undefined && p.age !== null ? String(p.age) : '',
      gender: p.gender || 'MALE',
      city: p.city || '',
      state: p.state || '',
    });
    setPatientModal({ mode: 'edit', patient: p });
  };

  const handleSaveModal = async (e) => {
    e.preventDefault();
    if (!modalForm.name.trim() || !modalForm.mobile.trim()) {
      toast?.error('Patient Name and 10-digit Mobile Number are required.');
      return;
    }
    if (!modalForm.age || Number.isNaN(Number(modalForm.age))) {
      toast?.error('Please enter a valid Age.');
      return;
    }
    if (!modalForm.city.trim()) {
      toast?.error('Please enter the patient’s City / Town.');
      return;
    }

    setSavingModal(true);
    try {
      if (patientModal.mode === 'create') {
        const res = await api.post('/admin/patients', modalForm);
        toast?.success(`Patient ${res.data.patient.name} registered successfully.`);
      } else {
        const original = patientModal.patient;
        const payload = {
          name: modalForm.name.trim(),
          mobile: modalForm.mobile.trim(),
          email: modalForm.email.trim(),
          gender: modalForm.gender,
          city: modalForm.city.trim(),
          state: modalForm.state.trim(),
        };
        // Only send age when changed so exact DOB is preserved on unrelated edits
        if (String(original.age ?? '') !== String(modalForm.age).trim()) {
          payload.age = modalForm.age;
        }
        const res = await api.put(`/admin/patients/${original.id}`, payload);
        toast?.success(`Updated patient ${res.data.patient.name}.`);
      }
      setPatientModal(null);
      await loadPatients();
    } catch (err) {
      toast?.error(apiErrorMessage(err));
    } finally {
      setSavingModal(false);
    }
  };

  const handleDelete = async (p) => {
    const ok = await confirm({
      title: `Delete patient ${p.name}?`,
      message: `This will permanently delete ${p.name} (${p.mobile || 'No phone'}) and their appointment history.\n\nThis action cannot be undone.`,
      confirmLabel: 'Delete Patient',
      danger: true,
    });
    if (!ok) return;

    setDeletingId(p.id);
    try {
      await api.delete(`/admin/patients/${p.id}`);
      toast?.success(`Patient ${p.name} deleted.`);
      if (viewingPatient?.id === p.id) setViewingPatient(null);
      await loadPatients();
    } catch (err) {
      toast?.error(apiErrorMessage(err));
    } finally {
      setDeletingId(null);
    }
  };

  const FILTER_CHIPS = [
    { key: 'ALL', label: 'All' },
    { key: 'MALE', label: 'Male' },
    { key: 'FEMALE', label: 'Female' },
    { key: 'OTHER', label: 'Other' },
    { key: 'WITH_EMAIL', label: 'Email Linked' },
    { key: 'HAS_VISITS', label: 'With Visits' },
  ];

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      {/* KPI Summary Strip — 2-in-a-row on phone, 4-in-a-row on desktop */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 sm:p-4 shadow-card">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Total Patients</div>
          <div className="mt-1 text-2xl sm:text-3xl font-display font-bold text-slate-900 tabular-nums">{stats.total}</div>
          <div className="mt-0.5 text-[11px] text-slate-500">All registered profiles</div>
        </div>
        <div className="rounded-xl border border-sky-200/80 bg-sky-50/40 p-3.5 sm:p-4 shadow-card">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-700">Email Linked</div>
          <div className="mt-1 text-2xl sm:text-3xl font-display font-bold text-sky-900 tabular-nums">{stats.withEmail}</div>
          <div className="mt-0.5 text-[11px] text-sky-700/80">Password recovery ready</div>
        </div>
        <div className="rounded-xl border border-teal-200/80 bg-teal-50/40 p-3.5 sm:p-4 shadow-card">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-teal-700">Visited Patients</div>
          <div className="mt-1 text-2xl sm:text-3xl font-display font-bold text-teal-900 tabular-nums">{stats.withVisits}</div>
          <div className="mt-0.5 text-[11px] text-teal-700/80">Booked 1+ appointments</div>
        </div>
        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 sm:p-4 shadow-card">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">New (7 Days)</div>
          <div className="mt-1 text-2xl sm:text-3xl font-display font-bold text-emerald-900 tabular-nums">{stats.recentWeek}</div>
          <div className="mt-0.5 text-[11px] text-emerald-700/80">Recently registered</div>
        </div>
      </div>

      {/* Main Patients Directory Card */}
      <section className="card space-y-4">
        {/* Toolbar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              All Registered Patients ({filteredPatients.length}
              {filteredPatients.length !== patients.length ? ` of ${patients.length}` : ''})
            </h3>
            <p className="text-xs text-slate-500">
              View, search, edit, or export every patient registered on ArogyaDisha
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={exportCsv}
              disabled={filteredPatients.length === 0}
              className="btn-secondary !py-1.5 !px-3 text-xs disabled:opacity-40"
            >
              <Icon path={ICONS.download} className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={loadPatients}
              className="btn-secondary !py-1.5 !px-3 text-xs"
            >
              ↻ Refresh
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="btn-primary !py-1.5 !px-3.5 text-xs"
            >
              <Icon path={ICONS.plus} className="h-3.5 w-3.5" />
              <span>Add Patient</span>
            </button>
          </div>
        </div>

        {/* Search + Filter Chips + Sort */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTER_CHIPS.map((chip) => {
              const active = filterChip === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => setFilterChip(chip.key)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-teal-700 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative flex-1 sm:w-64">
              <Icon
                path={ICONS.search}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400"
              />
              <input
                type="text"
                className="input !pl-8 !py-1.5 text-xs"
                placeholder="Search name, mobile, email, city..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className="input !py-1.5 text-xs sm:w-40"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort patients"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="name">Name A–Z</option>
              <option value="visits">Most Visits</option>
            </select>
          </div>
        </div>

        {/* Listing */}
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-400">Loading all patients…</div>
        ) : filteredPatients.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-10 text-center space-y-2.5">
            <p className="text-sm font-semibold text-slate-700">
              {patients.length === 0 ? 'No patients registered yet.' : 'No patients match your search or filter.'}
            </p>
            <div className="flex items-center justify-center gap-2">
              {(search || filterChip !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setFilterChip('ALL');
                  }}
                  className="btn-secondary text-xs"
                >
                  Clear Filters
                </button>
              )}
              <button type="button" onClick={openCreateModal} className="btn-primary text-xs">
                + Add Patient
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Desktop & Tablet Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[780px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-left text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="px-3.5 py-2.5">Patient</th>
                    <th className="px-3.5 py-2.5">Contact (Mobile &amp; Email)</th>
                    <th className="px-3.5 py-2.5">Age / Gender</th>
                    <th className="px-3.5 py-2.5">Location</th>
                    <th className="px-3.5 py-2.5">Visits</th>
                    <th className="px-3.5 py-2.5">Registered</th>
                    <th className="px-3.5 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPatients.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/75 transition-colors">
                      <td className="px-3.5 py-3">
                        <button
                          type="button"
                          onClick={() => setViewingPatient(p)}
                          className="flex items-center gap-2.5 text-left group cursor-pointer"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 border border-teal-100 text-xs font-bold text-teal-800 group-hover:bg-teal-100 transition-colors">
                            {getInitials(p.name)}
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 group-hover:text-teal-700 transition-colors truncate max-w-[180px]">
                              {p.name}
                            </div>
                          </div>
                        </button>
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="space-y-0.5">
                          <button
                            type="button"
                            onClick={() => copyText(p.mobile, 'Mobile number')}
                            className="block font-mono text-xs font-semibold text-slate-800 hover:text-teal-700 cursor-pointer"
                            title="Click to copy mobile"
                          >
                            {p.mobile || '—'}
                          </button>
                          {p.email ? (
                            <button
                              type="button"
                              onClick={() => copyText(p.email, 'Email address')}
                              className="block text-[11px] text-sky-700 hover:underline truncate max-w-[210px] cursor-pointer"
                              title="Click to copy email"
                            >
                              {p.email}
                            </button>
                          ) : (
                            <span className="inline-block text-[10px] font-medium text-amber-700 bg-amber-50 border border-amber-200/80 rounded px-1.5 py-0.5">
                              No email linked
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap text-xs text-slate-600">
                        <span className="font-medium text-slate-800">{p.age ?? '—'} yrs</span>
                        <span className="text-slate-400"> &middot; </span>
                        <span>{p.gender || '—'}</span>
                      </td>
                      <td className="px-3.5 py-3 text-xs text-slate-600">
                        {[p.city, p.state].filter(Boolean).join(', ') || '—'}
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
                            (p.appointmentsCount || 0) > 0
                              ? 'bg-teal-50 text-teal-800 border border-teal-200/70'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {p.appointmentsCount || 0}
                        </span>
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap text-xs text-slate-500 tabular-nums">
                        {formatShortDate(p.createdAt)}
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewingPatient(p)}
                            aria-label={`View ${p.name}`}
                            title="View full profile"
                            className="rounded-lg border border-slate-200 bg-white hover:border-sky-300 hover:text-sky-700 p-1.5 text-slate-600 transition-colors cursor-pointer"
                          >
                            <Icon path={ICONS.eye} className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            aria-label={`Edit ${p.name}`}
                            title="Edit patient"
                            className="rounded-lg border border-slate-200 bg-white hover:border-teal-300 hover:text-teal-700 p-1.5 text-slate-600 transition-colors cursor-pointer"
                          >
                            <Icon path={ICONS.edit} className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onNavigate?.('patients')}
                            className="rounded-lg bg-teal-700 hover:bg-teal-800 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer"
                          >
                            Book
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === p.id}
                            onClick={() => handleDelete(p)}
                            aria-label={`Delete ${p.name}`}
                            title="Delete patient"
                            className="rounded-lg border border-rose-200 bg-white hover:bg-rose-50 p-1.5 text-rose-600 transition-colors cursor-pointer disabled:opacity-40"
                          >
                            <Icon path={ICONS.trash} className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Responsive Card Grid (2-in-a-row on phone >= 420px, 1-col on ultra-narrow) */}
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2.5 sm:gap-3 md:hidden">
              {filteredPatients.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-slate-200/85 bg-slate-50/50 p-3 space-y-2.5 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => setViewingPatient(p)}
                        className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 border border-teal-100 text-[11px] font-bold text-teal-800">
                          {getInitials(p.name)}
                        </span>
                        <div className="min-w-0">
                          <div className="font-bold text-xs sm:text-sm text-slate-900 truncate">{p.name}</div>
                          <div className="font-mono text-[11px] text-slate-600 truncate">{p.mobile || '—'}</div>
                        </div>
                      </button>
                      <span className="rounded-md bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 shrink-0">
                        {p.age ?? '?'}y
                      </span>
                    </div>

                    <div className="space-y-1 text-[11px] text-slate-600">
                      <div className="truncate">
                        {p.email ? (
                          <span className="text-sky-700">{p.email}</span>
                        ) : (
                          <span className="text-amber-700">No email linked</span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-1 text-slate-500">
                        <span className="truncate">{[p.city, p.state].filter(Boolean).join(', ') || 'No location'}</span>
                        <span className="font-semibold text-teal-800 shrink-0">{p.appointmentsCount || 0} visits</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-200/70">
                    <button
                      type="button"
                      onClick={() => setViewingPatient(p)}
                      className="flex-1 rounded-lg border border-slate-200 bg-white py-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer"
                    >
                      View
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(p)}
                      className="flex-1 rounded-lg border border-slate-200 bg-white py-1.5 text-[11px] font-semibold text-teal-700 cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === p.id}
                      onClick={() => handleDelete(p)}
                      className="rounded-lg border border-rose-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-rose-600 cursor-pointer disabled:opacity-40"
                      aria-label={`Delete ${p.name}`}
                    >
                      <Icon path={ICONS.trash} className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Patient Quick-View Detail Modal */}
      <AnimatePresence>
        {viewingPatient && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Patient details for ${viewingPatient.name}`}
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setViewingPatient(null)}
              className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="relative z-10 w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-elevated overflow-hidden"
            >
              <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-teal-950 text-white p-5 flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 border border-white/25 text-sm font-bold text-white">
                    {getInitials(viewingPatient.name)}
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-base font-display font-bold truncate">{viewingPatient.name}</h3>
                    <p className="text-xs text-teal-200">
                      {viewingPatient.gender || '—'} &middot; {viewingPatient.age ?? '—'} yrs
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingPatient(null)}
                  className="rounded-lg bg-white/10 hover:bg-white/20 p-1.5 text-white cursor-pointer"
                  aria-label="Close"
                >
                  <Icon path={ICONS.close} className="h-4 w-4" />
                </button>
              </div>

              <div className="p-5 space-y-3 text-sm">
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Mobile</div>
                    <button
                      type="button"
                      onClick={() => copyText(viewingPatient.mobile, 'Mobile number')}
                      className="mt-1 font-mono font-semibold text-slate-900 hover:text-teal-700 cursor-pointer"
                    >
                      {viewingPatient.mobile || '—'}
                    </button>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total Visits</div>
                    <div className="mt-1 font-bold text-teal-800 text-sm tabular-nums">
                      {viewingPatient.appointmentsCount || 0} appointments
                    </div>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 text-xs space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Recovery Email</div>
                  {viewingPatient.email ? (
                    <button
                      type="button"
                      onClick={() => copyText(viewingPatient.email, 'Email address')}
                      className="font-semibold text-sky-700 hover:underline break-all text-left cursor-pointer"
                    >
                      {viewingPatient.email}
                    </button>
                  ) : (
                    <div className="text-amber-700 font-medium">Not linked yet — click Edit to add an email</div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Location</div>
                    <div className="mt-1 font-medium text-slate-800">
                      {[viewingPatient.city, viewingPatient.state].filter(Boolean).join(', ') || '—'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Registered On</div>
                    <div className="mt-1 font-medium text-slate-800">{formatShortDate(viewingPatient.createdAt)}</div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => openEditModal(viewingPatient)}
                    className="btn-secondary !py-2 !px-3.5 text-xs"
                  >
                    Edit Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setViewingPatient(null);
                      onNavigate?.('patients');
                    }}
                    className="btn-primary !py-2 !px-3.5 text-xs"
                  >
                    Book Consultation
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add / Edit Patient Modal */}
      <AnimatePresence>
        {patientModal && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={patientModal.mode === 'create' ? 'Register new patient' : 'Edit patient details'}
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !savingModal && setPatientModal(null)}
              className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="relative z-10 w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-elevated p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {patientModal.mode === 'create' ? 'Register New Patient' : `Edit ${patientModal.patient?.name}`}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {patientModal.mode === 'create'
                      ? 'Create a patient record with mobile and recovery email.'
                      : 'Update contact details, recovery email, or demographics.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPatientModal(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                  aria-label="Close modal"
                >
                  <Icon path={ICONS.close} className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSaveModal} className="space-y-3.5">
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="label">Full Name *</label>
                    <input
                      className="input"
                      placeholder="e.g. Priya Sharma"
                      value={modalForm.name}
                      onChange={(e) => setModalForm({ ...modalForm, name: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <label className="label">Mobile Number *</label>
                    <input
                      className="input font-mono"
                      type="tel"
                      placeholder="10-digit mobile number"
                      value={modalForm.mobile}
                      onChange={(e) => setModalForm({ ...modalForm, mobile: e.target.value.replace(/[^\d+]/g, '') })}
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="label">Email Address (for Password Recovery)</label>
                  <input
                    className="input"
                    type="email"
                    placeholder="patient@example.com"
                    value={modalForm.email}
                    onChange={(e) => setModalForm({ ...modalForm, email: e.target.value })}
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="label">Age *</label>
                    <input
                      className="input"
                      type="number"
                      min="0"
                      max="120"
                      placeholder="e.g. 30"
                      value={modalForm.age}
                      onChange={(e) => setModalForm({ ...modalForm, age: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <label className="label">Gender *</label>
                    <select
                      className="input"
                      value={modalForm.gender}
                      onChange={(e) => setModalForm({ ...modalForm, gender: e.target.value })}
                    >
                      <option value="MALE">Male</option>
                      <option value="FEMALE">Female</option>
                      <option value="OTHER">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="label">City *</label>
                    <input
                      className="input"
                      placeholder="e.g. Kolkata"
                      value={modalForm.city}
                      onChange={(e) => setModalForm({ ...modalForm, city: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <label className="label">State</label>
                    <input
                      className="input"
                      placeholder="Optional"
                      value={modalForm.state}
                      onChange={(e) => setModalForm({ ...modalForm, state: e.target.value })}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={savingModal}
                    onClick={() => setPatientModal(null)}
                    className="btn-secondary !py-2 !px-4 text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingModal}
                    className="btn-primary !py-2 !px-4 text-xs"
                  >
                    {savingModal
                      ? 'Saving…'
                      : patientModal.mode === 'create'
                      ? 'Register Patient'
                      : 'Save Changes'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
