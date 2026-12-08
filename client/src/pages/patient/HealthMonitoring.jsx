import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import api, { apiErrorMessage } from '../../api/client';
import { PatientIcon } from './PatientIcons';

const VITAL_SIGNS_LIST = [
  { key: 'TEMP', name: 'Temperature (Deg Farenheit)', shortName: 'Body Temperature', unit: '°F', min: 90, max: 110, step: '0.1', normalRange: '97.8 – 99.1 °F', isNormal: (v) => v >= 97.0 && v <= 99.5, iconType: 'temp' },
  { key: 'BP_DIASTOLIC', name: 'Blood pressure diastolic (lower) (mm Hg)', shortName: 'BP Diastolic (Lower)', unit: 'mm Hg', min: 30, max: 150, step: '1', normalRange: '60 – 80 mm Hg', isNormal: (v) => v >= 60 && v <= 80, iconType: 'heart-pulse' },
  { key: 'BP_SYSTOLIC', name: 'Blood Pressure Systolic (Upper) (mm Hg)', shortName: 'BP Systolic (Upper)', unit: 'mm Hg', min: 50, max: 250, step: '1', normalRange: '90 – 120 mm Hg', isNormal: (v) => v >= 90 && v <= 120, iconType: 'heart' },
  { key: 'SPO2', name: 'Oxygen Level by Pulse Oximeter (SpO2 %)', shortName: 'Oxygen Saturation', unit: '%', min: 50, max: 100, step: '1', normalRange: '95 – 100 %', isNormal: (v) => v >= 95, iconType: 'activity' },
  { key: 'PULSE', name: 'Pulse (bpm)', shortName: 'Heart Pulse Rate', unit: 'bpm', min: 30, max: 220, step: '1', normalRange: '60 – 100 bpm', isNormal: (v) => v >= 60 && v <= 100, iconType: 'pulse' },
  { key: 'HEIGHT', name: 'Height (Inch)', shortName: 'Body Height', unit: 'Inch', min: 10, max: 100, step: '0.5', normalRange: 'Standard', isNormal: () => true, iconType: 'ruler' },
  { key: 'WEIGHT', name: 'Weight (Kg)', shortName: 'Body Weight', unit: 'Kg', min: 1, max: 300, step: '0.1', normalRange: '18.5 – 24.9 BMI', isNormal: () => true, iconType: 'scale' },
];

