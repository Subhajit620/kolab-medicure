import { useEffect, useState } from 'react';
import api, { apiErrorMessage } from '../../../api/client';
import { useToast } from '../../../components/Toast';
import { useConfirm } from '../../../components/ConfirmDialog';
import PrescriptionModal from '../../../components/PrescriptionModal';

const DELETABLE = ['COMPLETED', 'CANCELLED', 'NO_SHOW'];

export default function AppointmentsPanel() {
  const [appointments, setAppointments] = useState([]);
  const [status, setStatus] = useState('');
  const [selectedPrescription, setSelectedPrescription] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [clearing, setClearing] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();

  const load = () =>
    api
      .get('/admin/appointments', { params: { status: status || undefined } })
      .then((res) => setAppointments(res.data.appointments || []))
      .catch(() => setAppointments([]));

  useEffect(() => {
    load();
  }, [status]);

  const cancel = async (appointment) => {
    const retry = appointment.status === 'CANCELLED';
    const ok = await confirm({
      title: retry ? 'Check or retry this refund?' : 'Cancel this appointment?',
      message: retry ? 'The payment provider will be checked before any new refund is submitted.'
        : 'This closes the consultation, releases the slot, and checks whether a refund is due.',
      confirmLabel: retry ? 'Check refund' : 'Cancel appointment',
      danger: true,
    });
    if (!ok) return;
    setBusyId(appointment.id);
    try {
      const { data } = await api.post(`/admin/appointments/${appointment.id}/cancel`);
      const show = ['pending', 'manual', 'failed'].includes(data.refundStatus) ? toast.info : toast.success;
      show(data.message);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      await load();
      setBusyId(null);
    }
  };

  const removeOne = async (a) => {
    const when = new Date(a.slot?.start || a.createdAt).toLocaleString();
    const ok = await confirm({
      title: 'Permanently delete this appointment?',
      message: `${a.patient?.name || 'Patient'} with ${a.doctor?.name || 'Doctor'} — ${when}\n\nThis also removes its report, prescription, documents and chat history. This cannot be undone.`,
      confirmLabel: 'Delete permanently',
      danger: true,
    });
    if (!ok) return;
    setBusyId(a.id);
    try {
      await api.delete(`/admin/appointments/${a.id}`);
      toast.success('Appointment history deleted.');
      await load();
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const clearHistory = async () => {
    const deletableStatus = ['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(status) ? status : null;
    if (status && !deletableStatus) {
      toast.error('Switch filter to All, Completed, Cancelled, or No-Show to clear past history.');
      return;
    }
    const scopeLabel = deletableStatus ? `past ${deletableStatus.toLowerCase()}` : 'all past completed/cancelled/no-show';
    const ok = await confirm({
      title: 'Clear past appointment history?',
      message: `This permanently deletes every ${scopeLabel} appointment, along with its reports, prescriptions, documents and chats.\n\nThis cannot be undone.`,
      confirmLabel: 'Clear history',
      danger: true,
    });
    if (!ok) return;
    setClearing(true);
    try {
      const res = await api.post('/admin/appointments/clear-history', deletableStatus ? { status: deletableStatus } : {});
      await load();
      toast.success(`Removed ${res.data.deletedCount} past appointment${res.data.deletedCount === 1 ? '' : 's'}.`);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setClearing(false);
    }
  };

  const copyRoleLink = (a, targetRole = 'PATIENT') => {
    const suffix = targetRole === 'DOCTOR' ? '?role=DOCTOR' : '';
    const url = `${window.location.origin}/consultation/${a.id}${suffix}`;
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(url);
    } else {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    const label = targetRole === 'DOCTOR' ? a.doctor?.name || 'Doctor' : a.patient?.name || 'Patient';
    toast.success(`${targetRole === 'DOCTOR' ? 'Doctor' : 'Patient'} joining link copied for ${label}!`);
  };

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <h2 className="font-semibold text-slate-800">
          Appointments ({appointments.length})
        </h2>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <select className="input flex-1 min-w-[140px] sm:w-48 sm:flex-none" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {['PENDING_PAYMENT', 'CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW'].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <button
            className="text-xs font-semibold text-red-600 hover:text-red-700 border border-red-200 rounded-lg px-3 py-2 disabled:opacity-40 transition-colors shrink-0 whitespace-nowrap"
            disabled={clearing}
            onClick={clearHistory}
            title="Permanently delete past completed/cancelled/no-show appointments"
          >
            {clearing ? 'Clearing…' : 'Clear past history'}
          </button>
        </div>
      </div>

      <div className="space-y-2 max-h-[36rem] overflow-y-auto">
        {appointments.length === 0 && <p className="text-sm text-slate-400 p-4 text-center">No appointments match this filter.</p>}
        {appointments.map((a) => (
          <div key={a.id} className="flex flex-col sm:flex-row sm:items-center justify-between text-sm border-b border-slate-100 pb-2.5 pt-1 gap-2">
            <div className="min-w-0 flex-1">
              <div className="font-medium text-slate-800 truncate">
                {a.patient?.name || 'Patient'} <span className="text-slate-400 font-normal">with</span> {a.doctor?.name || 'Doctor'}
              </div>
              <div className="text-xs text-slate-400 break-words">
                {new Date(a.slot?.start || a.createdAt).toLocaleString()} &middot; {a.mode || 'VIDEO'} &middot; Ref: #{a.id?.slice(0, 8)}
              </div>
            </div>

            <div className="flex items-center gap-2 sm:shrink-0 flex-wrap sm:justify-end">
              {a.mode === 'VIDEO' && a.status === 'CONFIRMED' && Date.now() <= new Date(a.slot?.start || a.createdAt).getTime() + 120 * 60 * 1000 && (
                <>
                  <button
                    type="button"
                    onClick={() => copyRoleLink(a, 'PATIENT')}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1"
                    title="Copy Patient Video Joining Link"
                  >
                    <span>📋</span>
                    <span>Patient Link</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => copyRoleLink(a, 'DOCTOR')}
                    className="px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1"
                    title="Copy Doctor Video Joining Link"
                  >
                    <span>🩺</span>
                    <span>Doctor Link</span>
                  </button>
                </>
              )}

              {a.prescription && (
                <button
                  type="button"
                  onClick={() => setSelectedPrescription(a)}
                  className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-300 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 shadow-sm"
                  title="View / Print Digital Prescription Slip"
                >
                  <span>℞</span>
                  <span>View Rx</span>
                </button>
              )}

              <span
                className={`badge text-xs font-semibold ${
                  a.status === 'CONFIRMED'
                    ? 'bg-emerald-50 text-emerald-700'
                    : a.status === 'COMPLETED'
                    ? 'bg-slate-100 text-slate-700'
                    : a.status === 'PENDING_PAYMENT'
                    ? 'bg-amber-50 text-amber-700'
                    : 'bg-red-50 text-red-600'
                }`}
              >
                {a.status}
              </span>

              {(a.status === 'CONFIRMED' || a.payment?.refundRetryable) && (
                <button
                  className="text-red-600 text-xs font-medium hover:text-red-700 transition-colors disabled:opacity-40"
                  disabled={busyId === a.id}
                  onClick={() => cancel(a)}
                >
                  {a.payment?.refundRetryable ? 'Check or retry refund' : 'Cancel'}
                </button>
              )}

              {DELETABLE.includes(a.status) && !a.payment?.refundRetryable && (
                <button
                  className="text-slate-400 hover:text-red-600 text-xs font-medium disabled:opacity-40 transition-colors"
                  disabled={busyId === a.id}
                  onClick={() => removeOne(a)}
                  title="Permanently delete this appointment's history"
                >
                  {busyId === a.id ? 'Deleting…' : 'Delete'}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Official Medical Prescription Modal */}
      <PrescriptionModal
        isOpen={!!selectedPrescription}
        onClose={() => setSelectedPrescription(null)}
        appointment={selectedPrescription}
        doctor={selectedPrescription?.doctor}
        patient={selectedPrescription?.patient}
      />
    </div>
  );
}
