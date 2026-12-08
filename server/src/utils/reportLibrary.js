const prisma = require('../db/prisma');
const {
  uploadFile,
  deleteStoredFile,
  protectedFileUrl,
  validStorageKey,
  storageReferences,
} = require('../integrations/storage');
const { ApiError } = require('./errors');

const SHAREABLE_APPOINTMENT_STATUSES = ['CONFIRMED', 'COMPLETED'];

function docsConfigKey(patientId) {
  return `patient_docs_${patientId}`;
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

function parseAppointmentIds(input) {
  if (!input) return [];
  if (Array.isArray(input)) {
    return [...new Set(input.filter((id) => typeof id === 'string' && id.trim()).map((id) => id.trim()))];
  }
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return [...new Set(parsed.filter((id) => typeof id === 'string' && id.trim()).map((id) => id.trim()))];
        }
      } catch {
        throw new ApiError(400, 'Invalid appointmentIds list', 'INVALID_APPOINTMENT');
      }
    }
    return [...new Set(trimmed.split(',').map((s) => s.trim()).filter(Boolean))];
  }
  throw new ApiError(400, 'Invalid appointmentIds', 'INVALID_APPOINTMENT');
}

async function updateDocumentVault(patientId, update) {
  const key = docsConfigKey(patientId);
  for (let attempt = 0; ; attempt += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      return await prisma.$transaction(
        async (tx) => {
          const row = await tx.config.findUnique({ where: { key } });
          const docs = await update(tx, Array.isArray(row?.value) ? row.value : []);
          await tx.config.upsert({ where: { key }, update: { value: docs }, create: { key, value: docs } });
          return docs;
        },
        { isolationLevel: 'Serializable' }
      );
    } catch (error) {
      if (!['P2034', 'P2002'].includes(error.code) || attempt >= 2) throw error;
    }
  }
}

function formatVisitSummary(appt) {
  return {
    id: appt.id,
    patientId: appt.patientId,
    doctorName: appt.doctor?.name || 'Doctor',
    speciality: appt.doctor?.speciality?.name || null,
    slotStart: appt.slot?.start || appt.createdAt,
    mode: appt.mode,
    status: appt.status,
  };
}

function shareDisplayFileName(report) {
  if (report.title && report.fileName && report.title !== report.fileName) {
    return `${report.title} (${report.fileName})`;
  }
  return report.title || report.fileName || 'Medical report';
}