const LAB_PARAMETERS_LIST = [
  { key: 'BS_FASTING', name: 'Blood Sugar Fasting', shortName: 'Fasting Glucose', unit: 'mg/dL', min: 30, max: 600, step: '1', normalRange: '70 – 99 mg/dL', isNormal: (v) => v >= 70 && v <= 99, iconType: 'droplet' },
  { key: 'BS_NORMAL', name: 'Blood Sugar Normal', shortName: 'Post-Meal Glucose', unit: 'mg/dL', min: 30, max: 600, step: '1', normalRange: '70 – 140 mg/dL', isNormal: (v) => v >= 70 && v <= 140, iconType: 'droplet' },
  { key: 'HBA1C', name: 'HbA1c', shortName: 'Glycated Hemoglobin', unit: '%', min: 3, max: 20, step: '0.1', normalRange: '< 5.7 %', isNormal: (v) => v < 5.7, iconType: 'chart' },
  { key: 'LDL', name: 'LDL Cholestrol', shortName: 'LDL Cholesterol', unit: 'mg/dL', min: 10, max: 400, step: '1', normalRange: '< 100 mg/dL', isNormal: (v) => v < 100, iconType: 'flask' },
  { key: 'HDL', name: 'HDL Cholestrol', shortName: 'HDL Cholesterol', unit: 'mg/dL', min: 10, max: 150, step: '1', normalRange: '> 40 mg/dL', isNormal: (v) => v >= 40, iconType: 'flask' },
  { key: 'TOTAL_CHOLESTROL', name: 'Total Cholestrol', shortName: 'Total Cholesterol', unit: 'mg/dL', min: 50, max: 500, step: '1', normalRange: '< 200 mg/dL', isNormal: (v) => v < 200, iconType: 'flask' },
  { key: 'HEMOGLOBIN', name: 'Hemoglobin', shortName: 'Hemoglobin (Hb)', unit: 'g/dL', min: 2, max: 25, step: '0.1', normalRange: '13.5 – 17.5 g/dL', isNormal: (v) => v >= 12 && v <= 17.5, iconType: 'droplet' },
  { key: 'TLC', name: 'TLC', shortName: 'Total Leukocyte Count', unit: 'cells/mcL', min: 500, max: 50000, step: '50', normalRange: '4,000 – 11,000', isNormal: (v) => v >= 4000 && v <= 11000, iconType: 'shield' },
  { key: 'PLATELETS', name: 'Platelets', shortName: 'Platelet Count', unit: 'lakh/mcL', min: 0.1, max: 10, step: '0.1', normalRange: '1.5 – 4.5 lakh', isNormal: (v) => v >= 1.5 && v <= 4.5, iconType: 'droplet' },
  { key: 'S_CREATININE', name: 'S Creatinine', shortName: 'Serum Creatinine', unit: 'mg/dL', min: 0.1, max: 15, step: '0.05', normalRange: '0.7 – 1.3 mg/dL', isNormal: (v) => v >= 0.6 && v <= 1.3, iconType: 'flask' },
  { key: 'SGOT', name: 'SGOT', shortName: 'AST / SGOT Liver', unit: 'U/L', min: 1, max: 500, step: '1', normalRange: '8 – 45 U/L', isNormal: (v) => v >= 8 && v <= 45, iconType: 'flask' },
  { key: 'SGPT', name: 'SGPT', shortName: 'ALT / SGPT Liver', unit: 'U/L', min: 1, max: 500, step: '1', normalRange: '7 – 56 U/L', isNormal: (v) => v >= 7 && v <= 56, iconType: 'flask' },
  { key: 'PSA', name: 'PSA', shortName: 'Prostate Specific Ag', unit: 'ng/mL', min: 0, max: 100, step: '0.1', normalRange: '< 4.0 ng/mL', isNormal: (v) => v < 4.0, iconType: 'flask' },
];

function ParamIcon({ type, className = 'w-4 h-4' }) {
  switch (type) {
    case 'temp':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
          <path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z" />
        </svg>
      );
    case 'heart-pulse':
    case 'pulse':
    case 'activity':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
          <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
        </svg>
      );
    case 'heart':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
        </svg>
      );
    case 'ruler':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
          <path d="M2 12h20M2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6M2 12V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v6" />
        </svg>
      );
    case 'scale':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
          <path d="M12 3v18M6 8l6-5 6 5M6 8l-4 8h8L6 8zM18 8l-4 8h8l-4-8z" />
        </svg>
      );
    case 'droplet':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
          <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
        </svg>
      );
    case 'flask':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
          <path d="M9 3h6M10 9h4M10 3v6l-4 11a1 1 0 0 0 .9 1.5h14.2a1 1 0 0 0 .9-1.5L14 9V3" />
        </svg>
      );
    case 'chart':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
          <line x1="18" y1="20" x2="18" y2="10" />
          <line x1="12" y1="20" x2="12" y2="4" />
          <line x1="6" y1="20" x2="6" y2="14" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      );
  }
}

