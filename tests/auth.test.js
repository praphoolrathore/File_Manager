const request = require('supertest');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');
const app = require('../server');
const { db } = require('../config/db');

const ROOT_DIR = path.join(__dirname, '..');
const MAX_MB = Number(process.env.MAX_FILE_SIZE_MB) || 5;

describe('Upload API Complete Tests (POST /api/files)', () => {
  const uniqueId = Date.now();
  const testUsername = `upload_test_${uniqueId}`;
  const revokedUsername = `revoked_test_${uniqueId}`;
  const testPassword = 'Password123';

  let testUserId;
  let revokedUserId;
  let authToken;
  let revokedToken;
  const createdFilePaths = [];

  // Setup: create main test user + a separate user whose token gets logged out
  beforeAll(async () => {
    const regRes = await request(app)
      .post('/api/auth/register')
      .send({ username: testUsername, password: testPassword });

    testUserId = regRes.body.user.id;
    authToken = regRes.body.token;

    const revokedRegRes = await request(app)
      .post('/api/auth/register')
      .send({ username: revokedUsername, password: testPassword });

    revokedUserId = revokedRegRes.body.user.id;
    revokedToken = revokedRegRes.body.token;
    await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${revokedToken}`);
  });

  // Cleanup: remove uploaded test files from disk and dummy records from SQLite
  afterAll(() => {
    for (const relPath of createdFilePaths) {
      const absPath = path.resolve(ROOT_DIR, relPath);
      if (fs.existsSync(absPath)) {
        fs.unlinkSync(absPath);
      }
    }
    if (testUserId) {
      // ON DELETE CASCADE automatically removes associated rows in files table
      db.prepare('DELETE FROM users WHERE id = ?').run(testUserId);
    }
    if (revokedUserId) {
      db.prepare('DELETE FROM users WHERE id = ?').run(revokedUserId);
    }
    if (revokedToken) {
      db.prepare('DELETE FROM revoked_tokens WHERE token = ?').run(revokedToken);
    }
  });

  // Helper to record DB path for cleanup after tests finish
  function trackUploadedFile(fileId) {
    const row = db.prepare('SELECT * FROM files WHERE id = ?').get(fileId);
    if (row && row.path) createdFilePaths.push(row.path);
    return row;
  }

  // ==========================================
  // 1. AUTHENTICATION & SECURITY GUARD TESTS
  // ==========================================
  describe('Authentication Checks (runs before Multer)', () => {
    it('should block upload with 401 when Authorization header is missing', async () => {
      const res = await request(app)
        .post('/api/files')
        .attach('file', Buffer.from('unauthenticated'), 'note.txt');

      expect(res.statusCode).toBe(401);
      expect(res.body.message).toMatch(/Authentication required/i);
    });

    it('should block upload with 401 when JWT token is invalid or forged', async () => {
      const forgedToken = jwt.sign({ id: testUserId }, 'wrong_secret_key', {
        expiresIn: '1h',
        algorithm: 'HS256',
      });

      const res = await request(app)
        .post('/api/files')
        .set('Authorization', `Bearer ${forgedToken}`)
        .attach('file', Buffer.from('forged'), 'note.txt');

      expect(res.statusCode).toBe(401);
      expect(res.body.message).toMatch(/Invalid token/i);
    });

    it('should block upload with 401 when JWT token is expired', async () => {
      const expiredToken = jwt.sign({ id: testUserId }, process.env.JWT_SECRET, {
        expiresIn: '0s',
        algorithm: 'HS256',
      });

      const res = await request(app)
        .post('/api/files')
        .set('Authorization', `Bearer ${expiredToken}`)
        .attach('file', Buffer.from('expired'), 'note.txt');

      expect(res.statusCode).toBe(401);
      expect(res.body.message).toMatch(/Token expired/i);
    });

    it('should block upload with 401 when JWT token has been revoked via logout', async () => {
      const res = await request(app)
        .post('/api/files')
        .set('Authorization', `Bearer ${revokedToken}`)
        .attach('file', Buffer.from('logged out'), 'note.txt');

      expect(res.statusCode).toBe(401);
      expect(res.body.message).toMatch(/revoked/i);
    });
  });

  // ==========================================
  // 2. SUCCESSFUL UPLOAD, METADATA & DISK STORAGE TESTS
  // ==========================================
  describe('Valid File Uploads (Disk + SQLite Metadata)', () => {
    it('should upload a text file with custom display_name, save to disk, and store metadata in SQLite', async () => {
      const content = 'Hello Jest Upload API!';
      const res = await request(app)
        .post('/api/files')
        .set('Authorization', `Bearer ${authToken}`)
        .field('display_name', 'My Custom Note')
        .attach('file', Buffer.from(content), {
          filename: 'hello.txt',
          contentType: 'text/plain',
        });

      expect(res.statusCode).toBe(201);
      expect(res.body).toHaveProperty('id');
      expect(res.body.original_name).toBe('hello.txt');
      expect(res.body.display_name).toBe('My Custom Note');
      expect(res.body.mime_type).toBe('text/plain');
      expect(res.body.size).toBe(Buffer.byteLength(content));
      expect(res.body.uploaded_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);

      // Internal server fields must NEVER be leaked to the client
      expect(res.body).not.toHaveProperty('path');
      expect(res.body).not.toHaveProperty('stored_name');
      expect(res.body).not.toHaveProperty('uploaded_by');

      // Verify SQLite metadata & physical file on local disk
      const dbRow = trackUploadedFile(res.body.id);
      expect(dbRow).toBeDefined();
      expect(dbRow.uploaded_by).toBe(testUserId);
      expect(dbRow.stored_name).toMatch(/^[0-9a-f-]{36}\.txt$/i);
      expect(dbRow.path).toBe(`uploads/${dbRow.stored_name}`);

      const absPath = path.resolve(ROOT_DIR, dbRow.path);
      expect(fs.existsSync(absPath)).toBe(true);
      expect(fs.readFileSync(absPath, 'utf8')).toBe(content);
    });

    it('should upload an image without display_name and default display_name to original_name', async () => {
      const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const res = await request(app)
        .post('/api/files')
        .set('Authorization', `Bearer ${authToken}`)
        .attach('file', pngBytes, {
          filename: 'sample.png',
          contentType: 'image/png',
        });

      expect(res.statusCode).toBe(201);
      expect(res.body.original_name).toBe('sample.png');
      expect(res.body.display_name).toBe('sample.png');
      expect(res.body.mime_type).toBe('image/png');
      expect(res.body.size).toBe(pngBytes.length);

      const dbRow = trackUploadedFile(res.body.id);
      expect(dbRow.stored_name.endsWith('.png')).toBe(true);
      expect(fs.existsSync(path.resolve(ROOT_DIR, dbRow.path))).toBe(true);
    });

    it('should accept "name" field as an alias for "display_name"', async () => {
      const res = await request(app)
        .post('/api/files')
        .set('Authorization', `Bearer ${authToken}`)
        .field('name', 'Alias Display Name')
        .attach('file', Buffer.from('csv,row\n1,2'), {
          filename: 'data.csv',
          contentType: 'text/csv',
        });

      expect(res.statusCode).toBe(201);
      expect(res.body.display_name).toBe('Alias Display Name');
      expect(res.body.mime_type).toBe('text/csv');
      trackUploadedFile(res.body.id);
    });

    it('should trim whitespace and cap display_name to 255 characters', async () => {
      const longName = `   ${'A'.repeat(300)}   `;
      const res = await request(app)
        .post('/api/files')
        .set('Authorization', `Bearer ${authToken}`)
        .field('display_name', longName)
        .attach('file', Buffer.from('trimmed check'), {
          filename: 'trim.txt',
          contentType: 'text/plain',
        });

      expect(res.statusCode).toBe(201);
      expect(res.body.display_name.length).toBe(255);
      expect(res.body.display_name).toBe('A'.repeat(255));
      trackUploadedFile(res.body.id);
    });

    it('should properly preserve UTF-8 characters in original filename', async () => {
      const res = await request(app)
        .post('/api/files')
        .set('Authorization', `Bearer ${authToken}`)
        .attach('file', Buffer.from('utf8 file content'), {
          filename: 'résumé.txt',
          contentType: 'text/plain',
        });

      expect(res.statusCode).toBe(201);
      expect(res.body.original_name).toBe('résumé.txt');
      trackUploadedFile(res.body.id);
    });
  });

  // ==========================================
  // 3. VALIDATION, FILE FILTER & MULTER LIMIT TESTS
  // ==========================================
  describe('Validation & Multer Error Handling', () => {
    it('should reject upload with 400 when no file is attached', async () => {
      const res = await request(app)
        .post('/api/files')
        .set('Authorization', `Bearer ${authToken}`)
        .field('display_name', 'No File Attached');

      expect(res.statusCode).toBe(400);
      expect(res.body.message).toMatch(/No file uploaded/i);
    });

    it('should reject upload with 400 when wrong form field name is used', async () => {
      const res = await request(app)
        .post('/api/files')
        .set('Authorization', `Bearer ${authToken}`)
        .attach('wrongField', Buffer.from('bad field'), {
          filename: 'note.txt',
          contentType: 'text/plain',
        });

      expect(res.statusCode).toBe(400);
      expect(res.body.message).toMatch(/Upload error/i);
    });

    it('should reject upload with 400 when file MIME type is not allowed', async () => {
      const res = await request(app)
        .post('/api/files')
        .set('Authorization', `Bearer ${authToken}`)
        .attach('file', Buffer.from('console.log("xss")'), {
          filename: 'script.js',
          contentType: 'application/javascript',
        });

      expect(res.statusCode).toBe(400);
      expect(res.body.message).toMatch(/File type not allowed/i);
    });

    it(`should reject upload with 413 when file size exceeds ${MAX_MB} MB limit`, async () => {
      const oversizedBuffer = Buffer.alloc(MAX_MB * 1024 * 1024 + 1, 'a');
      const res = await request(app)
        .post('/api/files')
        .set('Authorization', `Bearer ${authToken}`)
        .attach('file', oversizedBuffer, {
          filename: 'huge.txt',
          contentType: 'text/plain',
        });

      expect(res.statusCode).toBe(413);
      expect(res.body.message).toMatch(/File is too large/i);
    });

    it('should reject upload with 400 when more than 1 file is attached', async () => {
      const res = await request(app)
        .post('/api/files')
        .set('Authorization', `Bearer ${authToken}`)
        .attach('file', Buffer.from('one'), { filename: 'one.txt', contentType: 'text/plain' })
        .attach('file', Buffer.from('two'), { filename: 'two.txt', contentType: 'text/plain' });

      expect(res.statusCode).toBe(400);
      expect(res.body.message).toMatch(/Upload error/i);
    });
  });
});
