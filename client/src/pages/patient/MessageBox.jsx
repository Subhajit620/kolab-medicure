import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { apiErrorMessage } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { PatientIcon, getInitials } from './PatientIcons';

function dateLabel(appointment) {
  return new Date(appointment.slot?.start || appointment.createdAt).toLocaleDateString(undefined, { dateStyle: 'medium' });
}

function MessageBody({ body, appointmentId }) {
  return String(body || '').split(/(https?:\/\/[^\s]+|\/consultation\/[a-zA-Z0-9-]+)/g).map((part, index) => {
    const callPath = part.match(/^(?:https?:\/\/[^/\s]+)?\/consultation\/([a-zA-Z0-9-]+)(?:\?[^\s]*)?$/);
    if (callPath?.[1] === appointmentId) {
      return (
        <Link key={index} className="font-semibold text-teal-800 underline" to={'/consultation/' + appointmentId}>
          Open video consultation
        </Link>
      );
    }
    if (/^https?:\/\/[^\s]+$/.test(part)) {
      return (
        <a key={index} className="break-all font-medium text-teal-800 underline" href={part} target="_blank" rel="noreferrer">
          {part}
        </a>
      );
    }
    return part;
  });
}

function Conversation({ appointment }) {
  const [messages, setMessages] = useState([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const feed = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function load() {
      try {
        const { data } = await api.get('/appointments/' + appointment.id + '/messages', { signal: controller.signal });
        if (controller.signal.aborted) return;
        setLoadError('');
        setMessages((previous) => {
          const known = new Set(previous.map(({ id }) => id));
          const incoming = (data.messages || []).filter(({ id }) => !known.has(id));
          return incoming.length
            ? [...previous, ...incoming].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
            : previous;
        });
      } catch (failure) {
        if (!controller.signal.aborted) setLoadError(apiErrorMessage(failure, 'Could not load messages.'));
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          timer = setTimeout(load, 4000);
        }
      }
    }
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [appointment.id]);

  useEffect(() => {
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [messages]);

  async function send(event) {
    event.preventDefault();
    if (!message.trim() || sending) return;
    setError('');
    setSending(true);
    try {
      const { data } = await api.post('/appointments/' + appointment.id + '/messages', { body: message.trim() });
      setMessages((previous) => (previous.some(({ id }) => id === data.message.id) ? previous : [...previous, data.message]));
      setMessage('');
    } catch (failure) {
      setError(apiErrorMessage(failure, 'Could not send the message.'));
    } finally {
      setSending(false);
    }
  }

  return (
    <section
      className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200/85 bg-white shadow-card"
      aria-label="Conversation"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-50 border border-teal-100 text-xs font-semibold text-teal-800">
            {getInitials(appointment.doctor?.name, 'DR')}
          </div>
          <div className="min-w-0">
            <Link to="/patient/messages" className="mb-0.5 inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline lg:hidden">
              <PatientIcon name="arrowLeft" className="h-3.5 w-3.5" />
              <span>All conversations</span>
            </Link>
            <h2 className="truncate text-sm font-semibold text-slate-900">
              {appointment.doctor?.name || 'Conversation'}
            </h2>
            <p className="text-xs text-slate-500 tabular-nums">{dateLabel(appointment)}</p>
          </div>
        </div>
        <Link
          to={'/patient/appointments/' + appointment.id}
          className="text-xs font-semibold text-teal-700 hover:text-teal-800 hover:underline"
        >
          Open visit record
        </Link>
      </div>

      <div
        ref={feed}
        aria-live="polite"
        role="log"
        className="h-[min(50dvh,460px)] min-h-[180px] sm:min-h-60 overflow-y-auto overscroll-contain bg-[#F8FAF9] p-4 sm:p-5 space-y-3"
      >
        {loadError && <p role="alert" className="text-xs text-rose-700">{loadError}</p>}
        {loading ? (
          <p className="text-sm text-slate-500">Loading messages…</p>
        ) : !messages.length ? (
          !loadError && <p className="text-sm text-slate-500">No messages in this thread yet.</p>
        ) : (
          messages.map((item) => {
            const system = /^SYSTEM_/.test(item.senderId || '');
            const outgoing = item.senderRole === 'PATIENT' && !system;
            return (
              <div key={item.id} className={`flex ${outgoing ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                    outgoing
                      ? 'bg-teal-50 border border-teal-200/80 text-slate-900'
                      : system
                      ? 'bg-white border border-slate-200/90 text-slate-800'
                      : 'bg-white border border-slate-200/85 text-slate-900'
                  }`}
                >
                  {system && (
                    <p className="mb-1 text-[11px] font-semibold text-teal-700">Appointment update</p>
                  )}
                  <p className="whitespace-pre-wrap break-words">
                    <MessageBody body={item.body} appointmentId={appointment.id} />
                  </p>
                  <p className="mt-1 text-right text-[11px] text-slate-400 tabular-nums">
                    {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>

      <form onSubmit={send} className="border-t border-slate-100 bg-white p-3.5">
        {error && <p role="alert" className="mb-2 text-xs text-rose-700">{error}</p>}
        <div className="flex gap-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">Message</span>
            <input
              className="input"
              placeholder="Write a message to your doctor..."
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
          </label>
          <button className="btn-primary shrink-0" type="submit" disabled={sending || !message.trim()}>
            <PatientIcon name="send" className="h-4 w-4" />
            <span>{sending ? 'Sending…' : 'Send'}</span>
          </button>
        </div>
      </form>
    </section>
  );
}

export default function MessageBox() {
  const { id } = useParams();
  const { activePatient } = useAuth();
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const patientId = activePatient?.id;

  useEffect(() => {
    if (!patientId) return undefined;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api
      .get('/appointments/mine', { params: { patientId }, signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) {
          setAppointments(
            (data.appointments || []).sort(
              (a, b) => Date.parse(b.slot?.start || b.createdAt) - Date.parse(a.slot?.start || a.createdAt)
            )
          );
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(apiErrorMessage(failure, 'Could not load conversations.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [patientId, retry]);

  const selected = id ? appointments.find((item) => item.id === id) : appointments[0];

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Messages</h1>
        <p className="mt-1 text-sm text-slate-500">
          Direct messages with your doctors and video consultation links.
        </p>
      </header>

      {!patientId ? (
        <div className="card text-sm text-slate-600">Select a patient to view messages.</div>
      ) : loading ? (
        <p role="status" className="card text-sm text-slate-500">Loading conversations…</p>
      ) : error ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <p>{error}</p>
          <button type="button" className="mt-2 font-semibold underline cursor-pointer" onClick={() => setRetry((n) => n + 1)}>
            Try again
          </button>
        </div>
      ) : !appointments.length ? (
        <div className="card p-8 text-center">
          <p className="text-sm font-medium text-slate-700">No conversations yet.</p>
          <p className="mt-1 text-xs text-slate-500">Message threads appear here once you book a consultation.</p>
          <Link className="btn-primary mt-4 inline-flex text-xs" to="/patient/book">
            Book an appointment
          </Link>
        </div>
      ) : (
        <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(220px,1fr)_minmax(0,2.3fr)]">
          <section
            className={`min-w-0 overflow-hidden rounded-xl border border-slate-200/85 bg-white shadow-card ${
              id && selected ? 'hidden lg:block' : ''
            }`}
            aria-label="Conversations"
          >
            <div className="border-b border-slate-100 px-4 py-3 text-xs font-medium text-slate-500">
              Visit threads ({appointments.length})
            </div>
            <ul className="divide-y divide-slate-100 max-h-[58vh] overflow-y-auto">
              {appointments.map((appointment) => {
                const isSelected = selected?.id === appointment.id;
                return (
                  <li key={appointment.id}>
                    <Link
                      to={'/patient/messages/' + appointment.id}
                      aria-current={id === appointment.id ? 'page' : undefined}
                      className={`flex items-center gap-3 px-4 py-3 transition-colors ${
                        isSelected ? 'lg:bg-teal-50/70' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[11px] font-semibold text-slate-700">
                        {getInitials(appointment.doctor?.name, 'DR')}
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-slate-900">
                          {appointment.doctor?.name || 'Visit conversation'}
                        </span>
                        <span className="mt-0.5 block text-xs text-slate-500 tabular-nums">
                          {dateLabel(appointment)}
                        </span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>

          {selected ? (
            <div className={!id ? 'hidden lg:block' : 'min-w-0'}>
              <Conversation key={selected.id} appointment={selected} />
            </div>
          ) : (
            <p role="alert" className="card text-sm text-slate-600">
              This conversation is not available for the selected patient.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