export default function HealthMonitoring() {
  const { activePatient } = useAuth();
  const [activeTab, setActiveTab] = useState('VITAL_SIGNS');
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [readings, setReadings] = useState([]);
  const [historyParam, setHistoryParam] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [historyError, setHistoryError] = useState('');

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);

  const localDateStr = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  };

  const [selectedParam, setSelectedParam] = useState('');
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [readingDate, setReadingDate] = useState(localDateStr);
  const [readingTime, setReadingTime] = useState(() => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  });

  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    setReadings([]);
    setHistoryError('');
    if (!activePatient?.id) return undefined;
    const controller = new AbortController();
    api
      .get('/patient-portal/vitals', { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setReadings(data.readings || []);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setHistoryError(apiErrorMessage(error));
      });
    return () => controller.abort();
  }, [activePatient?.id]);

  const saveReading = async (e) => {
    e?.preventDefault();
    if (saving) return;
    setErrorMsg('');

    if (!selectedParam) {
      setErrorMsg('Please select a health parameter.');
      return;
    }

    const numVal = parseFloat(value);
    if (isNaN(numVal) || !isFinite(numVal)) {
      setErrorMsg('Please enter a valid numeric measurement.');
      return;
    }

    const allParams = [...VITAL_SIGNS_LIST, ...LAB_PARAMETERS_LIST];
    const targetObj = allParams.find((p) => p.name === selectedParam) || { unit: '', name: selectedParam };

    if (targetObj.min !== undefined && numVal < targetObj.min) {
      setErrorMsg(`Measurement seems unusually low for ${targetObj.shortName || targetObj.name} (min ~${targetObj.min} ${targetObj.unit}).`);
      return;
    }
    if (targetObj.max !== undefined && numVal > targetObj.max) {
      setErrorMsg(`Measurement seems unusually high for ${targetObj.shortName || targetObj.name} (max ~${targetObj.max} ${targetObj.unit}).`);
      return;
    }

    const isLab = LAB_PARAMETERS_LIST.some((p) => p.name === selectedParam);
    const dateStr = readingDate || localDateStr();
    const timeStr = readingTime || '00:00';

    setSaving(true);
    try {
      const res = await api.post('/patient-portal/vitals/readings', {
        paramName: targetObj.name,
        value: numVal.toString(),
        unit: targetObj.unit,
        date: dateStr,
        time: timeStr,
        category: isLab ? 'LAB_PARAMETERS' : 'VITAL_SIGNS',
      });
      setReadings(res.data.readings || []);
      setHistoryError('');
    } catch (error) {
      setErrorMsg(apiErrorMessage(error));
      return;
    } finally {
      setSaving(false);
    }

    setSelectedParam('');
    setValue('');
    setErrorMsg('');
    setShowModal(false);
  };

  const deleteReading = async (id) => {
    try {
      const { data } = await api.delete(`/patient-portal/vitals/readings/${id}`);
      setReadings(data.readings);
      setHistoryError('');
    } catch (error) {
      setHistoryError(apiErrorMessage(error));
    }
  };

  const currentList = activeTab === 'VITAL_SIGNS' ? VITAL_SIGNS_LIST : LAB_PARAMETERS_LIST;
  const filteredParams = currentList.filter(
    (item) =>
      item.name.toLowerCase().includes(search.toLowerCase()) ||
      item.shortName.toLowerCase().includes(search.toLowerCase()) ||
      item.unit.toLowerCase().includes(search.toLowerCase())
  );

  const activeParamDef = [...VITAL_SIGNS_LIST, ...LAB_PARAMETERS_LIST].find((p) => p.name === selectedParam);

  const latestHeight = readings.find((r) => r.paramName === 'Height (Inch)');
  const latestWeight = readings.find((r) => r.paramName === 'Weight (Kg)');
  let computedBmi = null;
  if (latestHeight && latestWeight) {
    const hMeters = parseFloat(latestHeight.value) * 0.0254;
    const wKg = parseFloat(latestWeight.value);
    if (hMeters > 0 && wKg > 0) {
      computedBmi = (wKg / (hMeters * hMeters)).toFixed(1);
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Vitals &amp; lab measurements</h1>
          <p className="mt-1 text-sm text-slate-500">
            Track vital signs and lab results for{' '}
            <span className="font-medium text-slate-700">{activePatient?.name || 'Active Patient'}</span>.
            {computedBmi && (
              <span className="ml-2 inline-flex items-center rounded-md bg-teal-50 border border-teal-200/80 px-2 py-0.5 text-xs font-medium text-teal-800 tabular-nums">
                BMI {computedBmi}
              </span>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setSelectedParam(activeTab === 'VITAL_SIGNS' ? VITAL_SIGNS_LIST[0].name : LAB_PARAMETERS_LIST[0].name);
            setValue('');
            setErrorMsg('');
            setShowModal(true);
          }}
          className="btn-primary self-start sm:self-auto shrink-0"
        >
          <PatientIcon name="plus" className="h-4 w-4" />
          <span>Log measurement</span>
        </button>
      </header>

      {historyError && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {historyError}
        </div>
      )}

      {/* Segmented Tabs + Search */}
      <div className="card !p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100/80 p-1 self-start">
          <button
            type="button"
            onClick={() => setActiveTab('VITAL_SIGNS')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'VITAL_SIGNS'
                ? 'bg-white text-slate-900 shadow-card font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>Vital signs</span>
            <span className="text-[11px] text-slate-400 tabular-nums">{VITAL_SIGNS_LIST.length}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('LAB_PARAMETERS')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'LAB_PARAMETERS'
                ? 'bg-white text-slate-900 shadow-card font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>Lab parameters</span>
            <span className="text-[11px] text-slate-400 tabular-nums">{LAB_PARAMETERS_LIST.length}</span>
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <PatientIcon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter parameters..."
            className="input !pl-9 text-xs"
          />
        </div>
      </div>

      {/* Parameter Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredParams.map((param) => {
          const paramHistory = readings
            .filter((r) => r.paramName === param.name)
            .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
          const latestReading = paramHistory[0];

          let isNormalStatus = true;
          if (latestReading && param.isNormal) {
            const num = parseFloat(latestReading.value);
            if (!isNaN(num)) isNormalStatus = param.isNormal(num);
          }

          return (
            <article
              key={param.key}
              className="card !p-5 hover:border-slate-300 transition-colors flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-50 border border-teal-100 text-teal-700">
                    <ParamIcon type={param.iconType} />
                  </div>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                    {param.unit}
                  </span>
                </div>

                <h3 className="text-sm font-semibold text-slate-900 leading-snug">{param.shortName}</h3>
                <p className="mt-0.5 text-xs text-slate-500">Reference: {param.normalRange}</p>
              </div>

              <div className="border-t border-slate-100 pt-3.5 flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-medium text-slate-400">Latest</span>
                    {latestReading && (
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          isNormalStatus ? 'bg-teal-50 text-teal-800' : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {isNormalStatus ? 'In range' : 'Check range'}
                      </span>
                    )}
                  </div>

                  <div className="mt-0.5 flex items-baseline gap-1">
                    <span className="text-2xl font-semibold text-slate-900 tabular-nums">
                      {latestReading ? latestReading.value : '—'}
                    </span>
                    {latestReading && (
                      <span className="text-xs text-slate-500">{param.unit}</span>
                    )}
                  </div>

                  {latestReading ? (
                    <button
                      type="button"
                      onClick={() => setHistoryParam(param)}
                      className="mt-1 text-xs font-medium text-teal-700 hover:underline cursor-pointer tabular-nums"
                    >
                      {latestReading.date} · {paramHistory.length} {paramHistory.length === 1 ? 'entry' : 'entries'}
                    </button>
                  ) : (
                    <span className="mt-1 block text-xs text-slate-400">No readings yet</span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedParam(param.name);
                    setValue('');
                    setErrorMsg('');
                    setShowModal(true);
                  }}
                  className="btn-secondary !px-3 !py-1.5 text-xs shrink-0"
                >
                  Log
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* History Modal */}
      {historyParam && (
        <div className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-elevated max-w-lg w-full p-6 space-y-4 border border-slate-200 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">{historyParam.shortName}</h2>
                <p className="text-xs text-slate-500">
                  Unit: {historyParam.unit} · Reference: {historyParam.normalRange}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryParam(null)}
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <PatientIcon name="close" className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {readings
                .filter((r) => r.paramName === historyParam.name)
                .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
                .map((log) => (
                  <div key={log.id} className="py-3 flex items-center justify-between text-sm">
                    <div>
                      <div className="font-semibold text-slate-900 tabular-nums">
                        {log.value} <span className="text-xs font-normal text-slate-500">{log.unit}</span>
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {log.date} {log.time ? `at ${log.time}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteReading(log.id)}
                      className="text-xs font-medium text-slate-400 hover:text-rose-600 px-2 py-1 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ))}
            </div>

            <div className="pt-3 border-t border-slate-100 flex justify-end">
              <button type="button" onClick={() => setHistoryParam(null)} className="btn-secondary text-xs">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Reading Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl shadow-elevated max-w-md w-full max-h-[90dvh] overflow-y-auto p-4 sm:p-6 space-y-4 border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <h2 className="text-base font-semibold text-slate-900">Log measurement</h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <PatientIcon name="close" className="h-4 w-4" />
              </button>
            </div>

            {errorMsg && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {errorMsg}
              </div>
            )}

            <form onSubmit={saveReading} className="space-y-4">
              <div className="relative" ref={dropdownRef}>
                <label className="label">Parameter</label>
                <button
                  type="button"
                  onClick={() => setDropdownOpen(!dropdownOpen)}
                  className="input flex items-center justify-between text-left cursor-pointer"
                >
                  <span className={`truncate ${selectedParam ? 'text-slate-900 font-medium' : 'text-slate-400'}`}>
                    {selectedParam || 'Select parameter'}
                  </span>
                  <PatientIcon name="chevronDown" className="h-4 w-4 text-slate-400 shrink-0" />
                </button>

                {dropdownOpen && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-elevated z-50 overflow-hidden">
                    <div className="max-h-52 overflow-y-auto p-1.5 space-y-1 divide-y divide-slate-100">
                      <div>
                        <span className="px-2.5 py-1 block text-[11px] font-medium text-slate-400">
                          Vital signs
                        </span>
                        {VITAL_SIGNS_LIST.map((p) => (
                          <button
                            key={p.key}
                            type="button"
                            onClick={() => {
                              setSelectedParam(p.name);
                              setDropdownOpen(false);
                              setErrorMsg('');
                            }}
                            className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between cursor-pointer ${
                              selectedParam === p.name
                                ? 'bg-teal-50 text-teal-800 font-semibold'
                                : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="truncate">{p.shortName}</span>
                            <span className="text-[11px] text-slate-400 ml-2 shrink-0">{p.unit}</span>
                          </button>
                        ))}
                      </div>
                      <div className="pt-1">
                        <span className="px-2.5 py-1 block text-[11px] font-medium text-slate-400">
                          Lab parameters
                        </span>
                        {LAB_PARAMETERS_LIST.map((p) => (
                          <button
                            key={p.key}
                            type="button"
                            onClick={() => {
                              setSelectedParam(p.name);
                              setDropdownOpen(false);
                              setErrorMsg('');
                            }}
                            className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between cursor-pointer ${
                              selectedParam === p.name
                                ? 'bg-teal-50 text-teal-800 font-semibold'
                                : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="truncate">{p.shortName}</span>
                            <span className="text-[11px] text-slate-400 ml-2 shrink-0">{p.unit}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="label">Measured value</label>
                <input
                  type="number"
                  step={activeParamDef?.step || 'any'}
                  min={activeParamDef?.min || 0}
                  max={activeParamDef?.max || 1000}
                  required
                  placeholder={activeParamDef ? `Enter value (${activeParamDef.unit})` : 'Value'}
                  value={value}
                  onChange={(e) => {
                    setValue(e.target.value);
                    setErrorMsg('');
                  }}
                  className="input tabular-nums"
                />
                {activeParamDef && (
                  <div className="mt-1 flex flex-wrap justify-between gap-1 text-xs text-slate-400">
                    <span>Reference: {activeParamDef.normalRange}</span>
                    <span>Unit: {activeParamDef.unit}</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="label">Date</label>
                  <input
                    type="date"
                    required
                    value={readingDate}
                    onChange={(e) => setReadingDate(e.target.value)}
                    className="input text-xs"
                  />
                </div>
                <div>
                  <label className="label">Time</label>
                  <input
                    type="time"
                    value={readingTime}
                    onChange={(e) => setReadingTime(e.target.value)}
                    className="input text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end items-center gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowModal(false);
                    setDropdownOpen(false);
                    setErrorMsg('');
                  }}
                  className="btn-secondary text-xs"
                >
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn-primary text-xs">
                  {saving ? 'Saving…' : 'Save reading'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
