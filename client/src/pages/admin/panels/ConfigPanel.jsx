import { useEffect, useState } from 'react';
import api, { apiErrorMessage } from '../../../api/client';

export default function ConfigPanel() {
  const [config, setConfig] = useState({});
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [savingKey, setSavingKey] = useState('');

  useEffect(() => {
    api.get('/admin/config')
      .then((res) => setConfig(res.data.config || {}))
      .catch((err) => setError(apiErrorMessage(err)));
  }, []);

  const update = (key, field, value) => {
    setConfig((prev) => ({ ...prev, [key]: { ...(prev[key] || {}), [field]: value } }));
  };

  const updateNumber = (key, field, raw) => {
    update(key, field, raw === '' ? '' : Number(raw));
  };

  const save = async (key) => {
    setError('');
    setSavingKey(key);
    try {
      const value = config[key] || {};
      await api.put(`/admin/config/${key}`, { value });
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSavingKey('');
    }
  };

  const otp = config.otp_settings || {};
  const policies = config.policies || {};

  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <div className="card space-y-3">
        <h2 className="font-semibold">OTP settings</h2>
        <div>
          <label className="label">Expiry (minutes)</label>
          <input className="input" type="number" min="1" value={otp.expiryMinutes ?? ''} onChange={(e) => updateNumber('otp_settings', 'expiryMinutes', e.target.value)} />
        </div>
        <div>
          <label className="label">Resend cooldown (seconds)</label>
          <input className="input" type="number" min="0" value={otp.resendCooldownSeconds ?? ''} onChange={(e) => updateNumber('otp_settings', 'resendCooldownSeconds', e.target.value)} />
        </div>
        <div>
          <label className="label">Max attempts</label>
          <input className="input" type="number" min="1" value={otp.maxAttempts ?? ''} onChange={(e) => updateNumber('otp_settings', 'maxAttempts', e.target.value)} />
        </div>
        <button className="btn-primary" disabled={savingKey === 'otp_settings'} onClick={() => save('otp_settings')}>
          {savingKey === 'otp_settings' ? 'Saving…' : 'Save OTP settings'}
        </button>
      </div>

      <div className="card space-y-3">
        <h2 className="font-semibold">Policy links</h2>
        <div>
          <label className="label">Privacy policy URL</label>
          <input className="input" value={policies.privacyPolicyUrl ?? ''} onChange={(e) => update('policies', 'privacyPolicyUrl', e.target.value)} />
        </div>
        <div>
          <label className="label">Terms URL</label>
          <input className="input" value={policies.termsUrl ?? ''} onChange={(e) => update('policies', 'termsUrl', e.target.value)} />
        </div>
        <button className="btn-primary" disabled={savingKey === 'policies'} onClick={() => save('policies')}>
          {savingKey === 'policies' ? 'Saving…' : 'Save policies'}
        </button>
      </div>
      {error && <div className="text-sm text-red-600 lg:col-span-2">{error}</div>}
      {saved && <div className="text-sm text-green-600 lg:col-span-2">Saved.</div>}
    </div>
  );
}