function buildReportsForPatient(patient, vaultDocs, appointments) {
  const sharesByUrl = new Map();

  for (const appt of appointments) {
    for (const doc of appt.documents || []) {
      const canonicalUrl = protectedFileUrl(doc.fileUrl);
      if (!sharesByUrl.has(canonicalUrl)) sharesByUrl.set(canonicalUrl, []);
      sharesByUrl.get(canonicalUrl).push({
        appointmentId: appt.id,
        documentId: doc.id,
        doctorName: appt.doctor?.name || 'Doctor',
        speciality: appt.doctor?.speciality?.name || null,
        slotStart: appt.slot?.start || appt.createdAt,
        mode: appt.mode,
        status: appt.status,
        sharedAt: doc.uploadedAt || appt.createdAt,
        _rawDoc: doc,
      });
    }
  }

  const seenUrls = new Set();
  const reports = [];

  for (const raw of Array.isArray(vaultDocs) ? vaultDocs : []) {
    if (!raw || !raw.fileUrl) continue;
    const canonicalUrl = protectedFileUrl(raw.fileUrl);
    if (seenUrls.has(canonicalUrl)) continue;
    seenUrls.add(canonicalUrl);

    const sharedVisits = (sharesByUrl.get(canonicalUrl) || [])
      .map(({ _rawDoc, ...rest }) => rest)
      .sort((a, b) => new Date(b.slotStart || 0) - new Date(a.slotStart || 0));

    reports.push({
      id: raw.id,
      patientId: patient.id,
      patientName: patient.name,
      title: raw.title || raw.fileName || 'Medical report',
      fileName: raw.fileName || raw.title || 'report',
      category: raw.category || 'Lab Report',
      docDate: raw.docDate || (raw.uploadedAt ? String(raw.uploadedAt).slice(0, 10) : null),
      fileUrl: canonicalUrl,
      sizeBytes: raw.sizeBytes || 0,
      notes: raw.notes || '',
      uploadedAt: raw.uploadedAt || new Date().toISOString(),
      appointmentId: sharedVisits[0]?.appointmentId || raw.appointmentId || null,
      doctorName: sharedVisits[0]?.doctorName || raw.doctorName || null,
      source: raw.source || 'VAULT',
      sharedVisits,
      sharedVisitCount: sharedVisits.length,
    });
  }

  // Surface legacy appointment-only Document rows so they are also part of this patient's library
  for (const [canonicalUrl, entries] of sharesByUrl.entries()) {
    if (seenUrls.has(canonicalUrl)) continue;
    seenUrls.add(canonicalUrl);

    const first = entries[0];
    const sharedVisits = entries
      .map(({ _rawDoc, ...rest }) => rest)
      .sort((a, b) => new Date(b.slotStart || 0) - new Date(a.slotStart || 0));

    reports.push({
      id: first.documentId,
      patientId: patient.id,
      patientName: patient.name,
      title: first._rawDoc.fileName,
      fileName: first._rawDoc.fileName,
      category: 'Visit Attachment',
      docDate: first.sharedAt ? new Date(first.sharedAt).toISOString().slice(0, 10) : null,
      fileUrl: canonicalUrl,
      sizeBytes: first._rawDoc.sizeBytes || 0,
      notes: '',
      uploadedAt: first.sharedAt,
      appointmentId: first.appointmentId,
      doctorName: first.doctorName,
      source: 'SERVER',
      sharedVisits,
      sharedVisitCount: sharedVisits.length,
    });
  }

  return reports.sort((a, b) => new Date(b.uploadedAt || 0) - new Date(a.uploadedAt || 0));
}

