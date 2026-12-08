const express = require('express');
const multer = require('multer');
const prisma = require('../db/prisma');
const env = require('../config/env');
const { requireAuth, requireRole } = require('../middleware/auth');
const { requireActivePatient } = require('../middleware/activePatient');
const { uploadFile, deleteStoredFile, protectedFileUrl, validStorageKey, storageReferences } = require('../integrations/storage');
const { audit } = require('../utils/audit');
const { ApiError } = require('../utils/errors');
const { computeAge } = require('../utils/age');
const { serialize } = require('./appointments');
const { readPatientVitals, updatePatientReadings, createReading, createSnapshotReadings } = require('../utils/patientVitals');
const { broadcastPatientVitalsChange } = require('../realtime/io');
const {
  listFamilyReports,
  uploadLibraryReport,
  setReportShares,
  shareReportToVisit,
  unshareReportFromVisit,
  deleteLibraryReport,
  parseAppointmentIds,
} = require('../utils/reportLibrary');

const router = express.Router();
router.use(requireAuth, requireRole('PATIENT'));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: env.rules.maxUploadBytes } });

const DETAIL_INCLUDE = {
  doctor: { include: { speciality: true } },
  slot: true,
  patient: true,
  payment: { include: { promo: true } },
  documents: true,
  report: true,
  prescription: true,
};

router.get('/visits/:id', requireActivePatient, async (req, res, next) => {
  try {
    const visit = await prisma.appointment.findFirst({
      where: { id: req.params.id, patientId: req.activePatient.id },
      include: DETAIL_INCLUDE,
    });
    if (!visit) throw new ApiError(404, 'Visit record not found for this patient', 'VISIT_NOT_FOUND');
    await audit(req.account.id, 'RECORD_ACCESSED', { appointmentId: visit.id });
    res.set('Cache-Control', 'private, no-store').json({ appointment: serialize(visit) });
  } catch (error) {
    next(error);
  }
});

function configKey(type, patientId) {
  return `patient_${type}_${patientId}`;
}

async function getPatientJson(type, patientId, defaultVal) {
  if (!patientId) return defaultVal;
  const row = await prisma.config.findUnique({ where: { key: configKey(type, patientId) } });
  return row && row.value !== undefined && row.value !== null ? row.value : defaultVal;
}

async function setPatientJson(type, patientId, value) {
  if (!patientId) return value;
  const key = configKey(type, patientId);
  const row = await prisma.config.upsert({
    where: { key },
    update: { value },
    create: { key, value },
  });
  return row.value;
}

async function updateDocumentVault(patientId, update) {
  const key = configKey('docs', patientId);
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await prisma.$transaction(async (tx) => {
        const row = await tx.config.findUnique({ where: { key } });
        const docs = await update(tx, Array.isArray(row?.value) ? row.value : []);
        await tx.config.upsert({ where: { key }, update: { value: docs }, create: { key, value: docs } });
      }, { isolationLevel: 'Serializable' });
    } catch (error) {
      if (!['P2034', 'P2002'].includes(error.code) || attempt >= 2) throw error;
    }
  }
}

function documentReferences(url) {
  const canonical = protectedFileUrl(url);
  if (typeof canonical !== 'string' || !canonical.startsWith('/uploads/')) return [url];
  try {
    const key = decodeURIComponent(canonical.slice('/uploads/'.length));
    return validStorageKey(key) ? storageReferences(key) : [url];
  } catch {
    return [url];
  }
}

