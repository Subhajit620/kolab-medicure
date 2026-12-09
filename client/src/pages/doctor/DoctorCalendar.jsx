import { useCallback, useEffect, useMemo, useState } from 'react';
import api, { apiErrorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { useConfirm } from '../../components/ConfirmDialog';
import { motion } from '../../components/motion';

const MODE_LABELS = { VIDEO: 'Video', IN_CLINIC: 'Clinic', BOTH: 'Both' };

function toDateInput(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getNextDays(count = 10) {
  const list = [];
  const base = new Date();
  for (let i = 0; i < count; i++) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
    list.push({
      dateStr: toDateInput(d),
      shortDay: i === 0 ? 'Today' : i === 1 ? 'Tmrw' : d.toLocaleDateString('en-IN', { weekday: 'short' }),
      dayNum: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
    });
  }
  return list;
}

export default function DoctorCalendar() {
  const nextDays = useMemo(() => getNextDays(10), []);
  const [date, setDate] = useState(nextDays[0].dateStr);
  const [slots, setSlots] = useState([]);
  const [loadingSlots, setLoadingSlots] = useState(true);
  const [togglingId, setTogglingId] = useState(null);

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [blockMode, setBlockMode] = useState('BOTH');
  const [blocking, setBlocking] = useState(false);
  const [blockedPeriods, setBlockedPeriods] = useState([]);

  const toast = useToast();
  const confirm = useConfirm();

  const loadSlots = useCallback(async (targetDate) => {
    if (!targetDate) return;
    setLoadingSlots(true);
    try {
      const res = await api.get('/doctor/slots', { params: { date: targetDate } });
      setSlots(res.data.slots || []);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setLoadingSlots(false);
    }
  }, [toast]);

  const loadBlocked = useCallback(async () => {
    try {
      const res = await api.get('/doctor/blocked-periods');
      setBlockedPeriods(res.data.blockedPeriods || []);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  }, [toast]);

  useEffect(() => {
    loadSlots(date);
  }, [date, loadSlots]);

  useEffect(() => {
    loadBlocked();
  }, [loadBlocked]);

  const toggleSlot = async (slot) => {
    if (!['AVAILABLE', 'CANCELLED'].includes(slot.status)) return;
    setTogglingId(slot.id);
    try {
      await api.patch(`/doctor/slots/${slot.id}/toggle`);
      toast.success(slot.status === 'AVAILABLE' ? 'Slot disabled.' : 'Slot enabled.');
      loadSlots(date);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setTogglingId(null);
    }
  };

  const applyQuickBlock = (offsetDays) => {
    const today = new Date();
    const end = new Date(today);
    end.setDate(today.getDate() + offsetDays);
    if (offsetDays === 1) {
      const tmrw = new Date(today);
      tmrw.setDate(today.getDate() + 1);
      setStartDate(toDateInput(tmrw));
      setEndDate(toDateInput(tmrw));
    } else {
      setStartDate(toDateInput(today));
      setEndDate(toDateInput(end));
    }
  };

  const submitBlock = async (e) => {
    e.preventDefault();
    if (!startDate || !endDate) return;
    setBlocking(true);
    try {
      await api.post('/doctor/blocked-periods', { startDate, endDate, mode: blockMode });
      toast.success(startDate === endDate ? `${startDate} blocked.` : `${startDate} to ${endDate} blocked.`);
      setStartDate('');
      setEndDate('');
      loadBlocked();
      loadSlots(date);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setBlocking(false);
    }
  };

  const removeBlocked = async (bp) => {
    const ok = await confirm({
      title: 'Unblock these days?',
      message: `${new Date(bp.startDate).toLocaleDateString()} – ${new Date(bp.endDate).toLocaleDateString()} will become bookable again.`,
      confirmLabel: 'Unblock',
    });
    if (!ok) return;
    try {
      await api.delete(`/doctor/blocked-periods/${bp.id}`);
      toast.success('Blocked period removed.');
      loadBlocked();
      loadSlots(date);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  };

  const availableCount = slots.filter((s) => s.status === 'AVAILABLE').length;
  const bookedCount = slots.filter((s) => !['AVAILABLE', 'CANCELLED'].includes(s.status)).length;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* LEFT 7 COLS: INTERACTIVE DAILY SLOT MANAGER */}
      <section className="min-w-0 xl:col-span-7 card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900">Daily Slot Availability</h3>
            <p className="text-xs text-slate-500">Click any open or disabled slot to toggle booking availability instantly.</p>
          </div>
          <input
            type="date"
            className="input !py-1.5 text-xs w-full sm:w-40 shrink-0"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-label="Pick custom date"
          />
        </div>

        {/* Clickable Date Ribbon */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          {nextDays.map((d) => {
            const active = date === d.dateStr;
            return (
              <button
                key={d.dateStr}
                type="button"
                onClick={() => setDate(d.dateStr)}
                className={`rounded-xl border px-3 py-2 text-center shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'border-teal-700 bg-teal-700 text-white shadow-sm'
                    : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-teal-300 hover:bg-white'
                }`}
              >
                <div className={`text-[10px] font-semibold uppercase ${active ? 'text-teal-100' : 'text-slate-400'}`}>
                  {d.shortDay}
                </div>
                <div className="text-xs font-bold whitespace-nowrap">{d.dayNum}</div>
              </button>
            );
          })}
        </div>

        {/* Slot Stats Bar */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 font-semibold text-emerald-700 tabular-nums">
            {availableCount} Open
          </span>
          <span className="rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 font-semibold text-slate-600 tabular-nums">
            {bookedCount} Booked / Locked
          </span>
          <span className="rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 font-semibold text-rose-600 tabular-nums">
            {Math.max(0, slots.length - availableCount - bookedCount)} Disabled
          </span>
        </div>

        {loadingSlots ? (
          <p className="py-10 text-center text-sm text-slate-400">Loading slots…</p>
        ) : slots.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-10 text-center space-y-1">
            <p className="text-sm font-semibold text-slate-700">No slots published for this date.</p>
            <p className="text-xs text-slate-500">Pick another day above or ask Admin to generate schedule slots.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
            {slots.map((s) => {
              const enabled = s.status === 'AVAILABLE';
              const locked = !['AVAILABLE', 'CANCELLED'].includes(s.status);
              return (
                <motion.button
                  key={s.id}
                  type="button"
                  whileHover={locked ? undefined : { scale: 1.02 }}
                  whileTap={locked ? undefined : { scale: 0.98 }}
                  disabled={locked || togglingId === s.id}
                  onClick={() => toggleSlot(s)}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-colors disabled:opacity-60 ${
                    locked
                      ? 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed'
                      : enabled
                      ? 'bg-emerald-50/80 text-emerald-800 border-emerald-200 hover:bg-emerald-100/80 cursor-pointer'
                      : 'bg-rose-50/80 text-rose-700 border-rose-200 hover:bg-rose-100/80 cursor-pointer'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="tabular-nums font-bold">
                      {new Date(s.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                    <div className="text-[10px] opacity-80">{MODE_LABELS[s.mode] || s.mode}</div>
                  </div>
                  <span className="rounded-md bg-white/80 px-2 py-0.5 text-[10px] font-bold shrink-0">
                    {togglingId === s.id ? '…' : locked ? s.status : enabled ? 'Open' : 'Off'}
                  </span>
                </motion.button>
              );
            })}
          </div>
        )}
      </section>

      {/* RIGHT 5 COLS: BLOCK FULL DAYS + BLOCKED HISTORY */}
      <div className="min-w-0 xl:col-span-5 space-y-5">
        <section className="card space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-base font-bold text-slate-900">Block Time Off</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Prevent new bookings on leave days without cancelling already confirmed visits.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { label: 'Block Today', offset: 0 },
              { label: 'Block Tomorrow', offset: 1 },
              { label: 'Block Next 7 Days', offset: 6 },
            ].map((sc) => (
              <button
                key={sc.label}
                type="button"
                onClick={() => applyQuickBlock(sc.offset)}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800 transition-colors cursor-pointer"
              >
                {sc.label}
              </button>
            ))}
          </div>

          <form onSubmit={submitBlock} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="label">From Date</label>
                <input type="date" className="input" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
              </div>
              <div>
                <label className="label">To Date</label>
                <input type="date" className="input" value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
              </div>
            </div>

            <div>
              <label className="label">Consultation Type to Block</label>
              <div className="grid grid-cols-3 gap-2">
                {['BOTH', 'VIDEO', 'IN_CLINIC'].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setBlockMode(m)}
                    className={`rounded-lg border py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      blockMode === m
                        ? 'border-teal-700 bg-teal-700 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {MODE_LABELS[m]}
                  </button>
                ))}
              </div>
            </div>

            <button type="submit" className="btn-primary w-full py-2.5 text-xs sm:text-sm" disabled={blocking || !startDate || !endDate}>
              {blocking ? 'Blocking dates…' : 'Block Selected Dates'}
            </button>
          </form>
        </section>

        <section className="card space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h3 className="text-sm font-bold text-slate-900">Active Blocked Periods ({blockedPeriods.length})</h3>
          </div>
          {blockedPeriods.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No blocked dates scheduled.</p>
          ) : (
            <div className="space-y-2">
              {blockedPeriods.map((bp) => (
                <div
                  key={bp.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 tabular-nums">
                      {new Date(bp.startDate).toLocaleDateString()} &ndash; {new Date(bp.endDate).toLocaleDateString()}
                    </div>
                    <div className="text-[11px] text-slate-500">{MODE_LABELS[bp.mode] || bp.mode} visits blocked</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeBlocked(bp)}
                    className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                  >
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