async function listFamilyReports({ accountId, patientIdFilter = null }) {
  const allPatients = await prisma.patient.findMany({
    where: { accountId },
    orderBy: { createdAt: 'asc' },
    select: { id: true, name: true, dob: true, gender: true, city: true },
  });

  if (patientIdFilter && patientIdFilter !== 'all') {
    const owned = allPatients.find((p) => p.id === patientIdFilter);
    if (!owned) throw new ApiError(404, 'Patient profile not found', 'NOT_FOUND');
  }

  const targetPatients =
    patientIdFilter && patientIdFilter !== 'all'
      ? allPatients.filter((p) => p.id === patientIdFilter)
      : allPatients;

  if (!targetPatients.length) {
    return { reports: [], patients: [], visitsByPatient: {} };
  }

  const patientIds = allPatients.map((p) => p.id);
  const [configRows, appts] = await Promise.all([
    prisma.config.findMany({
      where: { key: { in: patientIds.map(docsConfigKey) } },
      select: { key: true, value: true },
    }),
    prisma.appointment.findMany({
      where: {
        patientId: { in: patientIds },
        status: { not: 'PENDING_PAYMENT' },
      },
      include: {
        documents: true,
        doctor: { include: { speciality: true } },
        slot: true,
      },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  const vaultByPatient = new Map(configRows.map((row) => [row.key, row.value]));
  const apptsByPatient = new Map(patientIds.map((id) => [id, []]));
  for (const appt of appts) {
    if (apptsByPatient.has(appt.patientId)) apptsByPatient.get(appt.patientId).push(appt);
  }

  const allReportsByPatient = new Map();
  const visitsByPatient = {};

  for (const patient of allPatients) {
    const pAppts = apptsByPatient.get(patient.id) || [];
    const pReports = buildReportsForPatient(patient, vaultByPatient.get(docsConfigKey(patient.id)), pAppts);
    allReportsByPatient.set(patient.id, pReports);
    visitsByPatient[patient.id] = pAppts
      .filter((a) => SHAREABLE_APPOINTMENT_STATUSES.includes(a.status))
      .sort((a, b) => new Date(b.slot?.start || b.createdAt) - new Date(a.slot?.start || a.createdAt))
      .map(formatVisitSummary);
  }

  const reports = targetPatients
    .flatMap((patient) => allReportsByPatient.get(patient.id) || [])
    .sort((a, b) => new Date(b.uploadedAt || 0) - new Date(a.uploadedAt || 0));

  const patientsSummary = allPatients.map((patient) => ({
    id: patient.id,
    name: patient.name,
    gender: patient.gender,
    city: patient.city,
    reportCount: (allReportsByPatient.get(patient.id) || []).length,
    shareableVisitCount: (visitsByPatient[patient.id] || []).length,
  }));

  return { reports, patients: patientsSummary, visitsByPatient };
}

async function resolveOwnedReport(accountId, reportId, preferredPatientId = null) {
  const patients = preferredPatientId
    ? await prisma.patient.findMany({ where: { id: preferredPatientId, accountId }, select: { id: true, name: true } })
    : await prisma.patient.findMany({ where: { accountId }, select: { id: true, name: true } });

  if (!patients.length) throw new ApiError(404, 'Report not found', 'NOT_FOUND');

  const keys = patients.map((p) => docsConfigKey(p.id));
  const rows = await prisma.config.findMany({ where: { key: { in: keys } }, select: { key: true, value: true } });

  for (const patient of patients) {
    const row = rows.find((r) => r.key === docsConfigKey(patient.id));
    const list = Array.isArray(row?.value) ? row.value : [];
    const match = list.find((doc) => doc && doc.id === reportId);
    if (match) {
      return { patient, report: match, fromVault: true };
    }
  }

  // Fallback: reportId may be a legacy Document row ID on one of this account's patients' appointments
  const doc = await prisma.document.findFirst({
    where: {
      id: reportId,
      appointment: {
        patientId: { in: patients.map((p) => p.id) },
      },
    },
    include: { appointment: { select: { patientId: true } } },
  });

  if (doc) {
    const patient = patients.find((p) => p.id === doc.appointment.patientId);
    if (patient) {
      return {
        patient,
        report: {
          id: doc.id,
          title: doc.fileName,
          fileName: doc.fileName,
          category: 'Visit Attachment',
          docDate: doc.uploadedAt ? new Date(doc.uploadedAt).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10),
          fileUrl: protectedFileUrl(doc.fileUrl),
          sizeBytes: doc.sizeBytes,
          notes: '',
          uploadedAt: doc.uploadedAt ? new Date(doc.uploadedAt).toISOString() : new Date().toISOString(),
          source: 'VAULT',
        },
        fromVault: false,
      };
    }
  }

  throw new ApiError(404, 'Report not found', 'NOT_FOUND');
}

async function validateShareTargetAppointments(accountId, ownerPatientId, appointmentIds) {
  if (!appointmentIds.length) return [];

  const found = await prisma.appointment.findMany({
    where: { id: { in: appointmentIds } },
    select: {
      id: true,
      patientId: true,
      status: true,
      mode: true,
      createdAt: true,
      patient: { select: { accountId: true } },
      doctor: { select: { name: true, speciality: { select: { name: true } } } },
      slot: { select: { start: true } },
    },
  });

  const byId = new Map(found.map((a) => [a.id, a]));
  const validated = [];

  for (const id of appointmentIds) {
    const appt = byId.get(id);
    if (!appt || appt.patient?.accountId !== accountId) {
      throw new ApiError(404, 'Appointment not found for this patient', 'NOT_FOUND');
    }
    if (appt.patientId !== ownerPatientId) {
      throw new ApiError(
        403,
        'A report belongs to one family member and can only be shared with that patient’s own visits',
        'CROSS_PATIENT_SHARE'
      );
    }
    if (!SHAREABLE_APPOINTMENT_STATUSES.includes(appt.status)) {
      throw new ApiError(
        400,
        'Reports can only be shared with confirmed or completed visits',
        'INVALID_APPOINTMENT_STATUS'
      );
    }
    validated.push(appt);
  }

  return validated;
}

async function uploadLibraryReport({
  accountId,
  patientId,
  file,
  title,
  category,
  docDate,
  notes,
  appointmentIds = [],
}) {
  if (!file) throw new ApiError(400, 'file is required', 'MISSING_FILE');

  const patient = await prisma.patient.findUnique({
    where: { id: patientId },
    select: { id: true, name: true, accountId: true },
  });
  if (!patient || patient.accountId !== accountId) {
    throw new ApiError(404, 'Patient profile not found', 'NOT_FOUND');
  }

  const targetIds = parseAppointmentIds(appointmentIds);
  const validatedAppts = await validateShareTargetAppointments(accountId, patient.id, targetIds);

  const { url, key: uploadedKey } = await uploadFile({
    buffer: file.buffer,
    originalName: file.originalname,
    mimeType: file.mimetype,
  });

  const cleanTitle = typeof title === 'string' && title.trim() ? title.trim().slice(0, 160) : file.originalname;
  const cleanCategory = typeof category === 'string' && category.trim() ? category.trim().slice(0, 80) : 'Lab Report';
  const cleanDate =
    typeof docDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(docDate.trim())
      ? docDate.trim()
      : new Date().toISOString().slice(0, 10);
  const cleanNotes = typeof notes === 'string' ? notes.trim().slice(0, 500) : '';

  const newDoc = {
    id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    patientId: patient.id,
    title: cleanTitle,
    fileName: file.originalname,
    category: cleanCategory,
    docDate: cleanDate,
    appointmentId: validatedAppts[0]?.id || null,
    doctorName: validatedAppts[0]?.doctor?.name || null,
    fileUrl: url,
    sizeBytes: file.size,
    notes: cleanNotes,
    uploadedAt: new Date().toISOString(),
    source: 'VAULT',
  };

  const createdShares = [];
  try {
    await updateDocumentVault(patient.id, async (tx, docs) => {
      for (const appt of validatedAppts) {
        // eslint-disable-next-line no-await-in-loop
        const created = await tx.document.create({
          data: {
            appointmentId: appt.id,
            fileUrl: url,
            fileName: shareDisplayFileName(newDoc),
            sizeBytes: file.size,
          },
        });
        createdShares.push({
          appointmentId: appt.id,
          documentId: created.id,
          doctorName: appt.doctor?.name || 'Doctor',
          speciality: appt.doctor?.speciality?.name || null,
          slotStart: appt.slot?.start || appt.createdAt,
          mode: appt.mode,
          status: appt.status,
          sharedAt: created.uploadedAt || newDoc.uploadedAt,
        });
      }
      return [newDoc, ...docs];
    });
  } catch (err) {
    await deleteStoredFile(uploadedKey).catch(() => {});
    throw err;
  }

  return {
    ...newDoc,
    patientName: patient.name,
    fileUrl: protectedFileUrl(url),
    sharedVisits: createdShares,
    sharedVisitCount: createdShares.length,
  };
}

async function ensureInPatientLibrary(patientId, { fileUrl, fileName, sizeBytes, uploadedAt, category = 'Visit Attachment', title }) {
  const canonicalUrl = protectedFileUrl(fileUrl);
  await updateDocumentVault(patientId, async (_tx, docs) => {
    if (docs.some((d) => protectedFileUrl(d?.fileUrl) === canonicalUrl)) return docs;
    const entry = {
      id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      patientId,
      title: title || fileName,
      fileName,
      category,
      docDate: uploadedAt ? new Date(uploadedAt).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10),
      fileUrl: canonicalUrl,
      sizeBytes: sizeBytes || 0,
      notes: '',
      uploadedAt: uploadedAt ? new Date(uploadedAt).toISOString() : new Date().toISOString(),
      source: 'VAULT',
    };
    return [entry, ...docs];
  });
}

async function setReportShares({ accountId, reportId, appointmentIds, preferredPatientId = null }) {
  const { patient, report } = await resolveOwnedReport(accountId, reportId, preferredPatientId);
  const targetIds = parseAppointmentIds(appointmentIds);
  const validatedTargets = await validateShareTargetAppointments(accountId, patient.id, targetIds);
  const targetIdSet = new Set(validatedTargets.map((a) => a.id));
  const refs = documentReferences(report.fileUrl);
  const canonicalUrl = protectedFileUrl(report.fileUrl);

  await updateDocumentVault(patient.id, async (tx, docs) => {
    const existingShares = await tx.document.findMany({
      where: {
        appointment: { patientId: patient.id },
        fileUrl: { in: refs },
      },
      select: { id: true, appointmentId: true },
    });

    const existingByAppt = new Map(existingShares.map((s) => [s.appointmentId, s]));

    // Remove shares for visits no longer selected
    const idsToDelete = existingShares
      .filter((s) => !targetIdSet.has(s.appointmentId))
      .map((s) => s.id);
    if (idsToDelete.length) {
      await tx.document.deleteMany({ where: { id: { in: idsToDelete } } });
    }

    // Add shares for newly selected visits
    for (const appt of validatedTargets) {
      if (!existingByAppt.has(appt.id)) {
        // eslint-disable-next-line no-await-in-loop
        await tx.document.create({
          data: {
            appointmentId: appt.id,
            fileUrl: canonicalUrl,
            fileName: shareDisplayFileName(report),
            sizeBytes: report.sizeBytes || 0,
          },
        });
      }
    }

    // Ensure the report is persisted in the patient's canonical library (auto-promoting legacy visit uploads)
    const alreadyInVault = docs.some((d) => d.id === report.id || protectedFileUrl(d.fileUrl) === canonicalUrl);
    if (alreadyInVault) return docs;
    return [
      {
        ...report,
        patientId: patient.id,
        fileUrl: canonicalUrl,
        source: 'VAULT',
      },
      ...docs,
    ];
  });

  const { reports } = await listFamilyReports({ accountId, patientIdFilter: patient.id });
  return reports.find((r) => r.id === report.id || protectedFileUrl(r.fileUrl) === canonicalUrl) || null;
}

async function shareReportToVisit({ accountId, reportId, appointmentId, preferredPatientId = null }) {
  const { patient, report } = await resolveOwnedReport(accountId, reportId, preferredPatientId);
  const [appt] = await validateShareTargetAppointments(accountId, patient.id, [appointmentId]);
  const refs = documentReferences(report.fileUrl);
  const canonicalUrl = protectedFileUrl(report.fileUrl);

  let attachedDoc = null;
  await updateDocumentVault(patient.id, async (tx, docs) => {
    const existing = await tx.document.findFirst({
      where: { appointmentId: appt.id, fileUrl: { in: refs } },
    });
    if (existing) {
      attachedDoc = existing;
    } else {
      attachedDoc = await tx.document.create({
        data: {
          appointmentId: appt.id,
          fileUrl: canonicalUrl,
          fileName: shareDisplayFileName(report),
          sizeBytes: report.sizeBytes || 0,
        },
      });
    }

    const alreadyInVault = docs.some((d) => d.id === report.id || protectedFileUrl(d.fileUrl) === canonicalUrl);
    if (alreadyInVault) return docs;
    return [{ ...report, patientId: patient.id, fileUrl: canonicalUrl, source: 'VAULT' }, ...docs];
  });

  return {
    document: attachedDoc ? { ...attachedDoc, fileUrl: protectedFileUrl(attachedDoc.fileUrl) } : null,
    patientId: patient.id,
  };
}

async function unshareReportFromVisit({ accountId, reportId, appointmentId, preferredPatientId = null }) {
  const { patient, report } = await resolveOwnedReport(accountId, reportId, preferredPatientId);
  const appt = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    select: { id: true, patientId: true, patient: { select: { accountId: true } } },
  });
  if (!appt || appt.patient?.accountId !== accountId) {
    throw new ApiError(404, 'Appointment not found', 'NOT_FOUND');
  }
  if (appt.patientId !== patient.id) {
    throw new ApiError(403, 'This visit does not belong to the report owner', 'CROSS_PATIENT_SHARE');
  }

  const refs = documentReferences(report.fileUrl);
  const canonicalUrl = protectedFileUrl(report.fileUrl);

  await updateDocumentVault(patient.id, async (tx, docs) => {
    await tx.document.deleteMany({
      where: { appointmentId: appt.id, fileUrl: { in: refs } },
    });
    // Auto-promote into the library before unsharing so unsharing never loses the patient's file
    const alreadyInVault = docs.some((d) => d.id === report.id || protectedFileUrl(d.fileUrl) === canonicalUrl);
    if (alreadyInVault) return docs;
    return [{ ...report, patientId: patient.id, fileUrl: canonicalUrl, source: 'VAULT' }, ...docs];
  });

  const { reports } = await listFamilyReports({ accountId, patientIdFilter: patient.id });
  return reports.find((r) => r.id === report.id || protectedFileUrl(r.fileUrl) === canonicalUrl) || null;
}

