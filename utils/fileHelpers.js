const path = require('path');
const fs = require('fs');

const ROOT_DIR = path.join(__dirname, '..');
const UPLOAD_DIR = path.join(ROOT_DIR, 'uploads');

// Allowed MIME types mapped to the extension we enforce when saving to disk.
// Extensions are never taken from the client's filename.
const ALLOWED_TYPES = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
  'text/plain': '.txt',
  'text/csv': '.csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
};

/**
 * Convert SQLite's UTC datetime string ("YYYY-MM-DD HH:MM:SS") to a standard
 * ISO-8601 UTC string ("YYYY-MM-DDTHH:MM:SSZ") so browsers parse it as UTC.
 */
const toIso = (sqliteDate) => sqliteDate.replace(' ', 'T') + 'Z';

/**
 * Sanitize a DB file row for API responses, stripping internal server paths
 * and stored UUID names.
 */
const toPublic = (file) => ({
  id: file.id,
  original_name: file.original_name,
  display_name: file.display_name || file.original_name,
  mime_type: file.mime_type,
  size: file.size,
  uploaded_at: toIso(file.uploaded_at),
});

/**
 * Resolve a stored relative path and verify it stays strictly inside uploads/
 * to guard against directory-traversal attacks.
 */
const resolveStoredPath = (storedPath) => {
  const absolute = path.resolve(ROOT_DIR, storedPath);
  return absolute.startsWith(UPLOAD_DIR + path.sep) ? absolute : null;
};

/**
 * Re-interpret Multer's Latin-1 decoded multipart filename bytes as UTF-8
 * so accented or non-ASCII filenames are preserved accurately.
 */
const fixFilenameEncoding = (name) => Buffer.from(name, 'latin1').toString('utf8');

/**
 * Parse a route ID parameter strictly as a positive integer, or return null.
 */
const parseId = (value) => (/^\d+$/.test(value) ? Number(value) : null);

/**
 * Safely delete a file from disk without throwing if it is already missing.
 */
const safeUnlink = async (filePath) => {
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error(`Could not delete ${filePath}:`, err.message);
    }
  }
};

module.exports = {
  ROOT_DIR,
  UPLOAD_DIR,
  ALLOWED_TYPES,
  toIso,
  toPublic,
  resolveStoredPath,
  fixFilenameEncoding,
  parseId,
  safeUnlink,
};
