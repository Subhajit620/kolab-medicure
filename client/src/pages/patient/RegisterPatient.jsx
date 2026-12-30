import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import api, { apiErrorMessage } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { PatientIcon } from './PatientIcons';

const GENDERS = ['MALE', 'FEMALE', 'OTHER'];
const RELATIONSHIPS = ['Self', 'Spouse', 'Son', 'Daughter', 'Father', 'Mother', 'Brother', 'Sister', 'Grandparent', 'Other'];
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'];

const initialForm = {
  name: '',
  relationship: 'Spouse',
  mobile: '',
  email: '',
  dob: '',
  gender: 'FEMALE',
  state: '',
  city: '',
  bloodGroup: 'O+',
  emergencyPhone: '',
  makeActive: true,
};

export default function RegisterPatient() {
  const { setPatients, switchActivePatient, refresh } = useAuth();
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [successPatient, setSuccessPatient] = useState(null);
  const navigate = useNavigate();

  const todayStr = new Date().toISOString().slice(0, 10);

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (error) setError('');
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);

    try {
      const payload = {
        name: form.name.trim(),
        mobile: form.mobile.trim() || undefined,
        email: form.email.trim() || undefined,
        dob: form.dob,
        gender: form.gender,
        state: form.state.trim() || undefined,
        city: form.city.trim() || undefined,
      };

      const res = await api.post('/patients', payload);
      const newPatient = res.data.patient;

      setPatients((prev) => [...prev, newPatient]);

      const extraPayload = {
        relationship: form.relationship,
        bloodGroup: form.bloodGroup,
        emergencyPhone: form.emergencyPhone,
      };

      await api.put(`/patient-portal/profile-extra/${newPatient.id}`, extraPayload).catch(() => {});
      localStorage.setItem(`arogyadisha_patient_extra_${newPatient.id}`, JSON.stringify(extraPayload));

      if (form.makeActive) {
        await switchActivePatient(newPatient.id);
      }

      await refresh?.();
      setSuccessPatient(newPatient);
      setForm(initialForm);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-5">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Add a family member</h1>
          <p className="mt-1 text-sm text-slate-500">
            Create a separate profile to manage appointments, prescriptions, and vitals for a dependent.
          </p>
        </div>
        <Link to="/patient/change-patient" className="btn-secondary text-xs self-start sm:self-auto">
          View all profiles
        </Link>
      </header>

      {successPatient && (
        <div className="card border-teal-200 bg-teal-50/40 space-y-3">
          <div className="flex items-center gap-2.5 text-teal-900 font-semibold text-sm">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-teal-700 text-white">
              <PatientIcon name="check" className="h-3.5 w-3.5" strokeWidth={2.2} />
            </span>
            <span>Profile created for {successPatient.name}</span>
          </div>
          <div className="flex flex-wrap gap-2.5 pt-1">
            <button type="button" onClick={() => navigate('/patient')} className="btn-primary text-xs">
              Go to overview
            </button>
            <button type="button" onClick={() => navigate('/patient/book')} className="btn-secondary text-xs">
              Book appointment
            </button>
            <button
              type="button"
              onClick={() => setSuccessPatient(null)}
              className="btn-ghost text-xs"
            >
              Add another member
            </button>
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <PatientIcon name="alert" className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={submit} className="card space-y-6">
        <div className="space-y-4">
          <h2 className="border-b border-slate-100 pb-2.5 text-sm font-semibold text-slate-900">
            Basic &amp; relationship information
          </h2>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Full name *</label>
              <input
                type="text"
                required
                className="input"
                value={form.name}
                onChange={(e) => handleChange('name', e.target.value)}
                placeholder="e.g. Aarav Sharma"
              />
            </div>

            <div>
              <label className="label">Relationship</label>
              <select
                className="input"
                value={form.relationship}
                onChange={(e) => handleChange('relationship', e.target.value)}
              >
                {RELATIONSHIPS.map((rel) => (
                  <option key={rel} value={rel}>{rel}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="label">Date of birth *</label>
              <input
                type="date"
                required
                max={todayStr}
                className="input"
                value={form.dob}
                onChange={(e) => handleChange('dob', e.target.value)}
              />
            </div>

            <div>
              <label className="label">Gender *</label>
              <select
                className="input"
                value={form.gender}
                onChange={(e) => handleChange('gender', e.target.value)}
              >
                {GENDERS.map((g) => (
                  <option key={g} value={g}>
                    {g.charAt(0) + g.slice(1).toLowerCase()}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="label">Blood group</label>
              <select
                className="input"
                value={form.bloodGroup}
                onChange={(e) => handleChange('bloodGroup', e.target.value)}
              >
                {BLOOD_GROUPS.map((bg) => (
                  <option key={bg} value={bg}>{bg}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="label">Mobile number (optional)</label>
              <input
                type="tel"
                className="input"
                value={form.mobile}
                onChange={(e) => handleChange('mobile', e.target.value)}
                placeholder="Defaults to account mobile"
              />
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <h2 className="border-b border-slate-100 pb-2.5 text-sm font-semibold text-slate-900">
            Contact &amp; location (optional)
          </h2>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Email address</label>
              <input
                type="email"
                className="input"
                value={form.email}
                onChange={(e) => handleChange('email', e.target.value)}
                placeholder="patient@example.com"
              />
            </div>

            <div>
              <label className="label">Emergency contact phone</label>
              <input
                type="tel"
                className="input"
                value={form.emergencyPhone}
                onChange={(e) => handleChange('emergencyPhone', e.target.value)}
                placeholder="+91 98765 43210"
              />
            </div>

            <div>
              <label className="label">City</label>
              <input
                type="text"
                className="input"
                value={form.city}
                onChange={(e) => handleChange('city', e.target.value)}
                placeholder="e.g. Bengaluru"
              />
            </div>

            <div>
              <label className="label">State</label>
              <input
                type="text"
                className="input"
                value={form.state}
                onChange={(e) => handleChange('state', e.target.value)}
                placeholder="e.g. Karnataka"
              />
            </div>
          </div>
        </div>

        <label className="flex items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 cursor-pointer text-xs sm:text-sm text-slate-700">
          <input
            type="checkbox"
            checked={form.makeActive}
            onChange={(e) => handleChange('makeActive', e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
          />
          <span>Switch to this profile immediately after creation</span>
        </label>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={() => navigate('/patient/change-patient')}
            className="btn-secondary w-full sm:w-auto"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !form.name.trim() || !form.dob}
            className="btn-primary w-full sm:w-auto sm:min-w-[160px]"
          >
            {busy ? 'Creating profile…' : 'Create profile'}
          </button>
        </div>
      </form>
    </div>
  );
}
