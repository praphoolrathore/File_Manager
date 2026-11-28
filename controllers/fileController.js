const path           = require('path');
const File           = require('../models/file');
const storageService = require('../services/storageService');

// SQLite's datetime('now') gives "2026-11-20 01:33:00" (UTC, but no timezone marker).
// JavaScript would read that as LOCAL time, so we convert it to a proper ISO string.
const toIso = (sqliteDate) => sqliteDate.replace(' ', 'T') + 'Z';

// What the client is allowed to see. Deliberately leaves out the server path and stored name.
const toPublic = (file) => ({
  id:            file.id,
  original_name: file.original_name,
  display_name:  file.display_name || file.original_name,
  mime_type:     file.mime_type,
  size:          file.size,
  uploaded_at:   toIso(file.uploaded_at),
});

// Multer reads multipart filenames as Latin-1, but browsers send UTF-8.
// Without this, names like "résumé.txt" or Hindi names are stored garbled.
const fixFilenameEncoding = (name) => Buffer.from(name, 'latin1').toString('utf8');

// Ids in the URL are strings; only accept plain positive integers.
const parseId = (value) => (/^\d+$/.test(value) ? Number(value) : null);
// ^  Beginning of string
// \d A digit from 0 to 9
// +  One or more
// $  End of string

// POST /api/files
const uploadFile = async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: 'No file uploaded (use the field name "file")' });
  }

  const rawOriginalName = fixFilenameEncoding(req.file.originalname).slice(0, 255);
  const rawDisplayName  = req.body?.name || req.body?.display_name;
  const displayName =
    typeof rawDisplayName === 'string' && rawDisplayName.trim().length > 0
      ? rawDisplayName.trim().slice(0, 255)
      : rawOriginalName;

  // Save buffer to local disk or S3 — returns { storedName, storedPath }
  const { storedName, storedPath } = await storageService.save(req.file, req.user.id);

  try {
    const saved = File.create({
      original_name: rawOriginalName,
      display_name:  displayName,
      stored_name:   storedName,
      mime_type:     req.file.mimetype,
      size:          req.file.size,
      path:          storedPath,          // local: "uploads/uuid.jpg" | S3: "uploads/1/uuid.jpg"
      uploaded_by:   req.user.id,         // from the verified token, never from the request body
    });
    res.status(201).json(toPublic(saved));
  } catch (err) {
    // DB insert failed: remove the already-uploaded file so we don't leave orphans
    await storageService.remove(storedPath).catch(() => {});
    throw err;
  }
};

// GET /api/files
// Supported query params:
//   ?search=photo          → filter by display/original name (case-insensitive LIKE)
//   ?type=image/jpeg       → filter by exact MIME type
//   ?sort=name|size|type|uploaded  → column to sort by (default: uploaded)
//   ?order=asc|desc        → sort direction (default: desc)
const listFiles = async (req, res) => {
  const { search, type, sort, order } = req.query;
  const files = File.findByUserFiltered(req.user.id, { search, type, sort, order });
  res.json(files.map(toPublic));
};

// GET /api/files/:id/download
const downloadFile = async (req, res) => {
  const id   = parseId(req.params.id);
  const file = id && File.findByIdAndUser(id, req.user.id);
  if (!file) return res.status(404).json({ message: 'File not found' });

  // Build the filename the browser should save as (keeping original extension)
  let downloadFilename = file.display_name || file.original_name;
  const ext = path.extname(file.original_name);
  if (ext && !downloadFilename.toLowerCase().endsWith(ext.toLowerCase())) {
    downloadFilename += ext;
  }

  // storageService handles both local disk and S3 — returns how to serve the file
  const info = await storageService.getDownloadInfo(file.path, downloadFilename);

  if (!info) {
    return res.status(404).json({ message: 'File is missing on the server' });
  }

  if (info.type === 's3') {
    // When called from browser fetch() with ?mode=json, return the URL cleanly so
    // the browser can trigger a direct S3 download without fetch() CORS issues.
    if (req.query.mode === 'json') {
      return res.json({ url: info.url });
    }
    // Pre-signed URL: redirect browser directly to S3/LocalStack for 5 minutes
    return res.redirect(info.url);
  }

  // Local disk: stream file to browser
  res.download(info.absolutePath, downloadFilename, (err) => {
    if (err && !res.headersSent) {
      res.status(500).json({ message: 'Could not send file' });
    }
  });
};

// PUT /api/files/:id (Update replacement file or display name)
const updateFile = async (req, res) => {
  const id           = parseId(req.params.id);
  const existingFile = id && File.findByIdAndUser(id, req.user.id);
  if (!existingFile) {
    return res.status(404).json({ message: 'File not found' });
  }

  const rawDisplayName = req.body?.name ?? req.body?.display_name;
  const hasNewName     = typeof rawDisplayName === 'string' && rawDisplayName.trim().length > 0;
  const newDisplayName = hasNewName ? rawDisplayName.trim().slice(0, 255) : undefined;

  const updateData = {};
  if (newDisplayName !== undefined) {
    updateData.display_name = newDisplayName;
  }

  // If a replacement file was uploaded, save it to storage first
  let newStoredPath;
  if (req.file) {
    const rawOriginalName                      = fixFilenameEncoding(req.file.originalname).slice(0, 255);
    const { storedName, storedPath }           = await storageService.save(req.file, req.user.id);
    newStoredPath                              = storedPath;

    updateData.original_name = rawOriginalName;
    updateData.stored_name   = storedName;
    updateData.mime_type     = req.file.mimetype;
    updateData.size          = req.file.size;
    updateData.path          = storedPath;

    // If no explicit new display name, sync it to the new filename
    if (newDisplayName === undefined && (!existingFile.display_name || existingFile.display_name === existingFile.original_name)) {
      updateData.display_name = rawOriginalName;
    }
  }

  if (Object.keys(updateData).length === 0) {
    return res.status(400).json({ message: 'No update data provided (provide a new file or display name)' });
  }

  try {
    const updated = File.updateByIdAndUser(id, req.user.id, updateData);
    if (!updated) {
      if (newStoredPath) await storageService.remove(newStoredPath).catch(() => {});
      return res.status(404).json({ message: 'File not found' });
    }

    // DB updated successfully — now remove the OLD physical file
    if (req.file && existingFile.path) {
      await storageService.remove(existingFile.path).catch((err) => {
        console.error(`Could not delete old file "${existingFile.path}":`, err.message);
      });
    }

    res.json(toPublic(updated));
  } catch (err) {
    // DB update failed — roll back the newly saved storage file
    if (newStoredPath) await storageService.remove(newStoredPath).catch(() => {});
    throw err;
  }
};

// DELETE /api/files/:id
const deleteFile = async (req, res) => {
  const id   = parseId(req.params.id);
  const file = id && File.findByIdAndUser(id, req.user.id);
  if (!file) return res.status(404).json({ message: 'File not found' });

  // 1) Remove the database record first (only succeeds for the owner).
  const deleted = File.deleteByIdAndUser(id, req.user.id);
  if (!deleted) return res.status(404).json({ message: 'File not found' });

  // 2) Remove the physical file (local or S3).
  //    If this fails, the DB record is already gone — log it and still report success.
  await storageService.remove(file.path).catch((err) => {
    console.error(`Could not delete file "${file.path}":`, err.message);
  });

  res.json({ message: 'File deleted' });
};

module.exports = { uploadFile, listFiles, downloadFile, updateFile, deleteFile };