// ---------------------------------------------------------------------
// 1. Unified Patient Dashboard Overview
// ---------------------------------------------------------------------
router.get('/dashboard', requireActivePatient, async (req, res, next) => {
  try {
    const patient = req.activePatient;
    const now = new Date();

    const [allAppts, doctorsCount, specialities, queries, tickets, extra, vitalsSnapshot, standaloneDocs] = await Promise.all([
      prisma.appointment.findMany({
        where: {
          patientId: patient.id,
          status: { not: 'PENDING_PAYMENT' },
        },
        include: DETAIL_INCLUDE,
        orderBy: { slot: { start: 'desc' } },
      }),
      prisma.doctor.count({ where: { active: true } }),
      prisma.speciality.findMany({ orderBy: { name: 'asc' } }),
      prisma.query.findMany({
        where: { patientId: patient.id },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      prisma.ticket.findMany({
        where: { accountId: req.account.id },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
      getPatientJson('extra', patient.id, {
        bloodGroup: 'O+',
        relationship: 'Self',
        emergencyName: '',
        emergencyPhone: '',
        allergies: '',
        medicalHistory: '',
      }),
      readPatientVitals(patient.id).then(({ snapshot }) => snapshot),
      getPatientJson('docs', patient.id, []),
    ]);

    const serializedAppts = allAppts.map(serialize);
    const twoHoursAgo = new Date(now.getTime() - 2 * 60 * 60 * 1000);

    const upcoming = serializedAppts
      .filter((a) => a.status === 'CONFIRMED' && new Date(a.slot?.start || a.createdAt) >= twoHoursAgo)
      .sort((a, b) => {
        const nowMs = now.getTime();
        const aStart = new Date(a.slot?.start || a.createdAt).getTime();
        const bStart = new Date(b.slot?.start || b.createdAt).getTime();
        const aInWindow = aStart >= nowMs - 30 * 60 * 1000 && aStart <= nowMs + 60 * 60 * 1000;
        const bInWindow = bStart >= nowMs - 30 * 60 * 1000 && bStart <= nowMs + 60 * 60 * 1000;
        if (aInWindow && !bInWindow) return -1;
        if (!aInWindow && bInWindow) return 1;
        return Math.abs(aStart - nowMs) - Math.abs(bStart - nowMs);
      });

    const past = serializedAppts.filter((a) => !upcoming.some((u) => u.id === a.id));
    const prescriptions = serializedAppts.filter((a) => !!a.prescription);
    const apptDocs = serializedAppts.flatMap((a) =>
      (a.documents || []).map((d) => ({
        id: d.id,
        title: d.fileName,
        fileName: d.fileName,
        category: 'Appointment Document',
        fileUrl: protectedFileUrl(d.fileUrl),
        sizeBytes: d.sizeBytes,
        uploadedAt: d.uploadedAt || a.createdAt,
        appointmentId: a.id,
        doctorName: a.doctor?.name || null,
        source: 'APPOINTMENT',
      }))
    );

    const vaultDocs = Array.isArray(standaloneDocs) ? standaloneDocs : [];
    const vaultUrls = new Set(vaultDocs.map((doc) => protectedFileUrl(doc.fileUrl)));
    const combinedDocs = [...vaultDocs, ...apptDocs.filter((doc) => !vaultUrls.has(protectedFileUrl(doc.fileUrl)))]
      .sort((a, b) => new Date(b.uploadedAt || 0) - new Date(a.uploadedAt || 0));

    res.json({
      patient: {
        ...patient,
        age: computeAge(patient.dob),
        extra,
      },
      stats: {
        totalAppointments: serializedAppts.length,
        upcomingCount: upcoming.length,
        completedCount: serializedAppts.filter((a) => a.status === 'COMPLETED').length,
        prescriptionsCount: prescriptions.length,
        documentsCount: combinedDocs.length,
        queriesCount: queries.length,
        openTicketsCount: tickets.filter((t) => t.status === 'OPEN').length,
        doctorsCount,
      },
      nextAppointment: upcoming[0] || null,
      upcomingAppointments: upcoming,
      pastAppointments: past.slice(0, 10),
      recentPrescriptions: prescriptions.slice(0, 6),
      recentDocuments: combinedDocs.slice(0, 6)
        .map((doc) => ({ ...doc, fileUrl: protectedFileUrl(doc.fileUrl) })),
      recentQueries: queries,
      recentTickets: tickets,
      specialities,
      vitals: vitalsSnapshot,
    });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------
// 2. Extended Clinical & Emergency Profile (Backend Persisted)
// ---------------------------------------------------------------------
router.get('/profile-extra/:patientId?', async (req, res, next) => {
  try {
    const targetId = req.params.patientId || req.account.activePatientId;
    if (!targetId) return res.json({ extra: {} });
    const owned = await prisma.patient.findUnique({ where: { id: targetId } });
    if (!owned || owned.accountId !== req.account.id) {
      throw new ApiError(404, 'Patient not found', 'NOT_FOUND');
    }
    const extra = await getPatientJson('extra', targetId, {
      bloodGroup: 'O+',
      relationship: 'Self',
      emergencyName: '',
      emergencyPhone: '',
      allergies: '',
      medicalHistory: '',
    });
    res.json({ extra });
  } catch (err) {
    next(err);
  }
});

const ALLOWED_EXTRA_FIELDS = [
  'bloodGroup',
  'relationship',
  'emergencyName',
  'emergencyPhone',
  'allergies',
  'medicalHistory',
  'chronicConditions',
  'currentMedications',
  'height',
  'weight',
  'notes',
];

router.put('/profile-extra/:patientId?', async (req, res, next) => {
  try {
    const targetId = req.params.patientId || req.account.activePatientId;
    if (!targetId) throw new ApiError(400, 'patientId is required', 'MISSING_PATIENT');
    const owned = await prisma.patient.findUnique({ where: { id: targetId } });
    if (!owned || owned.accountId !== req.account.id) {
      throw new ApiError(404, 'Patient not found', 'NOT_FOUND');
    }
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const patch = {};
    for (const field of ALLOWED_EXTRA_FIELDS) {
      if (body[field] !== undefined) {
        if (body[field] !== null && typeof body[field] !== 'string' && typeof body[field] !== 'number') {
          throw new ApiError(400, `Invalid value for ${field}`, 'INVALID_FIELD');
        }
        patch[field] = body[field] === null ? '' : String(body[field]).trim().slice(0, 1000);
      }
    }

    const key = configKey('extra', targetId);
    let updated;
    for (let attempt = 0; ; attempt += 1) {
      try {
        // eslint-disable-next-line no-await-in-loop
        updated = await prisma.$transaction(async (tx) => {
          const row = await tx.config.findUnique({ where: { key } });
          const current = row && row.value && typeof row.value === 'object' ? row.value : {};
          const nextValue = { ...current, ...patch, updatedAt: new Date().toISOString() };
          await tx.config.upsert({ where: { key }, update: { value: nextValue }, create: { key, value: nextValue } });
          return nextValue;
        }, { isolationLevel: 'Serializable' });
        break;
      } catch (error) {
        if (!['P2034', 'P2002'].includes(error.code) || attempt >= 2) throw error;
      }
    }
    await audit(req.account.id, 'PATIENT_CLINICAL_PROFILE_UPDATED', { patientId: targetId });
    res.json({ extra: updated });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------
// 3. Health Monitoring & Vitals Telemetry (Backend Persisted)
// ---------------------------------------------------------------------
router.get('/vitals', requireActivePatient, async (req, res, next) => {
  try {
    res.set('Cache-Control', 'private, no-store');
    res.json(await readPatientVitals(req.activePatient.id));
  } catch (err) {
    next(err);
  }
});

router.put('/vitals/snapshot', requireActivePatient, async (req, res, next) => {
  try {
    const patientId = req.activePatient.id;
    const measurements = createSnapshotReadings(req.body || {});
    if (!measurements.length) throw new ApiError(400, 'Enter at least one measurement', 'MISSING_MEASUREMENTS');
    const { snapshot } = await updatePatientReadings(patientId, (readings) => [...measurements, ...readings]);
    broadcastPatientVitalsChange(patientId);
    res.json({ snapshot });
  } catch (err) {
    next(err);
  }
});

router.post('/vitals/readings', requireActivePatient, async (req, res, next) => {
  try {
    const patientId = req.activePatient.id;
    const reading = createReading(req.body || {});
    const result = await updatePatientReadings(patientId, (readings) => [reading, ...readings]);
    broadcastPatientVitalsChange(patientId);
    res.status(201).json({ reading, ...result });
  } catch (err) {
    next(err);
  }
});

router.delete('/vitals/readings/:readingId', requireActivePatient, async (req, res, next) => {
  try {
    const patientId = req.activePatient.id;
    const result = await updatePatientReadings(patientId, (readings) => {
      if (!readings.some((reading) => reading.id === req.params.readingId)) {
        throw new ApiError(404, 'Measurement not found', 'NOT_FOUND');
      }
      return readings.filter((reading) => reading.id !== req.params.readingId);
    });
    broadcastPatientVitalsChange(patientId);
    res.json({ ok: true, ...result });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------
// 4. Standalone & Appointment Medical Documents Vault (Backend Persisted)
// ---------------------------------------------------------------------
router.get('/documents', requireActivePatient, async (req, res, next) => {
  try {
    const patientId = req.activePatient.id;
    const [standaloneDocs, appts] = await Promise.all([
      getPatientJson('docs', patientId, []),
      prisma.appointment.findMany({
        where: { patientId },
        include: { documents: true, doctor: true },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const apptDocs = [];
    appts.forEach((a) => {
      (a.documents || []).forEach((d) => {
        apptDocs.push({
          id: d.id,
          title: d.fileName,
          fileName: d.fileName,
          category: 'Appointment Document',
          fileUrl: protectedFileUrl(d.fileUrl),
          sizeBytes: d.sizeBytes,
          uploadedAt: d.uploadedAt || a.createdAt,
          appointmentId: a.id,
          doctorName: a.doctor?.name || null,
          source: 'SERVER',
        });
      });
    });

    const vaultDocs = Array.isArray(standaloneDocs) ? standaloneDocs : [];
    const vaultUrls = new Set(vaultDocs.map((doc) => protectedFileUrl(doc.fileUrl)));
    const combined = [...vaultDocs, ...apptDocs.filter((doc) => !vaultUrls.has(protectedFileUrl(doc.fileUrl)))]
      .sort((a, b) => new Date(b.uploadedAt || 0) - new Date(a.uploadedAt || 0));

    res.json({ documents: combined.map((doc) => ({ ...doc, fileUrl: protectedFileUrl(doc.fileUrl) })) });
  } catch (err) {
    next(err);
  }
});

router.post('/documents', requireActivePatient, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) throw new ApiError(400, 'file is required', 'MISSING_FILE');
    const patientId = req.activePatient.id;
    const { title, category, docDate, appointmentId, notes } = req.body || {};
    const attachedId = appointmentId || null;
    let doctorName = null;
    if (attachedId) {
      if (typeof attachedId !== 'string') throw new ApiError(400, 'Invalid appointment', 'INVALID_APPOINTMENT');
      const appointment = await prisma.appointment.findFirst({
        where: { id: attachedId, patientId },
        select: { status: true, doctor: { select: { name: true } } },
      });
      if (!appointment) throw new ApiError(404, 'Appointment not found for this patient', 'NOT_FOUND');
      if (['CANCELLED', 'PENDING_PAYMENT'].includes(appointment.status)) {
        throw new ApiError(400, 'Documents can only be attached to confirmed or completed appointments', 'INVALID_APPOINTMENT_STATUS');
      }
      doctorName = appointment.doctor?.name || null;
    }

    const { url, key: uploadedKey } = await uploadFile({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
    });

    const newDoc = {
      id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: title || req.file.originalname,
      fileName: req.file.originalname,
      category: category || 'Lab Report',
      docDate: docDate || new Date().toISOString().slice(0, 10),
      appointmentId: attachedId,
      doctorName,
      fileUrl: url,
      sizeBytes: req.file.size,
      notes: notes || '',
      uploadedAt: new Date().toISOString(),
      source: 'VAULT',
    };

    try {
      await updateDocumentVault(patientId, async (tx, docs) => {
        if (attachedId) {
          const appointment = await tx.appointment.findFirst({
            where: { id: attachedId, patientId },
            select: { id: true },
          });
          if (!appointment) throw new ApiError(404, 'Appointment not found for this patient', 'NOT_FOUND');
          await tx.document.create({
            data: {
              appointmentId: attachedId,
              fileUrl: url,
              fileName: title ? `${title} (${req.file.originalname})` : req.file.originalname,
              sizeBytes: req.file.size,
            },
          });
        }
        return [newDoc, ...docs];
      });
    } catch (vaultErr) {
      await deleteStoredFile(uploadedKey).catch(() => {});
      throw vaultErr;
    }

    await audit(req.account.id, 'PATIENT_VAULT_DOCUMENT_UPLOADED', {
      patientId,
      documentId: newDoc.id,
      fileName: newDoc.fileName,
    });

    res.status(201).json({ document: newDoc });
  } catch (err) {
    next(err);
  }
});

router.delete('/documents/:docId', requireActivePatient, async (req, res, next) => {
  try {
    const patientId = req.activePatient.id;
    const docId = req.params.docId;
    let removedFileUrl = null;

    await updateDocumentVault(patientId, async (tx, docs) => {
      const vaultDoc = docs.find((doc) => doc.id === docId);
      const stored = vaultDoc || await tx.document.findFirst({
        where: { id: docId, appointment: { patientId } },
        select: { fileUrl: true },
      });
      if (!stored) throw new ApiError(404, 'Document not found', 'NOT_FOUND');
      removedFileUrl = stored.fileUrl;
      await tx.document.deleteMany({
        where: { appointment: { patientId }, fileUrl: { in: documentReferences(stored.fileUrl) } },
      });
      const fileUrl = protectedFileUrl(stored.fileUrl);
      return docs.filter((doc) => doc.id !== docId && protectedFileUrl(doc.fileUrl) !== fileUrl);
    });

    const canonical = protectedFileUrl(removedFileUrl);
    if (typeof canonical === 'string' && canonical.startsWith('/uploads/')) {
      try {
        const key = decodeURIComponent(canonical.slice('/uploads/'.length));
        if (validStorageKey(key)) await deleteStoredFile(key);
      } catch {
        // non-fatal cleanup
      }
    }

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------
// 4b. Family Report Library with Visit-Specific Sharing
//     Each report belongs to one patient profile on the account and can
//     be selectively shared (or unshared) across multiple visits of that
//     same patient without re-uploading.
// ---------------------------------------------------------------------
router.get('/reports', async (req, res, next) => {
  try {
    const requestedPatientId = req.query.patientId ? String(req.query.patientId) : 'all';
    const data = await listFamilyReports({
      accountId: req.account.id,
      patientIdFilter: requestedPatientId,
    });
    res.set('Cache-Control', 'private, no-store').json(data);
  } catch (err) {
    next(err);
  }
});

router.post('/reports', upload.single('file'), async (req, res, next) => {
  try {
    const body = req.body || {};
    const targetPatientId =
      typeof body.patientId === 'string' && body.patientId.trim()
        ? body.patientId.trim()
        : req.account.activePatientId;
    if (!targetPatientId) {
      throw new ApiError(400, 'Select a patient profile before uploading a report', 'NO_ACTIVE_PATIENT');
    }

    const appointmentIds = body.appointmentIds !== undefined
      ? parseAppointmentIds(body.appointmentIds)
      : body.appointmentId
      ? parseAppointmentIds(body.appointmentId)
      : [];

    const report = await uploadLibraryReport({
      accountId: req.account.id,
      patientId: targetPatientId,
      file: req.file,
      title: body.title,
      category: body.category,
      docDate: body.docDate,
      notes: body.notes,
      appointmentIds,
    });

    await audit(req.account.id, 'FAMILY_REPORT_UPLOADED', {
      patientId: report.patientId,
      reportId: report.id,
      sharedVisitCount: report.sharedVisitCount,
    });

    res.status(201).json({ report });
  } catch (err) {
    next(err);
  }
});

router.put('/reports/:reportId/shares', async (req, res, next) => {
  try {
    const body = req.body || {};
    if (!Array.isArray(body.appointmentIds)) {
      throw new ApiError(400, 'appointmentIds must be an array of visit IDs', 'INVALID_APPOINTMENT');
    }

    const report = await setReportShares({
      accountId: req.account.id,
      reportId: req.params.reportId,
      appointmentIds: body.appointmentIds,
      preferredPatientId: typeof body.patientId === 'string' && body.patientId.trim() ? body.patientId.trim() : null,
    });

    await audit(req.account.id, 'FAMILY_REPORT_SHARES_UPDATED', {
      reportId: req.params.reportId,
      patientId: report?.patientId,
      sharedVisitCount: report?.sharedVisitCount ?? 0,
    });

    res.json({ report });
  } catch (err) {
    next(err);
  }
});

router.post('/reports/:reportId/shares', async (req, res, next) => {
  try {
    const { appointmentId, patientId } = req.body || {};
    if (typeof appointmentId !== 'string' || !appointmentId.trim()) {
      throw new ApiError(400, 'appointmentId is required', 'MISSING_APPOINTMENT');
    }

    const { document, patientId: ownerPatientId } = await shareReportToVisit({
      accountId: req.account.id,
      reportId: req.params.reportId,
      appointmentId: appointmentId.trim(),
      preferredPatientId: typeof patientId === 'string' && patientId.trim() ? patientId.trim() : null,
    });

    await audit(req.account.id, 'FAMILY_REPORT_SHARED_TO_VISIT', {
      reportId: req.params.reportId,
      patientId: ownerPatientId,
      appointmentId: appointmentId.trim(),
    });

    res.status(201).json({ document });
  } catch (err) {
    next(err);
  }
});

router.delete('/reports/:reportId/shares/:appointmentId', async (req, res, next) => {
  try {
    const report = await unshareReportFromVisit({
      accountId: req.account.id,
      reportId: req.params.reportId,
      appointmentId: req.params.appointmentId,
    });

    await audit(req.account.id, 'FAMILY_REPORT_UNSHARED_FROM_VISIT', {
      reportId: req.params.reportId,
      patientId: report?.patientId,
      appointmentId: req.params.appointmentId,
    });

    res.json({ ok: true, report });
  } catch (err) {
    next(err);
  }
});

router.delete('/reports/:reportId', async (req, res, next) => {
  try {
    const result = await deleteLibraryReport({
      accountId: req.account.id,
      reportId: req.params.reportId,
    });

    await audit(req.account.id, 'FAMILY_REPORT_DELETED', {
      reportId: req.params.reportId,
      patientId: result.patientId,
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------
// 5. Dedicated Prescriptions List for Active Patient
// ---------------------------------------------------------------------
router.get('/prescriptions', requireActivePatient, async (req, res, next) => {
  try {
    const appts = await prisma.appointment.findMany({
      where: {
        patientId: req.activePatient.id,
        prescription: { isNot: null },
      },
      include: DETAIL_INCLUDE,
      orderBy: { slot: { start: 'desc' } },
    });
    res.json({ prescriptions: appts.map(serialize) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
