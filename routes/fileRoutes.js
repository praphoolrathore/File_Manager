const express = require('express');
const multer  = require('multer');

const authMiddleware = require('../middleware/authMiddleware');
const {
  uploadFile,
  listFiles,
  downloadFile,
  updateFile,
  deleteFile,
} = require('../controllers/fileController');

const MAX_FILE_SIZE_MB = Number(process.env.MAX_FILE_SIZE_MB) || 5;

// Allowed MIME types — validated in fileFilter before the file is stored.
// Extension and UUID filename generation is handled by storageService.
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

/**
 * memoryStorage: Multer keeps the file in RAM as req.file.buffer.
 * The storageService then writes it to local disk or streams it to S3.
 * No UUID filename needed here — the service generates it.
 */
const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  if (!ALLOWED_TYPES[file.mimetype]) {
    const err = new Error('File type not allowed');
    err.status = 400;
    return cb(err);
  }
  cb(null, true);
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: MAX_FILE_SIZE_MB * 1024 * 1024, files: 1 },
});

const router = express.Router();

// Authentication runs FIRST for every route below, so an unauthenticated
// request is rejected before Multer writes anything to disk.
router.use(authMiddleware);

router.post('/', upload.single('file'), uploadFile);
router.get('/', listFiles);
router.get('/:id/download', downloadFile);
router.put('/:id', upload.single('file'), updateFile);
router.delete('/:id', deleteFile);

module.exports = router;
