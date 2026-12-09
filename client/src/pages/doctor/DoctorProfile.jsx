import { useEffect, useState } from 'react';
import api, { apiErrorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { Reveal } from '../../components/motion';

const SEX_OPTIONS = ['MALE', 'FEMALE', 'OTHER'];

function LockedField({ label, value }) {
  return (
    <div>
      <label className="label">
        {label} <span className="text-slate-400 font-normal">(verified)</span>
      </label>
      <input className="input bg-slate-50 text-slate-500" value={value || ''} disabled readOnly />
    </div>
  );
}

export default function DoctorProfile() {
  const [form, setForm] = useState(null);
  const [specialities, setSpecialities] = useState([]);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const toast = useToast();

  useEffect(() => {
    Promise.all([api.get('/doctor/me'), api.get('/specialities')])
      .then(([meRes, specRes]) => {
        setForm({ ...meRes.data.doctor, dob: meRes.data.doctor.dob ? meRes.data.doctor.dob.slice(0, 10) : '' });
        setSpecialities(specRes.data.specialities || []);
      })
      .catch((err) => setLoadError(apiErrorMessage(err)));
  }, []);

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  const save = async () => {
    if (form.fee === '' || form.fee === null || Number(form.fee) < 0) {
      toast.error('Please enter a valid video consultation fee.');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        title: form.title,
        firstName: form.firstName,
        middleName: form.middleName,
        lastName: form.lastName,
        email: form.email,
        sex: form.sex || null,
        dob: form.dob || null,
        address: form.address,
        clinicLocation: form.clinicLocation,
        specialityId: form.specialityId,
        registrationNo: form.registrationNo,
        experienceYrs: form.experienceYrs === '' || form.experienceYrs === null ? 0 : Number(form.experienceYrs),
        fee: Number(form.fee),
        clinicFee: form.clinicFee === '' || form.clinicFee === null ? 0 : Number(form.clinicFee),
        languages:
          typeof form.languages === 'string'
            ? form.languages.split(',').map((s) => s.trim()).filter(Boolean)
            : form.languages,
        photoUrl: form.photoUrl,
        bio: form.bio,
      };
      const res = await api.put('/doctor/me', payload);
      setForm({ ...res.data.doctor, dob: res.data.doctor.dob ? res.data.doctor.dob.slice(0, 10) : '' });
      toast.success('Doctor profile updated.');
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (loadError) return <div className="card text-sm text-rose-600">{loadError}</div>;
  if (!form) return <div className="card py-10 text-center text-sm text-slate-400">Loading profile…</div>;

  const displayName = [form.title, form.firstName, form.middleName, form.lastName].filter(Boolean).join(' ') || form.name || 'Doctor';
  const specName = specialities.find((s) => s.id === form.specialityId)?.name || 'Specialist';
  const initials = displayName
    .replace(/^Dr\.?\s*/i, '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

  return (
    <div className="max-w-4xl space-y-5">
      {/* Live Patient-Facing Profile Preview */}
      <Reveal className="rounded-2xl bg-gradient-to-r from-slate-900 via-slate-800 to-teal-950 text-white p-5 sm:p-6 shadow-elevated border border-teal-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          {form.photoUrl ? (
            <img
              src={form.photoUrl}
              alt={displayName}
              className="h-14 w-14 rounded-2xl object-cover border border-white/20 shrink-0"
            />
          ) : (
            <div className="h-14 w-14 rounded-2xl bg-teal-500/20 border border-teal-400/35 text-teal-200 flex items-center justify-center font-display font-bold text-lg shrink-0">
              {initials || 'Dr'}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-teal-300">Public Patient Preview</p>
            <h3 className="text-lg sm:text-xl font-display font-bold text-white truncate">{displayName}</h3>
            <p className="text-xs text-slate-300 truncate">
              {specName}
              {form.experienceYrs ? ` · ${form.experienceYrs} yrs exp.` : ''}
              {form.registrationNo ? ` · Reg. ${form.registrationNo}` : ''}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
          <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-center">
            <div className="text-[10px] uppercase text-teal-200 font-semibold">Video</div>
            <div className="text-sm font-bold text-white tabular-nums">&#8377;{Number(form.fee || 0)}</div>
          </div>
          <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-center">
            <div className="text-[10px] uppercase text-slate-300 font-semibold">In-Clinic</div>
            <div className="text-sm font-bold text-white tabular-nums">&#8377;{Number(form.clinicFee || form.fee || 0)}</div>
          </div>
        </div>
      </Reveal>

      <Reveal className="card space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h3 className="text-base font-bold text-slate-900">Personal Details</h3>
          <p className="text-xs text-slate-500 mt-0.5">Your clinician identity shown on digital prescriptions and bookings.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="label">Title</label>
            <input className="input" value={form.title || ''} onChange={set('title')} placeholder="Dr." />
          </div>
          <div>
            <label className="label">First Name</label>
            <input className="input" value={form.firstName || ''} onChange={set('firstName')} />
          </div>
          <div>
            <label className="label">Middle Name</label>
            <input className="input" value={form.middleName || ''} onChange={set('middleName')} />
          </div>
          <div>
            <label className="label">Last Name</label>
            <input className="input" value={form.lastName || ''} onChange={set('lastName')} />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          <div>
            <label className="label">Email</label>
            <input className="input" type="email" value={form.email || ''} onChange={set('email')} />
          </div>
          <div>
            <label className="label">Sex</label>
            <select className="input" value={form.sex || ''} onChange={set('sex')}>
              <option value="">Select</option>
              {SEX_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Date of Birth</label>
            <input type="date" className="input" value={form.dob || ''} onChange={set('dob')} />
          </div>
        </div>

        <div>
          <label className="label">Address</label>
          <input className="input" value={form.address || ''} onChange={set('address')} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 items-end gap-3">
          <LockedField label="Mobile Number" value={form.mobile} />
          <LockedField label="City" value={form.city} />
          <LockedField label="State" value={form.state} />
        </div>
      </Reveal>

      <Reveal delay={0.06} className="card space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h3 className="text-base font-bold text-slate-900">Practice &amp; Fee Details</h3>
          <p className="text-xs text-slate-500 mt-0.5">Configure specialty, credentials, consultation fees, and patient-facing bio.</p>
        </div>

        <div>
          <label className="label">Full Clinic Location</label>
          <input className="input" value={form.clinicLocation || ''} onChange={set('clinicLocation')} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          <div>
            <label className="label">Specialty</label>
            <select className="input" value={form.specialityId || ''} onChange={set('specialityId')}>
              {specialities.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Registration Number</label>
            <input className="input font-mono" value={form.registrationNo || ''} onChange={set('registrationNo')} />
          </div>
          <div>
            <label className="label">Experience (years)</label>
            <input type="number" min="0" className="input" value={form.experienceYrs ?? ''} onChange={set('experienceYrs')} />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="label">Video consultation fee (&#8377;)</label>
            <input type="number" min="0" className="input" value={form.fee ?? ''} onChange={set('fee')} />
          </div>
          <div>
            <label className="label">In-clinic consultation fee (&#8377;)</label>
            <input type="number" min="0" className="input" value={form.clinicFee ?? ''} onChange={set('clinicFee')} />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="label">Languages (comma separated)</label>
            <input
              className="input"
              value={Array.isArray(form.languages) ? form.languages.join(', ') : form.languages || ''}
              onChange={set('languages')}
            />
          </div>
          <div>
            <label className="label">Photo URL</label>
            <input className="input" value={form.photoUrl || ''} onChange={set('photoUrl')} placeholder="https://..." />
          </div>
        </div>

        <div>
          <label className="label">Clinical Bio</label>
          <textarea className="input" rows={4} value={form.bio || ''} onChange={set('bio')} />
        </div>

        <div className="pt-2 border-t border-slate-100 flex justify-end">
          <button type="button" className="btn-primary w-full sm:w-auto px-6 py-2.5" disabled={busy} onClick={save}>
            {busy ? 'Saving changes…' : 'Save Profile Changes'}
          </button>
        </div>
      </Reveal>
    </div>
  );
}
