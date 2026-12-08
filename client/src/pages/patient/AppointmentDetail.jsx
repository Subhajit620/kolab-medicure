import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import api, { apiErrorMessage } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import PrescriptionModal from '../../components/PrescriptionModal';
import { PatientIcon, getInitials } from './PatientIcons';

const STATUS_BADGE = {
  CONFIRMED: 'bg-teal-50 text-teal-800 border-teal-200/80',
  COMPLETED: 'bg-slate-100 text-slate-700 border-slate-200/80',
  CANCELLED: 'bg-rose-50 text-rose-700 border-rose-200/80',
  NO_SHOW: 'bg-amber-50 text-amber-800 border-amber-200/80',
  PENDING_PAYMENT: 'bg-amber-50 text-amber-800 border-amber-200/80',
};

export default function AppointmentDetail() {
  const { id } = useParams();
  const { activePatient, loading } = useAuth();
  if (loading) return <p className="text-sm text-slate-500">Loading visit record…</p>;
  if (!activePatient) return <div className="card text-sm text-slate-600">Select a patient profile to view a visit record.</div>;
  return <VisitRecord key={`${activePatient.id}:${id}`} id={id} patient={activePatient} />;
}

function VisitRecord({ id, patient }) {
  const [appt, setAppt] = useState(null);
  const [libraryReports, setLibraryReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showRxModal, setShowRxModal] = useState(false);
  const [error, setError] = useState('');
  const [uploadStatus, setUploadStatus] = useState('');
  const [uploading, setUploading] = useState(false);
  const [sharingId, setSharingId] = useState(null);
  const [removingDocId, setRemovingDocId] = useState(null);

  const loadLibrary = () =>
    api
      .get('/patient-portal/reports', { params: { patientId: patient.id } })
      .then((res) => setLibraryReports(res.data.reports || []))
      .catch(() => {});

  useEffect(() => {
    let active = true;
    setLoading(true);
    setAppt(null);
    Promise.all([
      api.get(`/patient-portal/visits/${id}`),
      api.get('/patient-portal/reports', { params: { patientId: patient.id } }).catch(() => ({ data: { reports: [] } })),
    ])
      .then(([visitRes, libRes]) => {
        if (!active) return;
        setAppt(visitRes.data.appointment);
        setLibraryReports(libRes.data.reports || []);
      })
      .catch((failure) => {
        if (active) setError(apiErrorMessage(failure));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, patient.id]);

  if (loading) return <div className="card text-sm text-slate-500">Loading visit record…</div>;
  if (!appt) {
    return (
      <div className="card max-w-2xl space-y-3">
        <p role="alert" className="text-sm text-slate-700">{error || 'Visit record not found.'}</p>
        <Link to="/patient/past-records" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:underline">
          <PatientIcon name="arrowLeft" className="h-4 w-4" />
          <span>Back to visit records</span>
        </Link>
      </div>
    );
  }

  async function attachReport(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (!data.get('file')?.size) return;
    setUploading(true);
    setUploadStatus('');
    try {
      const response = await api.post(`/appointments/${id}/documents`, data);
      setAppt((previous) => ({ ...previous, documents: [...(previous.documents || []), response.data.document] }));
      form.reset();
      setUploadStatus('Report uploaded to your library and shared with this visit.');
      await loadLibrary();
    } catch (failure) {
      setUploadStatus(apiErrorMessage(failure));
    } finally {
      setUploading(false);
    }
  }

  async function shareFromLibrary(reportId) {
    if (sharingId) return;
    setSharingId(reportId);
    setUploadStatus('');
    try {
      const { data } = await api.post(`/appointments/${id}/documents/share`, { reportId });
      if (data.document) {
        setAppt((prev) => {
          const existing = prev.documents || [];
          if (existing.some((d) => d.id === data.document.id)) return prev;
          return { ...prev, documents: [...existing, data.document] };
        });
      }
      setUploadStatus('Shared report from your library to this visit.');
      await loadLibrary();
    } catch (failure) {
      setUploadStatus(apiErrorMessage(failure));
    } finally {
      setSharingId(null);
    }
  }

  async function removeFromVisit(docId) {
    if (removingDocId) return;
    setRemovingDocId(docId);
    setUploadStatus('');
    try {
      await api.delete(`/appointments/${id}/documents/${docId}`);
      setAppt((prev) => ({ ...prev, documents: (prev.documents || []).filter((d) => d.id !== docId) }));
      setUploadStatus('Removed from this visit. The report remains in your library.');
      await loadLibrary();
    } catch (failure) {
      setUploadStatus(apiErrorMessage(failure));
    } finally {
      setRemovingDocId(null);
    }
  }

  const meetingEnded = Date.now() > new Date(appt.slot.start).getTime() + 120 * 60 * 1000;
  const canShareToVisit = ['CONFIRMED', 'COMPLETED'].includes(appt.status);
  const sharedUrls = new Set((appt.documents || []).map((d) => d.fileUrl));
  const availableLibraryReports = libraryReports.filter((r) => !sharedUrls.has(r.fileUrl));

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <Link
          to="/patient/past-records"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors"
        >
          <PatientIcon name="arrowLeft" className="h-3.5 w-3.5" />
          <span>Back to visit records</span>
        </Link>
      </div>

      {/* Visit Header Card */}
      <section className="card space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-teal-50 border border-teal-100 text-sm font-semibold text-teal-800">
              {getInitials(appt.doctor?.name, 'DR')}
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-semibold text-slate-900">{appt.doctor?.name}</h1>
              <p className="text-sm text-teal-700 font-medium">{appt.doctor?.speciality}</p>
            </div>
          </div>
          <span
            className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-medium ${
              STATUS_BADGE[appt.status] || 'bg-slate-100 text-slate-700 border-slate-200'
            }`}
          >
            {appt.status}
          </span>
        </div>

        {/* Metadata Grid */}
        <div className="grid sm:grid-cols-3 gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-4 text-sm">
          <div>
            <p className="text-xs text-slate-500">Date &amp; time</p>
            <p className="mt-0.5 font-medium text-slate-900 tabular-nums">
              {new Date(appt.slot.start).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Consultation mode</p>
            <p className="mt-0.5 font-medium text-slate-900">
              {appt.mode === 'VIDEO' ? 'Video consultation' : 'In-clinic visit'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Patient</p>
            <p className="mt-0.5 font-medium text-slate-900">{appt.patient?.name}</p>
          </div>
        </div>

        {(appt.symptoms || appt.payment) && (
          <div className="space-y-2.5 text-sm">
            {appt.symptoms && (
              <div>
                <p className="text-xs font-medium text-slate-500">Reported symptoms</p>
                <p className="mt-0.5 text-slate-700">{appt.symptoms}</p>
              </div>
            )}
            {appt.payment && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 pt-1">
                <span className="font-medium text-slate-700">Payment:</span>
                <span className="tabular-nums font-semibold text-slate-900">₹{Number(appt.payment.amount).toFixed(2)}</span>
                <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-600">{appt.payment.status}</span>
                {appt.payment.promoCode && (
                  <span className="text-teal-700 font-medium">Promo: {appt.payment.promoCode}</span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Action Row */}
        <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-4">
          {appt.mode === 'VIDEO' && appt.status === 'CONFIRMED' && (
            meetingEnded ? (
              <span className="rounded-md bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-500">
                Video session window ended
              </span>
            ) : (
              <Link to={`/consultation/${appt.id}`} className="btn-primary">
                <PatientIcon name="video" className="h-4 w-4" />
                <span>Join video consultation</span>
              </Link>
            )
          )}
          <Link className="btn-secondary" to={`/patient/messages/${appt.id}`}>
            <PatientIcon name="message" className="h-4 w-4 text-slate-500" />
            <span>Messages</span>
          </Link>
          {appt.doctor?.id && (
            <Link className="btn-secondary" to="/patient/book" state={{ doctorId: appt.doctor.id, mode: appt.mode }}>
              Book follow-up
            </Link>
          )}
        </div>
      </section>

      {/* Prescription */}
      {appt.prescription && (
        <section className="card space-y-4 border-teal-200/80 bg-teal-50/25">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <PatientIcon name="rx" className="h-4 w-4 text-teal-700" />
              <h2 className="text-base font-semibold text-slate-900">Prescription</h2>
            </div>
            <button
              type="button"
              onClick={() => setShowRxModal(true)}
              className="btn-primary !py-1.5 !px-3.5 text-xs"
            >
              View &amp; print prescription
            </button>
          </div>
          <ul className="divide-y divide-teal-100/80 rounded-lg border border-teal-100 bg-white">
            {(appt.prescription.medicines || []).map((m, i) => (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5 text-sm">
                <span className="font-medium text-slate-900">{m.name}</span>
                <span className="text-xs text-slate-600">
                  {m.dosage} {m.frequency ? `· ${m.frequency}` : ''}
                </span>
              </li>
            ))}
          </ul>
          {appt.prescription.notes && (
            <p className="text-sm text-slate-600 whitespace-pre-wrap break-words">{appt.prescription.notes}</p>
          )}
        </section>
      )}

      {/* Doctor's Visit Report */}
      {appt.report && (
        <section className="card space-y-2.5">
          <h2 className="text-base font-semibold text-slate-900">Doctor&apos;s visit report</h2>
          <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-wrap break-words">{appt.report.content}</p>
        </section>
      )}

      {/* Visit-Specific Shared Reports */}
      <section className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <PatientIcon name="paperclip" className="h-4 w-4 text-teal-700" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">Reports shared with this visit</h2>
              <p className="text-xs text-slate-500">
                Only reports listed here are visible to {appt.doctor?.name}.
              </p>
            </div>
          </div>
          <Link to="/patient/upload-documents" className="text-xs font-semibold text-teal-700 hover:underline">
            Open report library
          </Link>
        </div>

        {appt.documents?.length ? (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200/80">
            {appt.documents.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <a
                    className="block truncate font-medium text-teal-700 hover:underline"
                    href={d.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {d.fileName}
                  </a>
                  {d.uploadedAt && (
                    <span className="text-xs text-slate-400 tabular-nums">
                      Shared {new Date(d.uploadedAt).toLocaleDateString()}
                    </span>
                  )}
                </div>
                {canShareToVisit && (
                  <button
                    type="button"
                    disabled={removingDocId === d.id}
                    onClick={() => removeFromVisit(d.id)}
                    className="text-xs font-medium text-slate-500 hover:text-rose-600 cursor-pointer shrink-0"
                  >
                    {removingDocId === d.id ? 'Removing…' : 'Remove from visit'}
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">No reports are shared with this visit yet.</p>
        )}

        {uploadStatus && (
          <p role="status" className="rounded-lg border border-teal-200/80 bg-teal-50/60 px-3 py-2 text-xs font-medium text-teal-900">
            {uploadStatus}
          </p>
        )}

        {/* Share existing report from this patient's library */}
        {canShareToVisit && availableLibraryReports.length > 0 && (
          <div className="space-y-2.5 border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-800">
                Share from {patient.name}&apos;s report library
              </p>
              <span className="text-[11px] text-slate-400">
                {availableLibraryReports.length} available
              </span>
            </div>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200/75 bg-slate-50/50">
              {availableLibraryReports.map((report) => (
                <li key={report.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-900">{report.title}</p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {report.category}
                      {report.docDate ? ` · ${new Date(report.docDate).toLocaleDateString()}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={sharingId === report.id}
                    onClick={() => shareFromLibrary(report.id)}
                    className="btn-secondary !py-1 !px-3 text-xs shrink-0"
                  >
                    {sharingId === report.id ? 'Sharing…' : 'Share to visit'}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Upload new report (saves to library + shares with this visit) */}
        {canShareToVisit && (
          <form onSubmit={attachReport} className="space-y-3 border-t border-slate-100 pt-4">
            <label htmlFor="visit-report" className="label">
              Upload a new report (saves to {patient.name}&apos;s library &amp; shares with this visit)
            </label>
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <input
                id="visit-report"
                name="file"
                type="file"
                required
                className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-medium file:text-slate-700 hover:file:bg-slate-200 cursor-pointer"
              />
              <button disabled={uploading} className="btn-secondary shrink-0 text-xs" type="submit">
                {uploading ? 'Uploading…' : 'Upload & share'}
              </button>
            </div>
          </form>
        )}
      </section>

      <PrescriptionModal
        isOpen={showRxModal}
        onClose={() => setShowRxModal(false)}
        appointment={appt}
        patient={appt.patient || patient}
      />
    </div>
  );
}
