import { useEffect, useRef, useState } from 'react';
import api, { apiErrorMessage } from '../../api/client';
import { Reveal } from '../../components/motion';
import { useToast } from '../../components/Toast';

const PROMPT_CARDS = [
  { tag: 'Guidelines', text: 'Latest first-line options for managing essential hypertension' },
  { tag: 'Pharmacology', text: 'Key drug interactions to check before prescribing NSAIDs' },
  { tag: 'Triage', text: 'Differential diagnosis checklist for acute chest pain' },
  { tag: 'Follow-Up', text: 'Recommended follow-up interval after a knee replacement' },
];

export default function DoctorAskAI() {
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([]); // { role: 'user' | 'assistant' | 'error', text }
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef(null);
  const toast = useToast();

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, busy]);

  const ask = async (text) => {
    const q = (text ?? question).trim();
    if (!q || busy) return;
    setMessages((m) => [...m, { role: 'user', text: q }]);
    setQuestion('');
    setBusy(true);
    try {
      const res = await api.post('/doctor/ask-ai', { question: q });
      setMessages((m) => [...m, { role: 'assistant', text: res.data.answer }]);
    } catch (err) {
      setMessages((m) => [...m, { role: 'error', text: apiErrorMessage(err) }]);
    } finally {
      setBusy(false);
    }
  };

  const copyAnswer = (text) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    toast.success('Clinical note copied.');
  };

  return (
    <div className="max-w-4xl mx-auto w-full min-w-0 space-y-4">
      <div className="card !p-4 sm:!p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-teal-800">
              Clinical Reference Assistant
            </span>
            <h3 className="text-base sm:text-lg font-display font-bold text-slate-900 mt-1">
              Ask Clinical Gen AI
            </h3>
            <p className="text-xs text-slate-500">
              Fast evidence-based clinical reference — always pair with your professional medical judgment.
            </p>
          </div>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setMessages([])}
              className="btn-secondary !py-1.5 !px-3 text-xs self-start sm:self-center shrink-0"
            >
              Clear chat
            </button>
          )}
        </div>

        {messages.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 py-2">
            {PROMPT_CARDS.map((p) => (
              <button
                key={p.text}
                type="button"
                onClick={() => ask(p.text)}
                className="group rounded-xl border border-slate-200/90 bg-slate-50/70 hover:bg-white hover:border-teal-300 p-3.5 text-left transition-all cursor-pointer space-y-1"
              >
                <span className="inline-block rounded-md bg-teal-50 border border-teal-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-teal-700">
                  {p.tag}
                </span>
                <p className="text-xs sm:text-sm font-medium text-slate-700 group-hover:text-slate-900 leading-snug">
                  {p.text}
                </p>
              </button>
            ))}
          </div>
        ) : (
          <div ref={scrollRef} className="space-y-3 max-h-[min(28rem,54dvh)] overflow-y-auto pr-1">
            {messages.map((m, i) => (
              <Reveal key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap break-words space-y-2 ${
                    m.role === 'user'
                      ? 'bg-teal-700 text-white rounded-br-sm shadow-sm'
                      : m.role === 'error'
                      ? 'bg-rose-50 text-rose-700 border border-rose-200 rounded-bl-sm'
                      : 'bg-slate-50 text-slate-800 border border-slate-200/80 rounded-bl-sm'
                  }`}
                >
                  <div>{m.text}</div>
                  {m.role === 'assistant' && (
                    <div className="pt-1 border-t border-slate-200/70 flex justify-end">
                      <button
                        type="button"
                        onClick={() => copyAnswer(m.text)}
                        className="text-[11px] font-semibold text-teal-700 hover:underline cursor-pointer"
                      >
                        Copy response
                      </button>
                    </div>
                  )}
                </div>
              </Reveal>
            ))}
            {busy && (
              <div className="flex justify-start">
                <div className="bg-slate-50 border border-slate-200/80 rounded-2xl rounded-bl-sm px-4 py-3 flex gap-1.5 items-center">
                  {[0, 1, 2].map((i) => (
                    <span
                      key={i}
                      className="h-1.5 w-1.5 rounded-full bg-teal-500 animate-bounce"
                      style={{ animationDelay: `${i * 0.12}s` }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100">
          <input
            className="input min-w-0 flex-1"
            placeholder="Ask any clinical reference, dosing, or differential question..."
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && ask()}
          />
          <button
            type="button"
            className="btn-primary w-full sm:w-auto px-6 disabled:opacity-40 shrink-0"
            disabled={busy || !question.trim()}
            onClick={() => ask()}
          >
            {busy ? 'Thinking…' : 'Ask Copilot'}
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200/80 bg-white/75 px-4 py-3 text-xs text-slate-500 space-y-1">
        <p>
          <strong className="text-slate-700">Clinical responsibility:</strong> AI outputs are general reference material only.
          You remain solely responsible for every diagnostic and treatment decision.
        </p>
        <p>
          <strong className="text-slate-700">Patient privacy:</strong> Do not enter identifiable patient details (names, phone numbers, or record IDs).
        </p>
      </div>
    </div>
  );
}
