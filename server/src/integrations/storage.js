const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pipeline } = require('node:stream/promises');
const env = require('../config/env');
const { ApiError } = require('../utils/errors');

/**
 * Cloud file storage integration (4 of 4). Real implementation targets any
 * S3-compatible private bucket. Mock mode writes to server/uploads.
 * Both modes serve files through the authenticated uploads route.
 */

const uploadsDir = path.join(__dirname, '..', '..', 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

function objectBaseUrl() {
  return (env.storage.publicBaseUrl || `https://${env.storage.bucket}.s3.${env.storage.region}.amazonaws.com`).replace(/\/$/, '');
}

function validStorageKey(key) {
  return /^\d+-[a-f0-9]{12}(?:\.[a-z\d_ -]{1,64})?$/i.test(key);
}

function protectedFileUrl(url) {
  if (typeof url !== 'string') return url;
  const prefix = objectBaseUrl() + '/';
  const key = url.startsWith(prefix) ? url.slice(prefix.length) : '';
  return validStorageKey(key) ? '/uploads/' + encodeURIComponent(key) : url;
}

function storageReferences(key) {
  return [...new Set(['/uploads/' + key, '/uploads/' + encodeURIComponent(key), objectBaseUrl() + '/' + key])];
}

let cachedStorageClient = null;
function hasS3Credentials() {
  return Boolean(env.storage.accessKeyId && env.storage.secretAccessKey);
}

function getStorageClient() {
  if (cachedStorageClient) return cachedStorageClient;
  // eslint-disable-next-line global-require
  const { S3Client } = require('@aws-sdk/client-s3');
  cachedStorageClient = new S3Client({
    region: env.storage.region,
    credentials: {
      accessKeyId: env.storage.accessKeyId,
      secretAccessKey: env.storage.secretAccessKey,
    },
  });
  return cachedStorageClient;
}

async function uploadFile({ buffer, originalName }) {
  const extension = path.extname(originalName || '').toLowerCase();
  const ext = /^\.[a-z\d]{1,12}$/.test(extension) ? extension : '';
  const key = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;

  if (env.mock.storage || !hasS3Credentials()) {
    await fs.promises.writeFile(path.join(uploadsDir, key), buffer, { flag: 'wx' });
    return { url: `/uploads/${key}`, key };
  }

  // Real S3 upload (aws-sdk v3 kept as an optional peer dependency so the
  // mock path above works without installing it).
  // eslint-disable-next-line global-require
  const { PutObjectCommand } = require('@aws-sdk/client-s3');
  await getStorageClient().send(
    new PutObjectCommand({
      Bucket: env.storage.bucket,
      Key: key,
      Body: buffer,
      ContentType: 'application/octet-stream',
    })
  );
  return { url: `/uploads/${key}`, key };
}

async function deleteStoredFile(key) {
  if (!validStorageKey(key)) return;
  const localPath = path.join(uploadsDir, key);
  await fs.promises.unlink(localPath).catch(() => {});
  if (!env.mock.storage && hasS3Credentials()) {
    try {
      // eslint-disable-next-line global-require
      const { DeleteObjectCommand } = require('@aws-sdk/client-s3');
      await getStorageClient().send(new DeleteObjectCommand({ Bucket: env.storage.bucket, Key: key }));
    } catch {
      // non-fatal cleanup error
    }
  }
}

async function sendStoredFile(key, res) {
  if (!validStorageKey(key)) throw new ApiError(404, 'File not found', 'FILE_NOT_FOUND');
  const inlineTypes = new Map([
    ['.pdf', 'application/pdf'], ['.png', 'image/png'], ['.jpg', 'image/jpeg'],
    ['.jpeg', 'image/jpeg'], ['.gif', 'image/gif'], ['.webp', 'image/webp'],
  ]);
  const type = inlineTypes.get(path.extname(key).toLowerCase());
  const applyHeaders = () => {
    res.set({
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "sandbox; default-src 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Content-Type': type || 'application/octet-stream',
    });
    if (!type) res.set('Content-Disposition', `attachment; filename="${key}"`);
  };

  const localPath = path.join(uploadsDir, key);
  try {
    await fs.promises.access(localPath, fs.constants.R_OK);
    applyHeaders();
    await new Promise((resolve, reject) => {
      res.sendFile(localPath, { cacheControl: false }, (error) => error ? reject(error) : resolve());
    });
    return;
  } catch (error) {
    if (error.code !== 'ENOENT' || res.headersSent) throw error;
  }
  if (env.mock.storage || !hasS3Credentials()) throw new ApiError(404, 'File not found', 'FILE_NOT_FOUND');
  // eslint-disable-next-line global-require
  const { GetObjectCommand } = require('@aws-sdk/client-s3');
  try {
    const object = await getStorageClient().send(new GetObjectCommand({ Bucket: env.storage.bucket, Key: key }));
    applyHeaders();
    if (object.ContentLength !== undefined) res.set('Content-Length', String(object.ContentLength));
    if (res.req.method === 'HEAD') {
      object.Body.destroy();
      res.end();
      return;
    }
    await pipeline(object.Body, res);
  } catch (error) {
    if (error.name === 'NoSuchKey' || error.$metadata?.httpStatusCode === 404) {
      throw new ApiError(404, 'File not found', 'FILE_NOT_FOUND');
    }
    throw error;
  }
}

module.exports = { uploadFile, deleteStoredFile, validStorageKey, protectedFileUrl, storageReferences, sendStoredFile };
