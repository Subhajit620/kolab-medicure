import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import api, { apiErrorMessage } from '../../api/client';
import { PatientIcon, getInitials } from './PatientIcons';

const CATEGORIES = [
  'Lab Report',
  'Prescription',
  'Radiology / Scan (X-Ray, MRI, CT)',
  'Discharge Summary',
  'Vaccination Certificate',
  'Insurance / Medical Bill',
  'Other Medical Record',
];

function formatShortDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatFileSize(bytes) {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function UploadDocuments() {
  const { activePatient, patients: authPatients } = useAuth();
  const [reports, setReports] = useState([]);
  const [familyPatients, setFamilyPatients] = useState([]);
  const [visitsByPatient, setVisitsByPatient] = useState({});
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');
  const [statusNotice, setStatusNotice] = useState('');

  // Filters
  const [selectedPatientFilter, setSelectedPatientFilter] = useState('all');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [search, setSearch] = useState('');

  // Upload modal state
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [uploadPatientId, setUploadPatientId] = useState('');
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [docDate, setDocDate] = useState(new Date().toISOString().slice(0, 10));
  const [uploadShareIds, setUploadShareIds] = useState([]);
  const [notes, setNotes] = useState('');
  const fileInputRef = useRef(null);

  // Manage visit-sharing modal state
  const [sharingReport, setSharingReport] = useState(null);
  const [selectedVisitIds, setSelectedVisitIds] = useState([]);
  const [savingShares, setSavingShares] = useState(false);
  const [shareError, setShareError] = useState('');

  // Preview modal
  const [previewDoc, setPreviewDoc] = useState(null);

  const loadLibrary = async () => {
    try {
      const { data } = await api.get('/patient-portal/reports', { params: { patientId: 'all' } });
      setReports(data.reports || []);
      setFamilyPatients(data.patients || []);
      setVisitsByPatient(data.visitsByPatient || {});
      setPageError('');
    } catch (err) {
      setPageError(apiErrorMessage(err, 'Could not load the family report library.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLibrary();
  }, [activePatient?.id]);

  // Default upload owner when opening the upload modal
  const openUploadModal = () => {
    const defaultOwner =
      selectedPatientFilter !== 'all'
        ? selectedPatientFilter
        : activePatient?.id || familyPatients[0]?.id || authPatients[0]?.id || '';
    setUploadPatientId(defaultOwner);
    setUploadShareIds([]);
    setUploadError('');
    setFile(null);
    setTitle('');
    setNotes('');
    setCategory(CATEGORIES[0]);
    setDocDate(new Date().toISOString().slice(0, 10));
    setShowUploadModal(true);
  };

  const handleFileChange = (e) => {
    const f = e.target.files?.[0];
    if (f) {
      if (f.size > 4 * 1024 * 1024) {
        setUploadError('File exceeds the 4 MB limit. Please select a smaller file.');
        return;
      }
      setUploadError('');
      setFile(f);
      if (!title) setTitle(f.name.replace(/\.[^/.]+$/, ''));
    }
  };

  const toggleUploadShareVisit = (visitId) => {
    setUploadShareIds((prev) =>
      prev.includes(visitId) ? prev.filter((id) => id !== visitId) : [...prev, visitId]
    );
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file || !uploadPatientId) return;

    setUploadError('');
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('patientId', uploadPatientId);
      formData.append('title', title || file.name);
      formData.append('category', category);
      formData.append('docDate', docDate);
      if (notes) formData.append('notes', notes);
      if (uploadShareIds.length > 0) {
        formData.append('appointmentIds', JSON.stringify(uploadShareIds));
      }

      await api.post('/patient-portal/reports', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setShowUploadModal(false);
      setStatusNotice(
        uploadShareIds.length > 0
          ? `Report added to library and shared with ${uploadShareIds.length} ${uploadShareIds.length === 1 ? 'visit' : 'visits'}.`
          : 'Report saved to the family library.'
      );
      await loadLibrary();
    } catch (err) {
      setUploadError(apiErrorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const openShareModal = (report) => {
    setSharingReport(report);
    setSelectedVisitIds((report.sharedVisits || []).map((v) => v.appointmentId));
    setShareError('');
  };

  const toggleShareVisit = (visitId) => {
    setSelectedVisitIds((prev) =>
      prev.includes(visitId) ? prev.filter((id) => id !== visitId) : [...prev, visitId]
    );
  };

  const handleSaveShares = async (e) => {
    e.preventDefault();
    if (!sharingReport || savingShares) return;

    setSavingShares(true);
    setShareError('');
    try {
      const { data } = await api.put(`/patient-portal/reports/${sharingReport.id}/shares`, {
        appointmentIds: selectedVisitIds,
        patientId: sharingReport.patientId,
      });
      if (data.report) {
        setReports((prev) => prev.map((r) => (r.id === sharingReport.id ? data.report : r)));
      } else {
        await loadLibrary();
      }
      setStatusNotice(
        selectedVisitIds.length > 0
          ? `Updated sharing for "${sharingReport.title}" (${selectedVisitIds.length} ${selectedVisitIds.length === 1 ? 'visit' : 'visits'}).`
          : `"${sharingReport.title}" is now private and not shared with any visits.`
      );
      setSharingReport(null);
    } catch (err) {
      setShareError(apiErrorMessage(err, 'Could not update visit sharing.'));
    } finally {
      setSavingShares(false);
    }
  };

  const handleQuickUnshare = async (report, appointmentId) => {
    setPageError('');
    try {
      const { data } = await api.delete(`/patient-portal/reports/${report.id}/shares/${appointmentId}`);
      if (data.report) {
        setReports((prev) => prev.map((r) => (r.id === report.id ? data.report : r)));
      } else {
        await loadLibrary();
      }
      setStatusNotice(`Removed "${report.title}" from that visit. The report remains in ${report.patientName}'s library.`);
    } catch (err) {
      setPageError(apiErrorMessage(err, 'Could not remove report from that visit.'));
    }
  };

  const handleDelete = async (doc) => {
    const shareCount = doc.sharedVisitCount || 0;
    const msg =
      shareCount > 0
        ? `Delete "${doc.title}" permanently from ${doc.patientName}'s library? It will also be removed from ${shareCount} shared ${shareCount === 1 ? 'visit' : 'visits'}.`
        : `Delete "${doc.title}" permanently from ${doc.patientName}'s library?`;
    if (!window.confirm(msg)) return;

    setPageError('');
    try {
      await api.delete(`/patient-portal/reports/${doc.id}`);
      setReports((prev) => prev.filter((r) => r.id !== doc.id));
      setFamilyPatients((prev) =>
        prev.map((p) => (p.id === doc.patientId ? { ...p, reportCount: Math.max(0, (p.reportCount || 1) - 1) } : p))
      );
      setStatusNotice(`Deleted "${doc.title}" from the report library.`);
    } catch (err) {
      setPageError(apiErrorMessage(err));
    }
  };

  const filteredDocs = reports.filter((d) => {
    const matchesPatient = selectedPatientFilter === 'all' || d.patientId === selectedPatientFilter;
    const matchesCat = selectedCategory === 'ALL' || d.category === selectedCategory;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      d.title.toLowerCase().includes(q) ||
      d.category.toLowerCase().includes(q) ||
      (d.patientName && d.patientName.toLowerCase().includes(q)) ||
      (d.notes && d.notes.toLowerCase().includes(q)) ||
      (d.sharedVisits || []).some((v) => v.doctorName?.toLowerCase().includes(q));
    return matchesPatient && matchesCat && matchesSearch;
  });

  const ownerList = familyPatients.length > 0 ? familyPatients : authPatients;
  const uploadOwnerVisits = visitsByPatient[uploadPatientId] || [];
  const shareTargetVisits = sharingReport ? visitsByPatient[sharingReport.patientId] || [] : [];

  return (
    <div className="space-y-5">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Family report library</h1>
          <p className="mt-1 text-sm text-slate-500">
            Store each family member&apos;s medical reports once and share them selectively across their visits.
          </p>
        </div>

        <button
          type="button"
          onClick={openUploadModal}
          disabled={!ownerList.length}
          className="btn-primary self-start sm:self-auto shrink-0"
        >
          <PatientIcon name="upload" className="h-4 w-4" />
          <span>Add report</span>
        </button>
      </header>

      {statusNotice && (
        <div role="status" className="flex items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3 text-xs font-medium text-teal-900">
          <div className="flex items-center gap-2">
            <PatientIcon name="check" className="h-4 w-4 text-teal-700 shrink-0" />
            <span>{statusNotice}</span>
          </div>
          <button type="button" onClick={() => setStatusNotice('')} className="text-teal-700 hover:text-teal-900 cursor-pointer" aria-label="Dismiss">
            <PatientIcon name="close" className="h-4 w-4" />
          </button>
        </div>
      )}

      {pageError && (
        <div role="alert" className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          <span>{pageError}</span>
          <button type="button" onClick={() => setPageError('')} className="text-rose-600 hover:text-rose-800 cursor-pointer" aria-label="Dismiss">
            <PatientIcon name="close" className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Family Member Scope Bar */}
      {ownerList.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedPatientFilter('all')}
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              selectedPatientFilter === 'all'
                ? 'border-teal-700 bg-teal-700 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
            }`}
          >
            <span>All family</span>
            <span className={`tabular-nums ${selectedPatientFilter === 'all' ? 'text-teal-100' : 'text-slate-400'}`}>
              {reports.length}
            </span>
          </button>

          {ownerList.map((member) => {
            const isSelected = selectedPatientFilter === member.id;
            const count =
              member.reportCount !== undefined
                ? member.reportCount
                : reports.filter((r) => r.patientId === member.id).length;
            return (
              <button
                key={member.id}
                type="button"
                onClick={() => setSelectedPatientFilter(member.id)}
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-teal-700 bg-teal-700 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                }`}
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded text-[10px] font-semibold ${
                    isSelected ? 'bg-teal-800 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {getInitials(member.name)}
                </span>
                <span>{member.name}</span>
                <span className={`tabular-nums ${isSelected ? 'text-teal-100' : 'text-slate-400'}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Main Content */}
      {loading ? (
        <div className="card py-14 text-center text-sm text-slate-500">Loading family report library…</div>
      ) : !ownerList.length ? (
        <div className="card py-14 text-center space-y-3">
          <p className="text-base font-semibold text-slate-900">Add a patient profile first</p>
          <p className="text-xs text-slate-500">Each report belongs to a specific family member profile.</p>
          <Link to="/patient/register-patient" className="btn-primary inline-flex text-xs">
            Add family member
          </Link>
        </div>
      ) : reports.length === 0 ? (
        <div className="card py-16 flex flex-col items-center justify-center text-center space-y-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-teal-50 text-teal-700 border border-teal-100">
            <PatientIcon name="records" className="h-6 w-6" />
          </div>
          <div>
            <p className="text-base font-semibold text-slate-900">Your family report library is empty</p>
            <p className="mt-1 text-xs text-slate-500 max-w-md">
              Upload a lab report, scan, or discharge summary once under a family member&apos;s profile, then share it with any of their visits.
            </p>
          </div>
          <button type="button" onClick={openUploadModal} className="btn-primary text-xs mt-1">
            Upload first report
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Category + Search Toolbar */}
          <div className="card !p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setSelectedCategory('ALL')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium shrink-0 cursor-pointer transition-colors ${
                  selectedCategory === 'ALL'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                }`}
              >
                All types
              </button>
              {Array.from(new Set(reports.map((d) => d.category))).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium shrink-0 cursor-pointer transition-colors ${
                    selectedCategory === cat
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64 shrink-0">
              <PatientIcon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                aria-label="Search report library"
                className="input !pl-9 text-xs"
                placeholder="Search title, patient, doctor..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          {filteredDocs.length === 0 ? (
            <div className="card py-12 text-center space-y-2.5">
              <p className="text-sm font-medium text-slate-800">No reports match your current filters.</p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setSelectedCategory('ALL');
                  setSelectedPatientFilter('all');
                }}
                className="btn-secondary text-xs"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredDocs.map((doc) => {
                const sharedVisits = doc.sharedVisits || [];
                const patientEligibleCount = (visitsByPatient[doc.patientId] || []).length;

                return (
                  <article
                    key={`${doc.patientId}:${doc.id}`}
                    className="card !p-5 hover:border-slate-300 transition-colors flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      {/* Top row: Icon + Title + Delete */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-50 border border-teal-100 text-teal-700">
                            <PatientIcon name="records" className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="truncate text-sm font-semibold text-slate-900" title={doc.title}>
                              {doc.title}
                            </h3>
                            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                              {formatFileSize(doc.sizeBytes)} · {formatShortDate(doc.docDate || doc.uploadedAt)}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDelete(doc)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer"
                          title="Delete from library"
                          aria-label={`Delete ${doc.title}`}
                        >
                          <PatientIcon name="close" className="h-4 w-4" />
                        </button>
                      </div>

                      {/* Owner & Category badges */}
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-md border border-teal-200/80 bg-teal-50/70 px-2 py-0.5 text-[11px] font-medium text-teal-900">
                          <span className="flex h-4 w-4 items-center justify-center rounded bg-teal-700 text-[9px] font-semibold text-white">
                            {getInitials(doc.patientName)}
                          </span>
                          <span>{doc.patientName}</span>
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {doc.category}
                        </span>
                      </div>

                      {doc.notes && (
                        <p className="rounded-lg bg-slate-50/80 border border-slate-100 px-3 py-2 text-xs text-slate-600">
                          {doc.notes}
                        </p>
                      )}

                      {/* Visit-Specific Sharing Summary */}
                      <div className="rounded-lg border border-slate-200/75 bg-[#F8FAF9] p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-slate-700">
                            {sharedVisits.length > 0
                              ? `Shared with ${sharedVisits.length} ${sharedVisits.length === 1 ? 'visit' : 'visits'}`
                              : 'Private · Not shared with any visit'}
                          </span>
                          <button
                            type="button"
                            onClick={() => openShareModal(doc)}
                            className="text-xs font-semibold text-teal-700 hover:text-teal-800 hover:underline cursor-pointer"
                          >
                            {sharedVisits.length > 0 ? 'Manage visits' : 'Share to visit'}
                          </button>
                        </div>

                        {sharedVisits.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {sharedVisits.map((visit) => (
                              <span
                                key={visit.appointmentId}
                                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white pl-2.5 pr-1.5 py-1 text-[11px] text-slate-700"
                              >
                                <span className="font-medium text-slate-900">{visit.doctorName}</span>
                                <span className="text-slate-400 tabular-nums">· {formatShortDate(visit.slotStart)}</span>
                                <button
                                  type="button"
                                  onClick={() => handleQuickUnshare(doc, visit.appointmentId)}
                                  title={`Remove from ${visit.doctorName}'s visit`}
                                  aria-label={`Unshare from ${visit.doctorName}`}
                                  className="ml-0.5 rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                                >
                                  <PatientIcon name="close" className="h-3 w-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="text-[11px] text-slate-500">
                            {patientEligibleCount > 0
                              ? `Ready to share with any of ${doc.patientName}'s ${patientEligibleCount} ${patientEligibleCount === 1 ? 'visit' : 'visits'}.`
                              : `Doctors cannot see this file until you share it with one of ${doc.patientName}'s visits.`}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Footer Actions */}
                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        onClick={() => openShareModal(doc)}
                        className="btn-secondary !py-1.5 !px-3 text-xs"
                      >
                        <PatientIcon name="calendar" className="h-3.5 w-3.5 text-teal-700" />
                        <span>Share to visits</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewDoc(doc)}
                        className="btn-secondary !py-1.5 !px-3 text-xs"
                      >
                        Preview
                      </button>
                      <a
                        href={doc.fileUrl}
                        download={doc.title}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-primary !py-1.5 !px-3.5 text-xs ml-auto"
                      >
                        Download
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Upload Report Modal */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl shadow-elevated max-w-lg w-full max-h-[90dvh] overflow-y-auto p-4 sm:p-6 space-y-5 border border-slate-200">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-slate-900">Add report to family library</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Each report belongs to one family member and can be reused across their visits.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer shrink-0"
              >
                <PatientIcon name="close" className="h-4 w-4" />
              </button>
            </div>

            {uploadError && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                {uploadError}
              </div>
            )}

            <form onSubmit={handleUpload} className="space-y-4">
              <div>
                <label className="label" htmlFor="upload-owner">Report owner (family member) *</label>
                <select
                  id="upload-owner"
                  required
                  value={uploadPatientId}
                  onChange={(e) => {
                    setUploadPatientId(e.target.value);
                    setUploadShareIds([]);
                  }}
                  className="input"
                >
                  {ownerList.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="label">File (max 4 MB) *</label>
                <input
                  ref={fileInputRef}
                  type="file"
                  required
                  accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                  onChange={handleFileChange}
                  className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-medium file:bg-teal-50 file:text-teal-800 hover:file:bg-teal-100 cursor-pointer border border-slate-200 rounded-lg p-2 bg-slate-50/70"
                />
              </div>

              <div>
                <label className="label">Report title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Complete Blood Count (CBC)"
                  className="input"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="label">Category *</label>
                  <select value={category} onChange={(e) => setCategory(e.target.value)} className="input text-xs">
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="label">Report date</label>
                  <input
                    type="date"
                    value={docDate}
                    onChange={(e) => setDocDate(e.target.value)}
                    className="input text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="label">Notes (optional)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Fasting glucose 104 mg/dL"
                  className="input text-xs"
                />
              </div>

              {/* Optional multi-visit share right on upload */}
              <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800">Share with visits now (optional)</span>
                  {uploadShareIds.length > 0 && (
                    <span className="text-[11px] font-medium text-teal-700">{uploadShareIds.length} selected</span>
                  )}
                </div>

                {uploadOwnerVisits.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No confirmed or completed visits yet for this family member. You can keep it in the library and share it when booking.
                  </p>
                ) : (
                  <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                    {uploadOwnerVisits.map((visit) => {
                      const checked = uploadShareIds.includes(visit.id);
                      return (
                        <label
                          key={visit.id}
                          className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs cursor-pointer transition-colors ${
                            checked ? 'border-teal-500 bg-teal-50/50' : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleUploadShareVisit(visit.id)}
                              className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                            />
                            <div className="min-w-0">
                              <span className="block truncate font-medium text-slate-900">{visit.doctorName}</span>
                              <span className="block text-[11px] text-slate-500 tabular-nums">
                                {formatShortDate(visit.slotStart)} · {visit.mode === 'VIDEO' ? 'Video' : 'In-clinic'}
                              </span>
                            </div>
                          </div>
                          <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                            {visit.status}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setShowUploadModal(false)} className="btn-secondary text-xs">
                  Cancel
                </button>
                <button type="submit" disabled={uploading || !file || !uploadPatientId} className="btn-primary text-xs">
                  {uploading ? 'Uploading…' : 'Save report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage Visit Sharing Modal */}
      {sharingReport && (
        <div className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
          <form
            onSubmit={handleSaveShares}
            className="bg-white rounded-2xl shadow-elevated max-w-lg w-full max-h-[90dvh] flex flex-col p-4 sm:p-6 space-y-4 border border-slate-200"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-slate-900">Share report to visits</h2>
                <p className="mt-0.5 truncate text-xs text-slate-600">
                  <strong className="font-semibold text-slate-900">{sharingReport.title}</strong> · Owner: {sharingReport.patientName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSharingReport(null)}
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer shrink-0"
              >
                <PatientIcon name="close" className="h-4 w-4" />
              </button>
            </div>

            <p className="rounded-lg border border-slate-200/70 bg-slate-50/70 px-3 py-2 text-xs text-slate-600">
              This report belongs to <strong className="font-medium text-slate-800">{sharingReport.patientName}</strong> and can only be shared with their visits. Unchecking a visit revokes that doctor&apos;s access without deleting the report.
            </p>

            {shareError && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                {shareError}
              </div>
            )}

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {shareTargetVisits.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-6 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-700">
                    No eligible visits for {sharingReport.patientName} yet.
                  </p>
                  <p className="text-xs text-slate-500">
                    Once {sharingReport.patientName} has a confirmed or completed appointment, you can share this report with it here or during booking.
                  </p>
                </div>
              ) : (
                shareTargetVisits.map((visit) => {
                  const checked = selectedVisitIds.includes(visit.id);
                  return (
                    <label
                      key={visit.id}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-sm cursor-pointer transition-colors ${
                        checked
                          ? 'border-teal-600 bg-teal-50/45'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleShareVisit(visit.id)}
                          className="h-4 w-4 shrink-0 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                        />
                        <div className="min-w-0">
                          <span className="block truncate font-semibold text-slate-900">{visit.doctorName}</span>
                          <span className="block text-xs text-slate-500 tabular-nums">
                            {visit.speciality ? `${visit.speciality} · ` : ''}
                            {formatShortDate(visit.slotStart)} · {visit.mode === 'VIDEO' ? 'Video' : 'In-clinic'}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-medium ${
                          visit.status === 'CONFIRMED'
                            ? 'bg-teal-50 text-teal-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {visit.status}
                      </span>
                    </label>
                  );
                })
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-3.5">
              <span className="text-xs text-slate-500 tabular-nums">
                {selectedVisitIds.length} {selectedVisitIds.length === 1 ? 'visit' : 'visits'} selected
              </span>
              <div className="flex items-center gap-2 ml-auto">
                <button type="button" onClick={() => setSharingReport(null)} className="btn-secondary text-xs">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingShares || shareTargetVisits.length === 0}
                  className="btn-primary text-xs"
                >
                  {savingShares ? 'Saving…' : 'Save sharing'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl shadow-elevated max-w-2xl w-full p-4 sm:p-6 space-y-4 max-h-[90dvh] flex flex-col border border-slate-200">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="min-w-0">
                <h3 className="truncate text-base font-semibold text-slate-900">{previewDoc.title}</h3>
                <p className="text-xs text-slate-500 truncate">
                  {previewDoc.patientName} · {previewDoc.category} · {formatShortDate(previewDoc.docDate || previewDoc.uploadedAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                aria-label="Close"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <PatientIcon name="close" className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-auto p-3 sm:p-4 bg-slate-50 rounded-xl flex items-center justify-center min-h-[160px] sm:min-h-[280px]">
              {previewDoc.fileUrl?.startsWith('data:image') || previewDoc.fileUrl?.match(/\.(jpeg|jpg|gif|png)$/i) ? (
                <img src={previewDoc.fileUrl} alt={previewDoc.title} className="max-h-[55dvh] object-contain rounded-lg" />
              ) : (
                <div className="text-center space-y-3">
                  <div className="w-12 h-12 mx-auto rounded-xl bg-teal-50 text-teal-700 border border-teal-100 flex items-center justify-center">
                    <PatientIcon name="records" className="h-6 w-6" />
                  </div>
                  <div>
                    <h4 className="font-semibold text-slate-900 text-sm">{previewDoc.title}</h4>
                    <p className="text-xs text-slate-500">{formatFileSize(previewDoc.sizeBytes)}</p>
                  </div>
                  <a href={previewDoc.fileUrl} target="_blank" rel="noreferrer" className="btn-primary text-xs inline-flex">
                    Open in new tab
                  </a>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setPreviewDoc(null)} className="btn-secondary text-xs">
                Close
              </button>
              <a
                href={previewDoc.fileUrl}
                download={previewDoc.title}
                target="_blank"
                rel="noreferrer"
                className="btn-primary text-xs"
              >
                Download
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
