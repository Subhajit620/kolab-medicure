import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { apiErrorMessage } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { PatientIcon } from './PatientIcons';

export default function Messages() {
  const { id } = useParams();
  const { account } = useAuth();
  const [messages, setMessages] = useState([]);
  const [appointment, setAppointment] = useState(null);
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);

  const load = async () => {
    try {
      const res = await api.get(`/appointments/${id}/messages`);
      setMessages(res.data.messages || []);
      setError('');
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api
      .get(`/appointments/${id}`)
      .then((res) => {
        if (active) setAppointment(res.data.appointment || null);
      })
      .catch(() => {});
    load().finally(() => {
      if (active) setLoading(false);
    });
    const interval = setInterval(() => {
      if (active) load();
    }, 5000);
    return () => {
      active = false;
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const send = async (e) => {
    e.preventDefault();
    if (!body.trim() || sending) return;
    setSending(true);
    setError('');
    try {
      await api.post(`/appointments/${id}/messages`, { body: body.trim() });
      setBody('');
      await load();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  if (loading) return <div className="card text-sm text-slate-500">Loading messages…</div>;

  return (
    <div className="max-w-2xl mx-auto card !p-0 overflow-hidden flex flex-col h-[70dvh] min-h-[340px] max-h-[760px]">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-slate-100">
        <div className="min-w-0 flex-1">
          <h1 className="text-base font-semibold text-slate-900 truncate">
            {appointment?.doctor?.name || 'Visit messages'}
          </h1>
          <Link to={`/patient/appointments/${id}`} className="text-xs text-teal-700 hover:underline">
            View appointment details
          </Link>
        </div>
        {appointment?.mode === 'VIDEO' && appointment?.status === 'CONFIRMED' && (
          <Link to={`/consultation/${id}`} className="btn-primary !px-3.5 !py-1.5 text-xs shrink-0">
            <PatientIcon name="video" className="h-3.5 w-3.5" />
            <span>Join video call</span>
          </Link>
        )}
      </div>

      {error && (
        <div className="mx-4 sm:mx-5 mt-3 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
          {error}
        </div>
      )}

      <div className="flex-1 overflow-y-auto space-y-2.5 p-4 sm:p-5 bg-[#F8FAF9]">
        {messages.length === 0 && <p className="text-sm text-slate-500">No messages yet.</p>}
        {messages.map((m) => {
          const isSystem = m.senderId === 'SYSTEM_PATIENT' || m.senderId === 'SYSTEM_DOCTOR';
          const isMe = !isSystem && m.senderId === account?.id;
          const hasVideoLink = /\/consultation\/[a-zA-Z0-9-]+/.test(m.body || '');
          const urlRegex = /(https?:\/\/[^\s]+|\/consultation\/[a-zA-Z0-9-]+)/g;
          const parts = String(m.body || '').split(urlRegex);

          return (
            <div
              key={m.id}
              className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm whitespace-pre-wrap break-words ${
                isMe
                  ? 'bg-teal-50 border border-teal-200/80 text-slate-900 ml-auto'
                  : 'bg-white border border-slate-200/85 text-slate-800'
              }`}
            >
              {isSystem && <p className="mb-1 text-[11px] font-semibold text-teal-700">Appointment update</p>}
              <div>
                {parts.map((part, idx) => {
                  if (/^(https?:\/\/[^\s]+|\/consultation\/[a-zA-Z0-9-]+)$/.test(part)) {
                    const match = part.match(/\/consultation\/([a-zA-Z0-9-]+)/);
                    if (match) {
                      return (
                        <Link key={idx} to={`/consultation/${match[1]}`} className="underline font-semibold text-teal-800 break-all">
                          {part}
                        </Link>
                      );
                    }
                    return (
                      <a key={idx} href={part} target="_blank" rel="noreferrer" className="underline font-medium text-teal-800 break-all">
                        {part}
                      </a>
                    );
                  }
                  return <span key={idx}>{part}</span>;
                })}
              </div>
              {hasVideoLink && appointment?.status === 'CONFIRMED' && (
                <div className="mt-2 pt-2 border-t border-slate-100">
                  <Link to={`/consultation/${id}`} className="btn-primary !py-1.5 !px-3 text-xs">
                    <PatientIcon name="video" className="h-3.5 w-3.5" />
                    <span>Join video room</span>
                  </Link>
                </div>
              )}
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={send} className="flex gap-2 p-3 sm:p-3.5 border-t border-slate-100 bg-white">
        <input
          className="input min-w-0 flex-1"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Write a message..."
        />
        <button className="btn-primary !px-3 sm:!px-4 shrink-0" disabled={!body.trim() || sending}>
          <PatientIcon name="send" className="h-4 w-4" />
          <span>Send</span>
        </button>
      </form>
    </div>
  );
}
