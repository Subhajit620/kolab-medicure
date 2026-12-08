import { createContext, useCallback, useContext, useState } from 'react';
import { AnimatePresence, motion } from './motion';

const ConfirmContext = createContext(null);

/**
 * Promise-based confirm modal - replaces window.confirm(). Wrap a subtree
 * and call `const ok = await confirm({ title, message, danger })`.
 */
export function ConfirmProvider({ children }) {
  const [state, setState] = useState(null);

  const confirm = useCallback(
    (opts) =>
      new Promise((resolve) => {
        setState((prev) => {
          prev?.resolve?.(false);
          return { ...opts, resolve };
        });
      }),
    []
  );

  const settle = (result) => {
    state?.resolve(result);
    setState(null);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <AnimatePresence>
        {state && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[200] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => settle(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-sm w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 space-y-5"
            >
              <div className="flex items-start gap-3.5">
                <span
                  className={`h-11 w-11 rounded-xl flex items-center justify-center shrink-0 ${
                    state.danger ? 'bg-rose-100 text-rose-600' : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
                    {state.danger ? (
                      <path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
                    ) : (
                      <path d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                    )}
                  </svg>
                </span>
                <div className="flex-1 min-w-0 pt-0.5 break-words">
                  <h3 className="font-display font-bold text-slate-900 text-base sm:text-lg leading-tight">{state.title}</h3>
                  {state.message && (
                    <p className="text-sm text-slate-600 mt-1.5 whitespace-pre-line leading-relaxed">{state.message}</p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <button className="btn-secondary" onClick={() => settle(false)}>{state.cancelLabel || 'Cancel'}</button>
                <button
                  className={state.danger ? 'btn bg-rose-600 text-white shadow-card hover:bg-rose-700 active:bg-rose-800' : 'btn-primary'}
                  onClick={() => settle(true)}
                  autoFocus
                >
                  {state.confirmLabel || 'Confirm'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used within a ConfirmProvider');
  return ctx;
}
