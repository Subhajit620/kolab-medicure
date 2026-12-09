import { useEffect, useState } from 'react';
import api, { apiErrorMessage } from '../../../api/client';
import { useToast } from '../../../components/Toast';

export default function ConfigPanel() {
  const [config, setConfig] = useState({});
  const [error, setError] = useState('');
  const [savingKey, setSavingKey] = useState('');
  const toast = useToast();

  useEffect(() => {
    api
      .get('/admin/config')
      .then((res) => setConfig(res.data.config || {}))
      .catch((err) => setError(apiErrorMessage(err)));
  }, []);

  const update = (key, field, value) => {
    setConfig((prev) => ({ ...prev, [key]: { ...(prev[key] || {}), [field]: value } }));
  };

  const updateNumber = (key, field, raw) => {
    update(key, field, raw === '' ? '' : Number(raw));
  };

  const save = async (key, label) => {
    setError('');
    setSavingKey(key);
    try {
      const value = config[key] || {};
      await api.put(`/admin/config/${key}`, { value });
      toast.success(`${label} saved successfully.`);
    } catch (err) {
      const msg = apiErrorMessage(err);
      setError(msg);
      toast.error(msg);
    } finally {
      setSavingKey('');
    }
  };

  const otp = config.otp_settings || {};
  const policies = config.policies || {};

  return (
    <div className="space-y-4">
      {error && (
        <div className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-4 py-3">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        <section className="card space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900">OTP Authentication Security</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Control login verification lifetime, resend throttling, and brute-force limits.
            </p>
          </div>

          <div className="space-y-3.5">
            <div>
              <label className="label">OTP Expiry (minutes)</label>
              <input
                className="input"
                type="number"
                min="1"
                placeholder="e.g. 5"
                value={otp.expiryMinutes ?? ''}
                onChange={(e) => updateNumber('otp_settings', 'expiryMinutes', e.target.value)}
              />
            </div>
            <div>
              <label className="label">Resend Cooldown (seconds)</label>
              <input
                className="input"
                type="number"
                min="0"
                placeholder="e.g. 30"
                value={otp.resendCooldownSeconds ?? ''}
                onChange={(e) => updateNumber('otp_settings', 'resendCooldownSeconds', e.target.value)}
              />
            </div>
            <div>
              <label className="label">Max Verification Attempts</label>
              <input
                className="input"
                type="number"
                min="1"
                placeholder="e.g. 5"
                value={otp.maxAttempts ?? ''}
                onChange={(e) => updateNumber('otp_settings', 'maxAttempts', e.target.value)}
              />
            </div>
          </div>

          <button
            type="button"
            className="btn-primary w-full sm:w-auto"
            disabled={savingKey === 'otp_settings'}
            onClick={() => save('otp_settings', 'OTP security settings')}
          >
            {savingKey === 'otp_settings' ? 'Saving…' : 'Save OTP settings'}
          </button>
        </section>

        <section className="card space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900">Compliance &amp; Policy Links</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Legal documents presented to patients and doctors during first-time consent.
            </p>
          </div>

          <div className="space-y-3.5">
            <div>
              <label className="label">Privacy Policy URL</label>
              <input
                className="input"
                placeholder="https://..."
                value={policies.privacyPolicyUrl ?? ''}
                onChange={(e) => update('policies', 'privacyPolicyUrl', e.target.value)}
              />
            </div>
            <div>
              <label className="label">Terms of Teleconsultation URL</label>
              <input
                className="input"
                placeholder="https://..."
                value={policies.termsUrl ?? ''}
                onChange={(e) => update('policies', 'termsUrl', e.target.value)}
              />
            </div>
          </div>

          <button
            type="button"
            className="btn-primary w-full sm:w-auto"
            disabled={savingKey === 'policies'}
            onClick={() => save('policies', 'Policy links')}
          >
            {savingKey === 'policies' ? 'Saving…' : 'Save policy links'}
          </button>
        </section>
      </div>
    </div>
  );
}