async function unshareAppointmentDocument({ accountId, activePatientId, appointmentId, documentId }) {
  const appt = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    select: { id: true, patientId: true, patient: { select: { accountId: true } } },
  });
  if (!appt || appt.patient?.accountId !== accountId || appt.patientId !== activePatientId) {
    throw new ApiError(403, 'You can only update reports on the active patient’s own appointment', 'FORBIDDEN');
  }

  const doc = await prisma.document.findFirst({
    where: { id: documentId, appointmentId: appt.id },
  });
  if (!doc) throw new ApiError(404, 'Document not found on this appointment', 'NOT_FOUND');

  const canonicalUrl = protectedFileUrl(doc.fileUrl);
  await updateDocumentVault(appt.patientId, async (tx, docs) => {
    await tx.document.deleteMany({
      where: { id: doc.id, appointmentId: appt.id },
    });
    const alreadyInVault = docs.some((d) => protectedFileUrl(d?.fileUrl) === canonicalUrl);
    if (alreadyInVault) return docs;
    return [
      {
        id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        patientId: appt.patientId,
        title: doc.fileName,
        fileName: doc.fileName,
        category: 'Visit Attachment',
        docDate: doc.uploadedAt ? new Date(doc.uploadedAt).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10),
        fileUrl: canonicalUrl,
        sizeBytes: doc.sizeBytes || 0,
        notes: '',
        uploadedAt: doc.uploadedAt ? new Date(doc.uploadedAt).toISOString() : new Date().toISOString(),
        source: 'VAULT',
      },
      ...docs,
    ];
  });

  return { ok: true, appointmentId: appt.id, documentId: doc.id };
}

