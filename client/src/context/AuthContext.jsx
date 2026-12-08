import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import api from '../api/client';
import { resetSocket } from '../api/socket';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [account, setAccount] = useState(null);
  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(true);
  const lastAccountIdRef = useRef(null);

  const refresh = useCallback(async () => {
    try {
      const res = await api.get('/auth/me');
      const nextAccount = res.data?.account || null;
      if (lastAccountIdRef.current !== (nextAccount?.id || null)) {
        resetSocket();
        lastAccountIdRef.current = nextAccount?.id || null;
      }
      setAccount(nextAccount);
      setPatients(res.data?.patients || []);
    } catch {
      if (lastAccountIdRef.current !== null) {
        resetSocket();
        lastAccountIdRef.current = null;
      }
      setAccount(null);
      setPatients([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Session may already be expired/revoked; always clear client state cleanly.
    } finally {
      resetSocket();
      lastAccountIdRef.current = null;
      setAccount(null);
      setPatients([]);
    }
  }, []);

  const switchActivePatient = useCallback(async (patientId) => {
    const res = await api.patch('/patients/active', { patientId });
    setAccount((prev) => (prev ? { ...prev, activePatientId: res.data.activePatientId } : prev));
    return res.data;
  }, []);

  const addPatient = useCallback((patient) => {
    setPatients((prev) => [...prev, patient]);
  }, []);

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
