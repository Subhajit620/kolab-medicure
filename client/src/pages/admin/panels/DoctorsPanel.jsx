import { useCallback, useEffect, useRef, useState } from 'react';
import api, { apiErrorMessage } from '../../../api/client';
import { AnimatePresence, motion } from '../../../components/motion';
import { useToast } from '../../../components/Toast';
import { useConfirm } from '../../../components/ConfirmDialog';

const emptyForm = {
  mobile: '',
  email: '',
  loginId: '',
  password: '',
  name: '',
  specialityId: '',
  fee: '',
  clinicFee: '',
  languages: '',
  experienceYrs: '',
  registrationNo: '',
  bio: '',
};

function generateStrongPassword() {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const sym = '@#$!';
  const pick = (str) => str[Math.floor(Math.random() * str.length)];
  return `Doc${pick(upper)}${pick(lower)}${pick(lower)}${pick(sym)}${pick(digits)}${pick(digits)}${pick(digits)}`;
}

export default function DoctorsPanel({ onMetricsSync }) {
  const [doctors, setDoctors] = useState([]);
  const [specialities, setSpecialities] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [showPassword, setShowPassword] = useState(false);
  const [newSpeciality, setNewSpeciality] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [togglingId, setTogglingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [createdCredentials, setCreatedCredentials] = useState(null);

  // Reset / Update Doctor Credentials Modal
  const [credModalDoctor, setCredModalDoctor] = useState(null);
  const [credForm, setCredForm] = useState({ loginId: '', email: '', password: '' });
  const [showCredPassword, setShowCredPassword] = useState(false);
  const [savingCred, setSavingCred] = useState(false);

  const toast = useToast();
  const confirm = useConfirm();
  const metricsSyncRef = useRef(onMetricsSync);
  metricsSyncRef.current = onMetricsSync;

  const load = useCallback(() => {
    api
      .get('/admin/doctors')
      .then((res) => {
        const list = res.data.doctors || [];
        setDoctors(list);
        metricsSyncRef.current?.({ doctors: list.length });
      })
      .catch(() => {});
    api
      .get('/admin/specialities')
      .then((res) => setSpecialities(res.data.specialities || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const copyCredentials = (cred) => {
    const text = `ArogyaDisha Doctor Login Credentials\nDoctor: ${cred.name}\nDoctor ID: ${cred.loginId || cred.mobile}\nEmail: ${cred.email || 'Not set'}\nMobile: ${cred.mobile}\nPassword: ${cred.password}\nLogin URL: ${window.location.origin}/login?role=doctor`;
    navigator.clipboard?.writeText(text).catch(() => {});
    toast?.success('Doctor login credentials copied to clipboard!');
  };

  const addSpeciality = async () => {
    if (!newSpeciality.trim()) return;
    try {
      await api.post('/admin/specialities', { name: newSpeciality.trim() });
      setNewSpeciality('');
      toast?.success('Speciality added successfully');
      load();
    } catch (err) {
      toast?.error(apiErrorMessage(err));
    }
  };

  const toggleStatus = async (doctor) => {
    setTogglingId(doctor.id);
    try {
      const nextActive = !doctor.active;
      await api.put(`/admin/doctors/${doctor.id}`, { active: nextActive });
      toast?.success(`Doctor ${doctor.name} is now ${nextActive ? 'Active' : 'Inactive'}`);
      load();
    } catch (err) {
      toast?.error(apiErrorMessage(err));
    } finally {
      setTogglingId(null);
    }
  };

  const deleteDoctor = async (doctor) => {
    const ok = await confirm({
      title: `Delete ${doctor.name}?`,
      message: `Are you sure you want to permanently delete ${doctor.name} (${doctor.account?.mobile || 'No mobile'})? This will remove the doctor profile and all associated slots.`,
      confirmLabel: 'Delete Doctor',
      danger: true,
    });
    if (!ok) return;

    setDeletingId(doctor.id);
    try {
      const res = await api.delete(`/admin/doctors/${doctor.id}`);
      toast?.success(res.data.message || `${doctor.name} deleted successfully.`);
      load();
    } catch (err) {
      if (err.response?.data?.error?.code === 'DOCTOR_HAS_APPOINTMENTS') {
        const forceOk = await confirm({
          title: 'Doctor has active appointments',
          message: `${err.response.data.error.message}\n\nDo you want to FORCE delete this doctor and remove all linked appointment records?`,
          confirmLabel: 'Force Delete',
          danger: true,
        });
        if (forceOk) {
          try {
            const forceRes = await api.delete(`/admin/doctors/${doctor.id}?force=true`);
            toast?.success(forceRes.data.message || 'Doctor and related data force deleted.');
            load();
          } catch (forceErr) {
            toast?.error(apiErrorMessage(forceErr));
          }
        }
      } else {
        toast?.error(apiErrorMessage(err));
        if (err.response?.status === 404) load();
      }
    } finally {
      setDeletingId(null);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const cleanEmail = form.email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setError('Please enter a valid email address for the doctor (used for password recovery).');
      return;
    }
    if (!form.password || form.password.length < 6) {
      setError('Please enter a login password of at least 6 characters for this doctor.');
      return;
    }
    setBusy(true);
    try {
      const plainPassword = form.password;
      const res = await api.post('/admin/doctors', {
        ...form,
        mobile: form.mobile.trim(),
        email: cleanEmail,
        loginId: form.loginId.trim() || undefined,
        password: plainPassword,
        fee: Number(form.fee),
        clinicFee: form.clinicFee ? Number(form.clinicFee) : 0,
        experienceYrs: Number(form.experienceYrs || 0),
        languages: form.languages ? form.languages.split(',').map((s) => s.trim()).filter(Boolean) : [],
      });
      const created = res.data.doctor;
      setCreatedCredentials({
        name: created.name,
        loginId: created.account?.loginId || '',
        email: created.email || created.account?.email || cleanEmail,
        mobile: created.account?.mobile || form.mobile.trim(),
        password: plainPassword,
      });
      setForm(emptyForm);
      toast?.success(`Doctor ${created.name} onboarded with login credentials!`);
      load();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const openCredentialsModal = (doctor) => {
    setCredModalDoctor(doctor);
    setCredForm({
      loginId: doctor.account?.loginId || '',
      email: doctor.email || doctor.account?.email || '',
      password: '',
    });
    setShowCredPassword(false);
  };

  const handleSaveCredentials = async (e) => {
    e.preventDefault();
    if (!credModalDoctor) return;
    const cleanEmail = credForm.email.trim().toLowerCase();
    if (!credForm.loginId.trim() && !cleanEmail && !credForm.password) {
      toast?.error('Enter a Doctor ID, Email, or new Password to update.');
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      toast?.error('Please enter a valid email address.');
      return;
    }
    if (credForm.password && credForm.password.length < 6) {
      toast?.error('Password must be at least 6 characters.');
      return;
    }
    setSavingCred(true);
    try {
      const res = await api.put(`/admin/doctors/${credModalDoctor.id}/credentials`, {
        loginId: credForm.loginId.trim(),
        email: cleanEmail,
        ...(credForm.password ? { password: credForm.password } : {}),
      });
      const updated = res.data.doctor;
      if (credForm.password) {
        setCreatedCredentials({
          name: updated.name,
          loginId: updated.account?.loginId || '',
          email: updated.email || updated.account?.email || cleanEmail,
          mobile: updated.account?.mobile || '',
          password: credForm.password,
        });
      }
      toast?.success(`Login credentials updated for ${updated.name}.`);
      setCredModalDoctor(null);
      load();
    } catch (err) {
      toast?.error(apiErrorMessage(err));
    } finally {
      setSavingCred(false);
    }
  };

  const filteredDoctors = doctors.filter((d) =>
    d.name.toLowerCase().includes(search.toLowerCase()) ||
    (d.speciality?.name && d.speciality.name.toLowerCase().includes(search.toLowerCase())) ||
    (d.account?.mobile && d.account.mobile.includes(search)) ||
    (d.account?.loginId && d.account.loginId.toLowerCase().includes(search.toLowerCase())) ||
    (d.account?.email && d.account.email.toLowerCase().includes(search.toLowerCase())) ||
    (d.email && d.email.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      {/* Credentials Created / Updated Banner */}
      <AnimatePresence>
        {createdCredentials && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="rounded-2xl bg-gradient-to-r from-slate-900 via-slate-800 to-teal-950 text-white p-4 sm:p-5 shadow-elevated border border-teal-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4"
          >
            <div className="space-y-1.5 min-w-0">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/35 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                Doctor Login Credentials Ready
              </span>
              <h3 className="text-sm sm:text-base font-display font-bold text-white truncate">
                {createdCredentials.name}
              </h3>
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-slate-200 break-all">
                {createdCredentials.loginId && (
                  <span>
                    Doctor ID: <strong className="font-mono text-teal-200">{createdCredentials.loginId}</strong>
                  </span>
                )}
                {createdCredentials.email && (
                  <span>
                    Email: <strong className="font-mono text-sky-200">{createdCredentials.email}</strong>
                  </span>
                )}
                <span>
                  Mobile: <strong className="font-mono text-white">{createdCredentials.mobile}</strong>
                </span>
                <span>
                  Password: <strong className="font-mono text-emerald-300">{createdCredentials.password}</strong>
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => copyCredentials(createdCredentials)}
                className="rounded-xl bg-teal-600 hover:bg-teal-500 px-3.5 py-2 text-xs font-bold text-white cursor-pointer text-center"
              >
                Copy Credentials
              </button>
              <button
                type="button"
                onClick={() => setCreatedCredentials(null)}
                className="rounded-xl bg-white/10 hover:bg-white/20 px-3 py-2 text-xs font-semibold text-slate-200 cursor-pointer text-center"
              >
                Dismiss
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 sm:gap-6 items-start">
        {/* Left Column: Onboard Doctor Form */}
        <div className="min-w-0 card !p-4 sm:!p-6 space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">Onboard a Doctor</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Create the doctor&apos;s Login ID and Password here. Doctors sign in using these credentials.
            </p>
          </div>

          {/* Quick Add Speciality */}
          <div className="flex flex-col min-[400px]:flex-row gap-2">
            <input
              className="input min-w-0 flex-1 text-sm"
              placeholder="New speciality name"
              value={newSpeciality}
              onChange={(e) => setNewSpeciality(e.target.value)}
            />
            <button className="btn-secondary shrink-0 text-xs sm:text-sm justify-center" onClick={addSpeciality} type="button">
              Add speciality
            </button>
          </div>

          {error && (
            <div className="text-xs sm:text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5 font-medium break-words">
              {error}
            </div>
          )}

          <form onSubmit={submit} className="space-y-3.5">
            <div>
              <label className="label">Doctor Full Name *</label>
              <input
                className="input"
                placeholder="e.g. Dr. Priya Sharma"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>

            {/* Doctor Login Credentials Box */}
            <div className="rounded-xl border border-teal-200/80 bg-teal-50/45 p-3 sm:p-3.5 space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-teal-800">
                Doctor Login Credentials
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="label">Doctor Login ID (Optional)</label>
                  <input
                    className="input font-mono"
                    placeholder="e.g. DOC101"
                    value={form.loginId}
                    onChange={(e) => setForm({ ...form, loginId: e.target.value.replace(/\s+/g, '') })}
                  />
                </div>
                <div className="min-w-0">
                  <label className="label">Mobile Number *</label>
                  <input
                    className="input font-mono"
                    placeholder="+91 98765 43210"
                    required
                    value={form.mobile}
                    onChange={(e) => setForm({ ...form, mobile: e.target.value.replace(/[^\d+]/g, '') })}
                  />
                </div>
              </div>

              <div className="min-w-0">
                <label className="label">Doctor Email ID *</label>
                <input
                  className="input"
                  type="email"
                  placeholder="e.g. dr.priya@clinic.com"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Used for Forgot Password verification &amp; password regeneration.
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="label !mb-0">Login Password *</label>
                  <button
                    type="button"
                    onClick={() => {
                      setForm((prev) => ({ ...prev, password: generateStrongPassword() }));
                      setShowPassword(true);
                    }}
                    className="text-[11px] font-semibold text-teal-700 hover:underline cursor-pointer shrink-0"
                  >
                    Generate password
                  </button>
                </div>
                <div className="relative">
                  <input
                    className="input !pr-16 font-mono"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Minimum 6 characters"
                    required
                    minLength={6}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Doctor can sign in from the Doctor tab using either their Doctor ID or Mobile Number + this Password.
                </p>
              </div>
            </div>

            <div>
              <label className="label">Speciality *</label>
              <select
                className="input"
                required
                value={form.specialityId}
                onChange={(e) => setForm({ ...form, specialityId: e.target.value })}
              >
                <option value="">Select speciality *</option>
                {specialities.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="label">Video Fee (₹) *</label>
                <input
                  className="input"
                  type="number"
                  placeholder="600"
                  required
                  value={form.fee}
                  onChange={(e) => setForm({ ...form, fee: e.target.value })}
                />
              </div>
              <div className="min-w-0">
                <label className="label">Clinic Fee (₹)</label>
                <input
                  className="input"
                  type="number"
                  placeholder="800"
                  value={form.clinicFee}
                  onChange={(e) => setForm({ ...form, clinicFee: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="label">Experience (yrs)</label>
                <input
                  className="input"
                  type="number"
                  placeholder="8"
                  value={form.experienceYrs}
                  onChange={(e) => setForm({ ...form, experienceYrs: e.target.value })}
                />
              </div>
              <div className="min-w-0">
                <label className="label">Reg. Number</label>
                <input
                  className="input"
                  placeholder="MCI-12345"
                  value={form.registrationNo}
                  onChange={(e) => setForm({ ...form, registrationNo: e.target.value })}
                />
              </div>
            </div>

            <div>
              <label className="label">Languages (comma separated)</label>
              <input
                className="input"
                placeholder="English, Hindi, Bengali"
                value={form.languages}
                onChange={(e) => setForm({ ...form, languages: e.target.value })}
              />
            </div>

            <button type="submit" className="btn-primary w-full py-3 text-xs sm:text-sm font-bold shadow-sm justify-center" disabled={busy}>
              {busy ? 'Creating Doctor & Credentials…' : 'Register & Create Doctor Credentials'}
            </button>
          </form>
        </div>

        {/* Right Column: Registered Doctors Card & Credential Management */}
        <div className="min-w-0 card !p-4 sm:!p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 pb-3 border-b border-slate-100">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                  Registered Doctors
                </h2>
                <span className="rounded-full bg-teal-50 border border-teal-200/80 px-2 py-0.5 text-[11px] font-bold text-teal-800 tabular-nums shrink-0">
                  {filteredDoctors.length}{search.trim() ? ` / ${doctors.length}` : ''}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Manage doctor login IDs, passwords, and active status
              </p>
            </div>
            <div className="relative w-full sm:w-52 shrink-0">
              <input
                type="text"
                className="input text-xs !py-2 !pr-8 w-full"
                placeholder="Search name, ID, phone..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-xs font-bold cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 xl:grid-cols-1 gap-2.5 sm:gap-3 xl:max-h-[42rem] xl:overflow-y-auto xl:pr-1">
            {filteredDoctors.length === 0 ? (
              <div className="col-span-2 xl:col-span-1 text-center py-10 text-slate-400 text-sm rounded-xl border border-dashed border-slate-200 bg-slate-50/50">
                No doctors found.
              </div>
            ) : (
              filteredDoctors.map((d) => {
                const initials = (d.name || 'DR')
                  .replace(/^Dr\.?\s*/i, '')
                  .trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((p) => p[0]?.toUpperCase() || '')
                  .join('') || 'DR';

                return (
                  <div
                    key={d.id}
                    className="min-w-0 p-2.5 sm:p-4 rounded-xl bg-slate-50/75 border border-slate-200/85 hover:border-teal-300 hover:bg-white transition-all flex flex-col justify-between gap-2.5 sm:gap-3"
                  >
                    <div className="flex flex-col sm:flex-row items-start gap-2 sm:gap-3 min-w-0">
                      <div className="flex items-center gap-2 w-full sm:w-auto min-w-0">
                        <span className="flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-lg sm:rounded-xl bg-teal-50 border border-teal-200/80 text-[11px] sm:text-xs font-bold text-teal-800">
                          {initials}
                        </span>
                        <span className="sm:hidden font-bold text-slate-900 text-xs leading-snug line-clamp-2 break-words min-w-0 flex-1">
                          {d.name}
                        </span>
                      </div>

                      <div className="space-y-1 sm:space-y-1.5 min-w-0 w-full flex-1">
                        <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
                          <span className="hidden sm:inline font-bold text-slate-900 text-[15px] leading-snug break-words">
                            {d.name}
                          </span>
                          <span
                            className={`text-[9.5px] sm:text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded-full shrink-0 ${
                              d.active ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {d.active ? 'Active' : 'Inactive'}
                          </span>
                          <span
                            className={`text-[9.5px] sm:text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded-full shrink-0 ${
                              d.account?.hasPassword
                                ? 'bg-teal-50 text-teal-800 border border-teal-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {d.account?.hasPassword ? 'Pwd Set' : 'No Pwd'}
                          </span>
                        </div>

                        <div className="text-[11px] sm:text-xs text-slate-600 flex flex-wrap items-center gap-x-1.5 sm:gap-x-2 gap-y-0.5">
                          <span className="font-semibold text-teal-700 truncate max-w-full">{d.speciality?.name || 'General'}</span>
                          <span className="text-slate-300">&middot;</span>
                          <span className="whitespace-nowrap">{d.experienceYrs || 0}y</span>
                          <span className="text-slate-300">&middot;</span>
                          <span className="font-bold text-slate-800 tabular-nums whitespace-nowrap">₹{Number(d.fee || 0).toFixed(0)}</span>
                        </div>

                        <div className="text-[10.5px] sm:text-xs text-slate-500 flex flex-wrap items-center gap-1 sm:gap-1.5 pt-0.5">
                          {d.account?.loginId && (
                            <span className="rounded-md bg-white border border-slate-200 px-1.5 sm:px-2 py-0.5 font-mono text-[10px] sm:text-[11px] font-semibold text-teal-800 truncate max-w-full">
                              ID: {d.account.loginId}
                            </span>
                          )}
                          <span className="font-mono text-[10px] sm:text-xs text-slate-700 truncate max-w-full">
                            {d.account?.mobile || 'No mobile'}
                          </span>
                          {(d.email || d.account?.email) && (
                            <span className="text-[10px] sm:text-[11px] text-sky-700 font-medium truncate max-w-full">
                              ✉ {d.email || d.account?.email}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end gap-1.5 sm:gap-2 pt-2 border-t border-slate-200/75">
                      <button
                        type="button"
                        onClick={() => openCredentialsModal(d)}
                        className="col-span-2 sm:col-span-1 text-[10.5px] sm:text-xs font-semibold px-2 sm:px-3 py-1.5 rounded-lg bg-white border border-teal-200 text-teal-800 hover:bg-teal-50 transition-colors cursor-pointer text-center truncate"
                      >
                        Set ID / Password
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleStatus(d)}
                        disabled={togglingId === d.id || deletingId === d.id}
                        className={`text-[10px] sm:text-xs font-semibold px-1.5 sm:px-3 py-1.5 rounded-lg border transition-colors cursor-pointer text-center truncate ${
                          d.active
                            ? 'bg-white border-rose-200 text-rose-700 hover:bg-rose-50'
                            : 'bg-teal-700 text-white border-teal-700 hover:bg-teal-800'
                        }`}
                      >
                        {togglingId === d.id ? '…' : d.active ? 'Deactivate' : 'Activate'}
                      </button>

                      <button
                        type="button"
                        onClick={() => deleteDoctor(d)}
                        disabled={deletingId === d.id || togglingId === d.id}
                        className="text-[10px] sm:text-xs font-semibold px-1.5 sm:px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-600 bg-rose-50/50 hover:bg-rose-100/80 transition-colors cursor-pointer text-center truncate"
                      >
                        {deletingId === d.id ? '…' : 'Delete'}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Update Doctor Login ID & Password Modal */}
      <AnimatePresence>
        {credModalDoctor && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setCredModalDoctor(null)}
              className="fixed inset-0 bg-slate-900/55 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              className="relative z-10 w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-2xl p-4 sm:p-6 space-y-4 my-auto"
            >
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="min-w-0">
                  <h3 className="text-base font-display font-bold text-slate-900">
                    Doctor Login Credentials
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">
                    {credModalDoctor.name} &middot; {credModalDoctor.account?.mobile}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCredModalDoctor(null)}
                  className="h-8 w-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-xs cursor-pointer shrink-0"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSaveCredentials} className="space-y-3.5">
                <div>
                  <label className="label">Doctor Login ID</label>
                  <input
                    className="input font-mono"
                    placeholder="e.g. DOC101"
                    value={credForm.loginId}
                    onChange={(e) => setCredForm({ ...credForm, loginId: e.target.value.replace(/\s+/g, '') })}
                  />
                </div>

                <div>
                  <label className="label">Doctor Email ID (for Password Recovery)</label>
                  <input
                    className="input"
                    type="email"
                    placeholder="e.g. dr.priya@clinic.com"
                    value={credForm.email}
                    onChange={(e) => setCredForm({ ...credForm, email: e.target.value })}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="label !mb-0">New Password</label>
                    <button
                      type="button"
                      onClick={() => {
                        setCredForm((prev) => ({ ...prev, password: generateStrongPassword() }));
                        setShowCredPassword(true);
                      }}
                      className="text-[11px] font-semibold text-teal-700 hover:underline cursor-pointer shrink-0"
                    >
                      Generate
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      className="input !pr-16 font-mono"
                      type={showCredPassword ? 'text' : 'password'}
                      placeholder="Leave blank to keep current password"
                      value={credForm.password}
                      onChange={(e) => setCredForm({ ...credForm, password: e.target.value })}
                    />
                    <button
                      type="button"
                      onClick={() => setShowCredPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {showCredPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>

                <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setCredModalDoctor(null)}
                    className="btn-secondary !py-2 !px-4 text-xs justify-center"
                  >
                    Cancel
                  </button>
                  <button type="submit" disabled={savingCred} className="btn-primary !py-2 !px-5 text-xs justify-center">
                    {savingCred ? 'Saving…' : 'Save Credentials'}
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
