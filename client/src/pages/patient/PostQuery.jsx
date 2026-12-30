import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { apiErrorMessage } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { PatientIcon, getInitials } from './PatientIcons';

const MAX_LEN = 500;

const QUICK_CONCERNS = [
  'Persistent fever & body ache for 2 days',
  'Itchy skin rash or allergic reaction',
  'Acid reflux & stomach discomfort after meals',
  'Frequent migraine headaches & eye strain',
  'Chest tightness or blood pressure check',
  'Child cough, cold, or pediatric advice',
];

export default function PostQuery() {
  const navigate = useNavigate();
  const { activePatient } = useAuth();
  const [description, setDescription] = useState(() => {
    try {
      const saved = sessionStorage.getItem('arogyadisha_draft_query') || '';
      if (saved) sessionStorage.removeItem('arogyadisha_draft_query');
      return saved;
    } catch {
      return '';
    }
  });
  const [category, setCategory] = useState('');
  const [file, setFile] = useState(null);
  const [result, setResult] = useState(null);
  const [pastQueries, setPastQueries] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const loadPastQueries = async () => {
    setLoadingHistory(true);
    try {
      const res = await api.get('/queries/mine');
      setPastQueries(res.data.queries || []);
    } catch {
      setPastQueries([]);
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    loadPastQueries();
  }, [activePatient?.id]);

  const submit = async (e) => {
    e?.preventDefault();
    if (!description.trim()) return;
    setError('');
    setBusy(true);
    try {
      const form = new FormData();
      form.append('description', description.trim());
      if (category) form.append('category', category);
      if (file) form.append('attachment', file);
      const res = await api.post('/queries', form, { headers: { 'Content-Type': 'multipart/form-data' } });
      setResult(res.data);
      setDescription('');
      setCategory('');
      setFile(null);
      await loadPastQueries();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Symptom triage</h1>
        <p className="mt-1 text-sm text-slate-500">
          Not sure which department to book? Describe symptoms for{' '}
          <span className="font-medium text-slate-700">{activePatient?.name || 'your profile'}</span> to get matched with the right speciality.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form Card (7 cols) */}
        <section className="card lg:col-span-7 space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900">Describe your concern</h2>
            <p className="text-xs text-slate-500 mt-0.5">Include duration, severity, and any recent medications.</p>
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              {error}
            </div>
          )}

          <form onSubmit={submit} className="space-y-4">
            <div>
              <label className="label" htmlFor="query-category">Duration or area (optional)</label>
              <input
                id="query-category"
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. 3 days, Skin, Digestion, Fever"
                className="input"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="label !mb-0" htmlFor="query-description">Symptom description *</label>
                <span className="text-xs text-slate-400 tabular-nums">
                  {description.length}/{MAX_LEN}
                </span>
              </div>
              <textarea
                id="query-description"
                rows={4}
                maxLength={MAX_LEN}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe your symptoms, when they started, and any medications taken..."
                className="input resize-none"
              />
            </div>

            <div>
              <label className="label">Attach photo or lab report (optional, max 4 MB)</label>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-medium file:bg-slate-100 file:text-slate-700 hover:file:bg-slate-200 cursor-pointer border border-slate-200 rounded-lg p-1.5 bg-slate-50/70"
              />
            </div>

            <button
              type="submit"
              disabled={!description.trim() || busy}
              className="btn-primary w-full py-2.5"
            >
              <PatientIcon name="send" className="h-4 w-4" />
              <span>{busy ? 'Matching specialist…' : 'Find recommended speciality'}</span>
            </button>
          </form>
        </section>

        {/* Quick Examples Sidebar (5 cols) */}
        <aside className="card lg:col-span-5 space-y-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Common symptom examples</h2>
            <p className="text-xs text-slate-500 mt-0.5">Select an example to pre-fill the description.</p>
          </div>
          <div className="flex flex-col gap-2">
            {QUICK_CONCERNS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => setDescription(prompt)}
                className="rounded-lg border border-slate-200/90 bg-slate-50/60 hover:border-teal-300 hover:bg-teal-50/40 px-3.5 py-2.5 text-left text-xs font-medium text-slate-700 hover:text-teal-900 transition-colors cursor-pointer"
              >
                {prompt}
              </button>
            ))}
          </div>
          <p className="border-t border-slate-100 pt-3 text-[11px] text-slate-400 leading-relaxed">
            This tool helps route you to a relevant medical department and does not replace emergency care.
          </p>
        </aside>
      </div>

      {/* Routing Result */}
      {result && (
        <section className="card space-y-4 border-teal-200 bg-teal-50/25">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-700 text-white">
              <PatientIcon name="check" className="h-4 w-4" strokeWidth={2.2} />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Recommended department:{' '}
                <span className="text-teal-700">{result.matchedSpeciality?.name || 'General Physician'}</span>
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Choose an available specialist below to schedule a consultation.
              </p>
            </div>
          </div>

          {result.recommendedDoctors?.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {result.recommendedDoctors.map((doc) => (
                <div
                  key={doc.id}
                  className="rounded-xl bg-white border border-slate-200/90 p-4 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-50 border border-teal-100 text-xs font-semibold text-teal-800">
                      {getInitials(doc.name, 'DR')}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-slate-900">{doc.name}</div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        ₹{Number(doc.fee).toFixed(0)} · {doc.experienceYrs || 8}+ yrs exp
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        `/patient/book?doctorId=${encodeURIComponent(doc.id)}${
                          doc.specialityId ? `&specialityId=${encodeURIComponent(doc.specialityId)}` : ''
                        }`,
                        { state: { doctorId: doc.id, specialityId: doc.specialityId } }
                      )
                    }
                    className="btn-primary !py-2 text-xs w-full"
                  >
                    Book consultation
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500">
              No doctors listed for this department right now. You can browse all specialists from Find a doctor.
            </p>
          )}
        </section>
      )}

      {/* Past Queries */}
      <section className="card space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Previous queries ({pastQueries.length})
            </h2>
            <p className="text-xs text-slate-500">Past symptom submissions and matched departments</p>
          </div>
        </div>

        {loadingHistory ? (
          <div className="py-6 text-center text-xs text-slate-500">Loading query history…</div>
        ) : pastQueries.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">
            No symptom queries submitted yet for {activePatient?.name || 'this profile'}.
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 gap-3.5">
            {pastQueries.map((q) => (
              <div
                key={q.id}
                className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 flex flex-col justify-between gap-3 text-xs"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded bg-teal-50 border border-teal-200/70 px-2 py-0.5 font-medium text-teal-800">
                      {q.matchedSpecialityName || 'General Physician'}
                    </span>
                    <span className="text-slate-400 tabular-nums">
                      {new Date(q.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-slate-800 leading-relaxed break-words">{q.description}</p>
                  {q.category && <p className="text-slate-500 break-words">Note: {q.category}</p>}
                </div>

                <div className="border-t border-slate-200/70 pt-2.5 flex flex-wrap items-center justify-between gap-2">
                  {q.attachmentUrl ? (
                    <a
                      href={q.attachmentUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-teal-700 hover:underline"
                    >
                      <PatientIcon name="paperclip" className="h-3.5 w-3.5" />
                      <span>View attachment</span>
                    </a>
                  ) : (
                    <span className="text-slate-400">No attachment</span>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        `/patient/book${
                          q.matchedSpecialityId ? `?specialityId=${encodeURIComponent(q.matchedSpecialityId)}` : ''
                        }`
                      )
                    }
                    className="font-semibold text-teal-700 hover:underline cursor-pointer"
                  >
                    Book specialist
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
