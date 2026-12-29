import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import api, {
  AUTH_CACHE_STORAGE_KEY,
  AUTH_TOKEN_STORAGE_KEY,
  clearStoredAuthSession,
  getStoredAuthToken,
  setStoredAuthToken,
} from '../api/client';
import { resetSocket } from '../api/socket';

const AuthContext = createContext(null);

function readCachedSession() {
  try {
    const raw = localStorage.getItem(AUTH_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.account && parsed.account.id) {
      return {
        account: parsed.account,
        patients: Array.isArray(parsed.patients) ? parsed.patients : [],
      };
    }
  } catch {
    // ignore corrupt cache
  }
  return null;
}

function writeCachedSession(account, patients) {
  try {
    if (account && account.id) {
      localStorage.setItem(AUTH_CACHE_STORAGE_KEY, JSON.stringify({ account, patients: patients || [] }));
    } else {
      localStorage.removeItem(AUTH_CACHE_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function AuthProvider({ children }) {
  const initialCache = useMemo(() => (getStoredAuthToken() ? readCachedSession() : null), []);
  const [account, setAccount] = useState(() => initialCache?.account || null);
  const [patients, setPatients] = useState(() => initialCache?.patients || []);
  const [loading, setLoading] = useState(() => !initialCache?.account);
  const lastAccountIdRef = useRef(initialCache?.account?.id || null);

  const clearClientAuth = useCallback(() => {
    clearStoredAuthSession();
    if (lastAccountIdRef.current !== null) {
      resetSocket();
      lastAccountIdRef.current = null;
    }
    setAccount(null);
    setPatients([]);
  }, []);

  const refresh = useCallback(async (retryOnTransient = true) => {
    try {
      const res = await api.get('/auth/me');
      const nextAccount = res.data?.account || null;
      const nextPatients = Array.isArray(res.data?.patients) ? res.data.patients : [];

      if (nextAccount) {
        if (res.data?.token) {
          setStoredAuthToken(res.data.token);
        }
        if (lastAccountIdRef.current !== nextAccount.id) {
          resetSocket();
          lastAccountIdRef.current = nextAccount.id;
        }
        setAccount(nextAccount);
        setPatients(nextPatients);
        writeCachedSession(nextAccount, nextPatients);
      } else {
        clearClientAuth();
      }
    } catch (err) {
      const status = err?.response?.status;
      if (status === 401 || status === 403) {
        clearClientAuth();
      } else if (retryOnTransient) {
        // Transient network/proxy blip (common during phone <-> desktop view reload): retry once before giving up.
        await new Promise((r) => setTimeout(r, 700));
        return refresh(false);
      }
      // On repeated network failure, preserve cached state rather than forcibly logging the user out.
    } finally {
      setLoading(false);
    }
    return undefined;
  }, [clearClientAuth]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Keep session synchronized across tabs/windows without dropping active sessions on resize/reload.
  useEffect(() => {
    const onStorage = (event) => {
      if (event.key !== AUTH_TOKEN_STORAGE_KEY && event.key !== AUTH_CACHE_STORAGE_KEY) return;
      const token = getStoredAuthToken();
      if (!token) {
        if (lastAccountIdRef.current !== null) {
          resetSocket();
          lastAccountIdRef.current = null;
        }
        setAccount(null);
        setPatients([]);
      } else {
        refresh(false);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [refresh]);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Session may already be expired/revoked; always clear client state cleanly.
    } finally {
      clearClientAuth();
    }
  }, [clearClientAuth]);

  const switchActivePatient = useCallback(async (patientId) => {
    const res = await api.patch('/patients/active', { patientId });
    setAccount((prev) => {
      const updated = prev ? { ...prev, activePatientId: res.data.activePatientId } : prev;
      if (updated) writeCachedSession(updated, patients);
      return updated;
    });
    return res.data;
  }, [patients]);

  const addPatient = useCallback((patient) => {
    setPatients((prev) => {
      const next = [...prev, patient];
      if (account) writeCachedSession(account, next);
      return next;
    });
  }, [account]);

  const activePatient = useMemo(
    () => patients.find((p) => p.id === account?.activePatientId) || patients[0] || null,
    [patients, account]
  );

  const value = useMemo(
    () => ({ account, setAccount, patients, setPatients, addPatient, activePatient, switchActivePatient, loading, refresh, logout }),
    [account, setAccount, patients, addPatient, activePatient, switchActivePatient, loading, refresh, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
