/**
 * Storage Service — abstraction layer over local disk and Amazon S3 / LocalStack.
 *
 * Controlled by the STORAGE_DRIVER environment variable:
 *   STORAGE_DRIVER=local  → save files to the local `uploads/` folder (default)
 *   STORAGE_DRIVER=s3     → save files to S3 / LocalStack bucket
 *
 * Public API:
 *   storageService.save(file, userId)              → { storedName, storedPath }
 *   storageService.remove(storedPath)              → void
 *   storageService.getDownloadInfo(storedPath, fn) → { type:'local', absolutePath } | { type:'s3', url }
 */

const path   = require('path');
const fs     = require('fs');
const crypto = require('crypto');

const {
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  CreateBucketCommand,
  HeadBucketCommand,
} = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

const { s3, BUCKET } = require('../config/s3');

const ROOT_DIR   = path.join(__dirname, '..');
const UPLOAD_DIR = path.join(ROOT_DIR, 'uploads');

// Mirror of the ALLOWED_TYPES in routes/fileRoutes.js — provides extension per MIME type
const ALLOWED_TYPES = {
  'image/png':        '.png',
  'image/jpeg':       '.jpg',
  'image/gif':        '.gif',
  'image/webp':       '.webp',
  'application/pdf':  '.pdf',
  'text/plain':       '.txt',
  'text/csv':         '.csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':       '.xlsx',
};

/** Returns true when S3 storage driver is active */
const isS3 = () => process.env.STORAGE_DRIVER === 's3';

// ─── LOCAL DISK ───────────────────────────────────────────────────────────────

async function saveLocal(file) {
  // Create uploads/ folder if it does not exist yet
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });

  const ext        = ALLOWED_TYPES[file.mimetype] || path.extname(file.originalname) || '';
  const storedName = crypto.randomUUID() + ext;         // e.g. "550e84...uuid.jpg"
  const dest       = path.join(UPLOAD_DIR, storedName);

  // Write the buffer from memoryStorage to disk
  await fs.promises.writeFile(dest, file.buffer);

  return {
    storedName,
    storedPath: `uploads/${storedName}`,  // relative — stored in DB
  };
}

async function removeLocal(storedPath) {
  const absolute = path.resolve(ROOT_DIR, storedPath);

  // Safety: only delete files that are actually inside uploads/
  if (!absolute.startsWith(UPLOAD_DIR + path.sep)) {
    console.warn(`[Local] Refusing to delete outside uploads/: ${absolute}`);
    return;
  }

  await fs.promises.unlink(absolute).catch((err) => {
    if (err.code !== 'ENOENT') throw err; // ignore "file already gone"
  });
}

function getDownloadInfoLocal(storedPath) {
  const absolute = path.resolve(ROOT_DIR, storedPath);
  if (!absolute.startsWith(UPLOAD_DIR + path.sep)) return null;
  if (!fs.existsSync(absolute)) return null;
  return { type: 'local', absolutePath: absolute };
}

// ─── S3 / LOCALSTACK ─────────────────────────────────────────────────────────

// Bucket is created on the first upload. This flag avoids checking every time.
let bucketEnsured = false;

async function ensureBucket() {
  if (bucketEnsured) return;
  try {
    await s3.send(new HeadBucketCommand({ Bucket: BUCKET }));
    console.log(`[S3] Bucket "${BUCKET}" already exists.`);
  } catch {
    // Bucket not found → create it
    await s3.send(new CreateBucketCommand({ Bucket: BUCKET }));
    console.log(`[S3] Bucket "${BUCKET}" created.`);
  }
  bucketEnsured = true;
}

async function saveS3(file, userId) {
  await ensureBucket();

  const ext        = ALLOWED_TYPES[file.mimetype] || '';
  const storedName = crypto.randomUUID() + ext;
  // S3 key: "uploads/<userId>/<uuid>.jpg"
  const key        = `uploads/${userId}/${storedName}`;

  await s3.send(new PutObjectCommand({
    Bucket:        BUCKET,
    Key:           key,
    Body:          file.buffer,       // binary data from Multer memoryStorage
    ContentType:   file.mimetype,
    ContentLength: file.size,
  }));

  console.log(`[S3] Uploaded: ${key}`);
  return { storedName, storedPath: key };
}

async function removeS3(storedPath) {
  await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: storedPath }))
    .catch((err) => console.error(`[S3] Delete error for "${storedPath}":`, err.message));
}

async function getDownloadInfoS3(storedPath, downloadFilename) {
  /**
   * Pre-signed URL — a temporary, signed URL that allows the browser to download
   * the object directly from S3/LocalStack without the browser needing AWS credentials.
   * Expires after 300 seconds (5 minutes).
   */
  const command = new GetObjectCommand({
    Bucket:                     BUCKET,
    Key:                        storedPath,
    ResponseContentDisposition: `attachment; filename="${encodeURIComponent(downloadFilename)}"`,
  });

  const url = await getSignedUrl(s3, command, { expiresIn: 300 });
  return { type: 's3', url };
}

// ─── PUBLIC API ───────────────────────────────────────────────────────────────

const storageService = {
  /**
   * Save a file buffer (from Multer memoryStorage) to the configured storage.
   *
   * @param {object} file     Multer file: { buffer, mimetype, originalname, size }
   * @param {number} userId   Owner's user ID — used as folder prefix in S3 key
   * @returns {{ storedName: string, storedPath: string }}
   *   storedName — the UUID filename (used in DB `stored_name`)
   *   storedPath — relative local path OR S3 key (stored in DB `path`)
   */
  async save(file, userId) {
    const result = isS3()
      ? await saveS3(file, userId)
      : await saveLocal(file);

    console.log(`[Storage:${isS3() ? 'S3' : 'local'}] Saved ${result.storedPath}`);
    return result;
  },

  /**
   * Delete a stored file.
   *
   * @param {string} storedPath  Value from the DB `path` column
   */
  async remove(storedPath) {
    return isS3() ? removeS3(storedPath) : removeLocal(storedPath);
  },

  /**
   * Get information needed to serve a download response.
   *
   * @param {string} storedPath      Value from the DB `path` column
   * @param {string} downloadFilename  Filename the browser should save as
   * @returns {{ type: 'local', absolutePath: string }
   *           | { type: 's3', url: string }
   *           | null}   null = file not found on local disk
   */
  async getDownloadInfo(storedPath, downloadFilename) {
    return isS3()
      ? getDownloadInfoS3(storedPath, downloadFilename)
      : getDownloadInfoLocal(storedPath);
  },
};

module.exports = storageService;