async function deleteLibraryReport({ accountId, reportId, preferredPatientId = null }) {
  const { patient, report } = await resolveOwnedReport(accountId, reportId, preferredPatientId);
  const refs = documentReferences(report.fileUrl);
  const canonicalUrl = protectedFileUrl(report.fileUrl);

  await updateDocumentVault(patient.id, async (tx, docs) => {
    await tx.document.deleteMany({
      where: { appointment: { patientId: patient.id }, fileUrl: { in: refs } },
    });
    return docs.filter((doc) => doc.id !== reportId && protectedFileUrl(doc.fileUrl) !== canonicalUrl);
  });

  // Only delete underlying storage object if no remaining Document or Query references it
  if (typeof canonicalUrl === 'string' && canonicalUrl.startsWith('/uploads/')) {
    try {
      const stillReferenced = await prisma.document.findFirst({
        where: { fileUrl: { in: refs } },
        select: { id: true },
      });
      if (!stillReferenced) {
        const key = decodeURIComponent(canonicalUrl.slice('/uploads/'.length));
        if (validStorageKey(key)) await deleteStoredFile(key);
      }
    } catch {
      // non-fatal cleanup
    }
  }

  return { ok: true, patientId: patient.id };
}

module.exports = {
  SHAREABLE_APPOINTMENT_STATUSES,
  docsConfigKey,
  documentReferences,
  parseAppointmentIds,
  updateDocumentVault,
  listFamilyReports,
  resolveOwnedReport,
  uploadLibraryReport,
  ensureInPatientLibrary,
  setReportShares,
  shareReportToVisit,
  unshareReportFromVisit,
  unshareAppointmentDocument,
  deleteLibraryReport,
};
