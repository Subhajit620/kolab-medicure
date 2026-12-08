import { useEffect, useState } from 'react';
import api, { apiErrorMessage } from '../../../api/client';

export default function PaymentsPanel() {
  const [payments, setPayments] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/admin/payments')
      .then((res) => setPayments(res.data.payments || []))
      .catch((err) => setError(apiErrorMessage(err)));
  }, []);

  return (
    <div className="card">
      <h2 className="font-semibold mb-3">Payments ({payments.length})</h2>
      {error && <div className="text-sm text-red-600 mb-3">{error}</div>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="text-left text-slate-400 border-b border-slate-200">
              <th className="px-3 py-2.5 whitespace-nowrap">Patient</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Doctor</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Amount</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Promo</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Status</th>
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id} className="border-b border-slate-100">
                <td className="px-3 py-2.5 whitespace-nowrap">{p.appointment?.patient?.name}</td>
                <td className="px-3 py-2.5 whitespace-nowrap">{p.appointment?.doctor?.name}</td>
                <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">₹{Number(p.amount).toFixed(2)}</td>
                <td className="px-3 py-2.5 whitespace-nowrap">{p.promo?.code || '—'}</td>
                <td className="px-3 py-2.5 whitespace-nowrap"><span className="badge bg-slate-100 text-slate-600">{p.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
