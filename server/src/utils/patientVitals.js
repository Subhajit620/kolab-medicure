const { randomUUID } = require('node:crypto');
const prisma = require('../db/prisma');
const { ApiError } = require('./errors');

const parameters = {
  systolic: ['Blood Pressure Systolic (Upper) (mm Hg)', 'mm Hg'],
  diastolic: ['Blood pressure diastolic (lower) (mm Hg)', 'mm Hg'],
  spo2: ['Oxygen Level by Pulse Oximeter (SpO2 %)', '%'],
  pulse: ['Pulse (bpm)', 'bpm'],
  temp: ['Temperature (Deg Farenheit)', '\u00b0F'],
  sugar: ['Blood Sugar Fasting', 'mg/dL'],
};

const MAX_STORED_READINGS = 1000;

function recordedReadings(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((reading) => reading && typeof reading.paramName === 'string' &&
    !(reading.date === '2026-11-20' && /^(?:[1-9]|10|11)$/.test(reading.id)))
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
    .slice(0, MAX_STORED_READINGS);
}

function vitalsSnapshot(readings) {
  const latest = Object.fromEntries(Object.entries(parameters).map(([key, [name]]) => [
    key, readings.find((reading) => reading.paramName === name && reading.value !== '' &&
      reading.value != null && Number.isFinite(Number(reading.value))),
  ]));
  const { systolic, diastolic } = latest;
  const timestamps = Object.values(latest).map((reading) => Number(reading?.timestamp))
    .filter((timestamp) => Number.isFinite(new Date(timestamp).getTime()));
  const timestamp = Math.max(0, ...timestamps);
  return {
    ...Object.fromEntries(Object.entries(latest).map(([key, reading]) => [key, reading ? String(reading.value) : null])),
    bp: systolic && diastolic ? `${systolic.value}/${diastolic.value}` : null,
    updatedAt: timestamp ? new Date(timestamp).toISOString() : null,
  };
}

async function readPatientVitals(patientId) {
  const row = await prisma.config.findUnique({ where: { key: `patient_readings_${patientId}` } });
  const readings = recordedReadings(row?.value);
  return { readings, snapshot: vitalsSnapshot(readings) };
}

async function updatePatientReadings(patientId, update) {
  const key = `patient_readings_${patientId}`;
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await prisma.$transaction(async (tx) => {
        const row = await tx.config.findUnique({ where: { key } });
        const readings = recordedReadings(update(recordedReadings(row?.value)));
        await tx.config.upsert({ where: { key }, create: { key, value: readings }, update: { value: readings } });
        return { readings, snapshot: vitalsSnapshot(readings) };
      }, { isolationLevel: 'Serializable' });
    } catch (error) {
      if (!['P2034', 'P2002'].includes(error.code) || attempt >= 2) throw error;
    }
  }
}

function hasMeasurement(value) {
  return value !== undefined && value !== null && String(value).trim() !== '';
}

function createReading({ paramName, value, unit = '', date, time, category = 'VITAL_SIGNS' }, now = new Date()) {
  if (typeof paramName !== 'string' || !paramName.trim() || paramName.trim().length > 120 ||
      !['string', 'number'].includes(typeof value) ||
      !hasMeasurement(value) || !Number.isFinite(Number(value))) {
    throw new ApiError(400, 'Enter a numeric measurement and name its parameter', 'INVALID_MEASUREMENT');
  }
  const two = (number) => String(number).padStart(2, '0');
  const recordedDate = date || `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  const recordedTime = time || `${two(now.getHours())}:${two(now.getMinutes())}`;
  if (typeof recordedDate !== 'string' || typeof recordedTime !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(recordedDate) || !/^\d{2}:\d{2}$/.test(recordedTime)) {
    throw new ApiError(400, 'Enter a valid measurement date and time', 'INVALID_MEASUREMENT_TIME');
  }
  const measurementTime = new Date(`${recordedDate}T${recordedTime}:00+05:30`);
  const [y, m, d] = recordedDate.split('-').map(Number);
  const calendarCheck = new Date(Date.UTC(y, m - 1, d));
  if (!Number.isFinite(+measurementTime) ||
      calendarCheck.getUTCFullYear() !== y ||
      calendarCheck.getUTCMonth() + 1 !== m ||
      calendarCheck.getUTCDate() !== d) {
    throw new ApiError(400, 'Enter a valid measurement date and time', 'INVALID_MEASUREMENT_TIME');
  }
  return {
    id: randomUUID(), paramName: paramName.trim(), value: String(Number(value)),
    unit: typeof unit === 'string' ? unit.trim().slice(0, 32) : '',
    category: category === 'LAB_PARAMETERS' ? category : 'VITAL_SIGNS',
    date: recordedDate, time: recordedTime, timestamp: date || time ? +measurementTime : +now,
  };
}

function createSnapshotReadings(inputs) {
  const fields = { ...inputs };
  if (hasMeasurement(inputs.bp)) {
    const parts = typeof inputs.bp === 'string' ? inputs.bp.split('/') : [];
    if (parts.length !== 2 || !parts.every(hasMeasurement)) {
      throw new ApiError(400, 'Enter both blood pressure measurements separated by /', 'INVALID_BLOOD_PRESSURE');
    }
    [fields.systolic, fields.diastolic] = parts;
  }
  const now = new Date();
  return Object.entries(parameters).filter(([key]) => hasMeasurement(fields[key]))
    .map(([key, [paramName, unit]]) => createReading({
      paramName, unit, value: fields[key], category: key === 'sugar' ? 'LAB_PARAMETERS' : 'VITAL_SIGNS',
    }, now));
}

module.exports = { readPatientVitals, updatePatientReadings, createReading, createSnapshotReadings };
