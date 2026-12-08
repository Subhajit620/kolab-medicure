const express = require('express');
const prisma = require('../db/prisma');
const { requireAuth } = require('../middleware/auth');
const { validStorageKey, storageReferences, sendStoredFile } = require('../integrations/storage');
const { ApiError } = require('../utils/errors');

const router = express.Router();

async function mayReadFile(account, references) {
  const appointment = account.role === 'PATIENT' ? { patient: { accountId: account.id } }
    : account.role === 'DOCTOR' ? { doctor: { accountId: account.id } } : undefined;
  if (appointment || account.role === 'ADMIN') {
    const document = await prisma.document.findFirst({
      where: { fileUrl: { in: references }, appointment },
      select: { id: true },
    });
    if (document) return true;

    if (typeof prisma.report?.findFirst === 'function') {
      const report = await prisma.report.findFirst({
        where: { fileUrl: { in: references }, appointment },
        select: { id: true },
      });
      if (report) return true;
    }

    if (typeof prisma.prescription?.findFirst === 'function') {
      const prescription = await prisma.prescription.findFirst({
        where: { fileUrl: { in: references }, appointment },
        select: { id: true },
      });
      if (prescription) return true;
    }
  }

  // Doctor profile photos are visible to authenticated users
  if (typeof prisma.doctor?.findFirst === 'function') {
    const doctorPhoto = await prisma.doctor.findFirst({
      where: { photoUrl: { in: references } },
      select: { id: true },
    });
    if (doctorPhoto) return true;
  }

  if (account.role !== 'PATIENT' && account.role !== 'ADMIN') return false;
  const query = await prisma.query.findFirst({
    where: { attachmentUrl: { in: references }, ...(account.role === 'PATIENT' && { accountId: account.id }) },
    select: { id: true },
  });
  if (query) return true;

  // Standalone documents are stored in the existing patient vault config.
  const vaults = account.role === 'ADMIN'
    ? await prisma.config.findMany({ where: { key: { startsWith: 'patient_docs_' } }, select: { value: true } })
    : await (async () => {
        const patients = await prisma.patient.findMany({ where: { accountId: account.id }, select: { id: true } });
        return prisma.config.findMany({
          where: { key: { in: patients.map(({ id }) => `patient_docs_${id}`) } },
          select: { value: true },
        });
      })();
  return vaults.some(({ value }) => Array.isArray(value) && value.some((doc) => references.includes(doc?.fileUrl)));
}

router.get('/:key', requireAuth, async (req, res, next) => {
  try {
    const { key } = req.params;
    if (!validStorageKey(key) || !await mayReadFile(req.account, storageReferences(key))) {
      throw new ApiError(404, 'File not found', 'FILE_NOT_FOUND');
    }
    await sendStoredFile(key, res);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
