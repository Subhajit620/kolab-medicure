import { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import api, { apiErrorMessage } from '../../api/client';
import { PatientIcon, getInitials } from './PatientIcons';

const GENDERS = ['MALE', 'FEMALE', 'OTHER'];
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'];

export default function PersonalInfo() {
  const { activePatient, account, setPatients, switchActivePatient, refresh } = useAuth();
  const [formData, setFormData] = useState({
    name: '',
    mobile: account?.mobile || '',
    email: '',
    dob: '',
    gender: 'FEMALE',
    state: '',
    city: '',
    bloodGroup: 'O+',
    emergencyName: '',
    emergencyPhone: '',
    allergies: '',
    medicalHistory: '',
  });

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  useEffect(() => {
    if (!activePatient) {
      if (account?.mobile) {
        setFormData((prev) => ({ ...prev, mobile: prev.mobile || account.mobile }));
      }
      return;
    }

    let mounted = true;
    const savedExtra = localStorage.getItem(`arogyadisha_patient_extra_${activePatient.id}`);
    let localExtra = {};
    if (savedExtra) {
      try {
        localExtra = JSON.parse(savedExtra);
      } catch {
        // ignore
      }
    }

    api
      .get(`/patient-portal/profile-extra/${activePatient.id}`)
      .then((res) => {
        if (!mounted) return;
        const extra = { ...localExtra, ...(res.data?.extra || {}) };
        setFormData({
          name: activePatient.name || '',
          mobile: activePatient.mobile || account?.mobile || '',
          email: activePatient.email || '',
          dob: activePatient.dob ? new Date(activePatient.dob).toISOString().slice(0, 10) : '',
          gender: activePatient.gender || 'FEMALE',
          state: activePatient.state || '',
          city: activePatient.city || '',
          bloodGroup: extra.bloodGroup || 'O+',
          emergencyName: extra.emergencyName || '',
          emergencyPhone: extra.emergencyPhone || '',
          allergies: extra.allergies || '',
          medicalHistory: extra.medicalHistory || '',
        });
      })
      .catch(() => {
        if (!mounted) return;
        setFormData({
          name: activePatient.name || '',
          mobile: activePatient.mobile || account?.mobile || '',
          email: activePatient.email || '',
          dob: activePatient.dob ? new Date(activePatient.dob).toISOString().slice(0, 10) : '',
          gender: activePatient.gender || 'FEMALE',
          state: activePatient.state || '',
          city: activePatient.city || '',
          bloodGroup: localExtra.bloodGroup || 'O+',
          emergencyName: localExtra.emergencyName || '',
          emergencyPhone: localExtra.emergencyPhone || '',
          allergies: localExtra.allergies || '',
          medicalHistory: localExtra.medicalHistory || '',
        });
      });

    return () => {
      mounted = false;
    };
  }, [activePatient, account]);

  const handleChange = (field, val) => {
    setFormData((prev) => ({ ...prev, [field]: val }));
    if (message.text) setMessage({ type: '', text: '' });
  };

  const calculateCompletion = () => {
    const fields = ['name', 'dob', 'gender', 'mobile', 'email', 'city', 'state', 'bloodGroup', 'emergencyPhone'];
    const filled = fields.filter((f) => !!formData[f]?.trim?.() || !!formData[f]);
    return Math.round((filled.length / fields.length) * 100);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage({ type: '', text: '' });

    try {
      let savedPatient = null;

      if (activePatient) {
        const res = await api.put(`/patients/${activePatient.id}`, {
          name: formData.name,
          mobile: formData.mobile,
          email: formData.email,
          dob: formData.dob,
          gender: formData.gender,
          state: formData.state,
          city: formData.city,
        });
        savedPatient = res.data.patient;
        setPatients((prev) =>
          prev.map((p) => (p.id === activePatient.id ? { ...p, ...savedPatient } : p))
        );
      } else {
        const res = await api.post('/patients', {
          name: formData.name,
          mobile: formData.mobile || undefined,
          email: formData.email || undefined,
          dob: formData.dob,
          gender: formData.gender,
          state: formData.state || undefined,
          city: formData.city || undefined,
        });
        savedPatient = res.data.patient;
        setPatients((prev) => [...prev, savedPatient]);
        await switchActivePatient(savedPatient.id);
      }

      if (savedPatient?.id) {
        const extraPayload = {
          bloodGroup: formData.bloodGroup,
          emergencyName: formData.emergencyName,
          emergencyPhone: formData.emergencyPhone,
          allergies: formData.allergies,
          medicalHistory: formData.medicalHistory,
        };
        await api.put(`/patient-portal/profile-extra/${savedPatient.id}`, extraPayload).catch(() => {});
        localStorage.setItem(`arogyadisha_patient_extra_${savedPatient.id}`, JSON.stringify(extraPayload));
      }

      setMessage({
        type: 'success',
        text: activePatient
          ? 'Personal information saved.'
          : 'Primary patient profile created and activated.',
      });
      await refresh();
    } catch (err) {
      setMessage({ type: 'error', text: apiErrorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  const completionPct = calculateCompletion();
  const initials = getInitials(activePatient?.name || formData.name, 'PT');

  return (
    <div className="space-y-5 max-w-4xl">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Personal information</h1>
          <p className="mt-1 text-sm text-slate-500">
            Demographics, contact details, and medical background for{' '}
            <span className="font-medium text-slate-700">{activePatient?.name || formData.name || 'your profile'}</span>.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <span className="text-xs text-slate-500">Completeness</span>
          <div className="w-24 bg-slate-200/80 rounded-full h-2 overflow-hidden">
            <div
              className="h-2 rounded-full bg-teal-700 transition-all duration-300"
              style={{ width: `${completionPct}%` }}
            />
          </div>
          <span className="text-xs font-semibold text-slate-700 tabular-nums">{completionPct}%</span>
        </div>
      </header>

      {message.text && (
        <div
          role={message.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
            message.type === 'success'
              ? 'bg-teal-50 border-teal-200 text-teal-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <PatientIcon name={message.type === 'success' ? 'check' : 'alert'} className="h-4 w-4 shrink-0" />
          <span>{message.text}</span>
        </div>
      )}

      {/* Profile Summary Card */}
      <div className="card flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-teal-50 border border-teal-100 text-lg font-semibold text-teal-800">
          {initials}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-slate-900">
              {activePatient?.name || formData.name || 'Create primary profile'}
            </h2>
            <span className="rounded bg-teal-50 border border-teal-200/70 px-2 py-0.5 text-[11px] font-medium text-teal-800">
              {activePatient ? 'Active' : 'New'}
            </span>
            {activePatient && (
              <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-mono text-slate-600">
                ID {activePatient.id.slice(0, 8)}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">
            {activePatient?.age !== undefined ? `${activePatient.age} yrs` : '—'} ·{' '}
            {formData.gender ? formData.gender.charAt(0) + formData.gender.slice(1).toLowerCase() : '—'} ·{' '}
            Blood group {formData.bloodGroup || 'N/A'} ·{' '}
            {formData.city ? `${formData.city}${formData.state ? `, ${formData.state}` : ''}` : 'Location not set'}
          </p>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-5">
        {/* Section 1 */}
        <section className="card space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <PatientIcon name="user" className="h-4 w-4 text-teal-700" />
            <h3 className="text-sm font-semibold text-slate-900">Basic &amp; demographic details</h3>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Full name *</label>
              <input
                type="text"
                required
                className="input"
                value={formData.name}
                onChange={(e) => handleChange('name', e.target.value)}
                placeholder="Full legal name"
              />
            </div>

            <div>
              <label className="label">Date of birth *</label>
              <input
                type="date"
                required
                max={new Date().toISOString().slice(0, 10)}
                className="input"
                value={formData.dob}
                onChange={(e) => handleChange('dob', e.target.value)}
              />
            </div>

            <div>
              <label className="label">Gender *</label>
              <select
                className="input"
                value={formData.gender}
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
                value={formData.bloodGroup}
                onChange={(e) => handleChange('bloodGroup', e.target.value)}
              >
                {BLOOD_GROUPS.map((bg) => (
                  <option key={bg} value={bg}>{bg}</option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* Section 2 */}
        <section className="card space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <PatientIcon name="phone" className="h-4 w-4 text-teal-700" />
            <h3 className="text-sm font-semibold text-slate-900">Contact &amp; address</h3>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Mobile number</label>
              <input
                type="tel"
                className="input"
                value={formData.mobile}
                onChange={(e) => handleChange('mobile', e.target.value)}
                placeholder="+91 98765 43210"
              />
            </div>

            <div>
              <label className="label">Email address</label>
              <input
                type="email"
                className="input"
                value={formData.email}
                onChange={(e) => handleChange('email', e.target.value)}
                placeholder="patient@example.com"
              />
            </div>

            <div>
              <label className="label">City</label>
              <input
                type="text"
                className="input"
                value={formData.city}
                onChange={(e) => handleChange('city', e.target.value)}
                placeholder="e.g. Mumbai"
              />
            </div>

            <div>
              <label className="label">State / Province</label>
              <input
                type="text"
                className="input"
                value={formData.state}
                onChange={(e) => handleChange('state', e.target.value)}
                placeholder="e.g. Maharashtra"
              />
            </div>
          </div>
        </section>

        {/* Section 3 */}
        <section className="card space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <PatientIcon name="shield" className="h-4 w-4 text-teal-700" />
            <h3 className="text-sm font-semibold text-slate-900">Emergency &amp; clinical background</h3>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Emergency contact name</label>
              <input
                type="text"
                className="input"
                value={formData.emergencyName}
                onChange={(e) => handleChange('emergencyName', e.target.value)}
                placeholder="Spouse, parent, or relative"
              />
            </div>

            <div>
              <label className="label">Emergency contact phone</label>
              <input
                type="tel"
                className="input"
                value={formData.emergencyPhone}
                onChange={(e) => handleChange('emergencyPhone', e.target.value)}
                placeholder="Emergency phone number"
              />
            </div>
          </div>

          <div>
            <label className="label">Known drug or food allergies</label>
            <input
              type="text"
              className="input"
              value={formData.allergies}
              onChange={(e) => handleChange('allergies', e.target.value)}
              placeholder="e.g. Penicillin, Peanuts (or None)"
            />
          </div>

          <div>
            <label className="label">Pre-existing conditions or medical history</label>
            <textarea
              rows={3}
              className="input"
              value={formData.medicalHistory}
              onChange={(e) => handleChange('medicalHistory', e.target.value)}
              placeholder="e.g. Hypertension, Type-2 Diabetes, Asthma, previous surgeries..."
            />
          </div>
        </section>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving || !formData.name || !formData.dob}
            className="btn-primary min-w-[160px]"
          >
            {saving ? 'Saving changes…' : 'Save changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
