# 🧭 Complete Execution Flow & Function Reference Guide
### Starting from `server.js` — Every Route, Middleware, Helper, and Model Function Explained in Detail

> **How to read this document:** This traces your exact codebase line by line. First you'll see what happens the moment `node server.js` boots, then the exact journey of **every single API & View route** from `server.js` down to SQLite/disk and back, with **every function crossed**, **every parameter**, and **why it exists**.

---

## 📋 Table of Contents
1. [Part 1 — Server Boot Sequence (`server.js` + `config/db.js`)](#part-1--server-boot-sequence)
2. [Part 2 — Global Middleware Pipeline (`server.js`)](#part-2--global-middleware-pipeline)
3. [Part 3 — View Routes (`GET /`, `/login`, `/register`, `/dashboard`)](#part-3--view-routes)
4. [Part 4 — Auth APIs (`POST /api/auth/register`, `POST /api/auth/login`)](#part-4--auth-apis)
5. [Part 5 — Shared Security Gate & Upload Engine (`authMiddleware` + `Multer`)](#part-5--shared-security-gate--upload-engine)
6. [Part 6 — File APIs (`POST`, `GET`, `GET download`, `PUT`, `DELETE`)](#part-6--file-apis)
7. [Part 7 — 404 Catch-All & Central Error Handler (`server.js`)](#part-7--404-catch-all--central-error-handler)
8. [Part 8 — Master Function Reference Table (Quick Revision)](#part-8--master-function-reference-table)

---

## Part 1 — Server Boot Sequence

When you run `npm start` (`node server.js`) or `npm run dev` (`node --watch server.js`), Node.js executes [`server.js`](file:///C:/Users/ASUS/OneDrive/Desktop/File_Manager/server.js) from line 1 to line 65 **once** at startup (before any HTTP request arrives).

### Step-by-Step Boot Execution

| Order | File & Lines | Code Executed | What Happens & Why |
|---|---|---|---|
| **1** | `server.js:1` | `require('dotenv').config()` | Reads `.env` and loads `PORT`, `DB_PATH`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `MAX_FILE_SIZE_MB` into `process.env`. Must run first so every module required afterwards sees those env vars. |
| **2** | `server.js:3-6` | `require('express')`, `require('multer')`, `require('path')` | Loads Express 5 framework, Multer (used later by `instanceof multer.MulterError` in the error handler), and Node's built-in `path` module. |
| **3** | `server.js:7` | `require('./config/db')` | **Important load-time side effect!** Immediately opens `./data/app.db`, turns on `foreign_keys` and `WAL` mode, creates `users` and `files` tables + index, and exports `{ db }`. Runs *before* routes/models are loaded because `models/user.js` and `models/file.js` call `db.prepare(...)` immediately at load time — tables MUST already exist. |
| **4** | `server.js:8` | `require('./routes/authRoutes')` | Loads `authController.js` → loads `models/user.js` (compiles `insertUser`, `selectByUsername`, `selectById` prepared statements) → creates `authLimiter` (rate limiter) → wires `/register` and `/login`. |
| **5** | `server.js:9` | `require('./routes/fileRoutes')` | Loads `authMiddleware.js` and `fileController.js` → loads `models/file.js` (compiles prepared statements) → runs `fs.mkdirSync(UPLOAD_DIR, { recursive: true })` to guarantee `uploads/` exists → builds `storage`, `fileFilter`, `upload` Multer middleware → wires all 5 `/api/files` routes. |
| **6** | `server.js:10` | `require('./routes/viewRoutes')` | Loads `viewController.js` and wires `/`, `/login`, `/register`, `/dashboard`. |
| **7** | `server.js:18-19` | `const app = express()`, `const PORT = process.env.PORT \|\| 5000` | Creates the Express application instance and picks port `5000` (from `.env` or fallback). |
| **8** | `server.js:22-60` | `app.use(...)` calls | Registers the middleware and routers **in exact top-to-bottom order** on `app`. |
| **9** | `server.js:62-65` | `if (require.main === module) { app.listen(...) }` `module.exports = app` | If started directly (`node server.js`), binds TCP port `5000`. If imported by Jest (`require('../server')` in `tests/auth.test.js`), `require.main === module` is `false`, so no port opens and Supertest drives `app` directly in memory. |

---

### Functions & Startup Operations in `config/db.js` (`lines 1–50`)

1. **`path.resolve(process.env.DB_PATH || './data/app.db')`** (`config/db.js:6`)
   - **Parameters:** `...paths` — uses `DB_PATH` from `.env` (or `'./data/app.db'`).
   - **Use:** Converts the relative DB path into a full OS-independent absolute path (e.g., `C:\Users\ASUS\OneDrive\Desktop\File_Manager\data\app.db`).
2. **`fs.mkdirSync(path.dirname(dbPath), { recursive: true })`** (`config/db.js:7`)
   - **Parameters:**
     - `path.dirname(dbPath)`: parent folder (`.../data`).
     - `{ recursive: true }`: creates missing parent folders without throwing if the folder already exists.
   - **Use:** Guarantees `data/` exists before SQLite tries to open `app.db`.
3. **`new Database(dbPath)`** (`config/db.js:9`)
   - **Parameter:** `dbPath` (string) — file path to SQLite DB.
   - **Use:** Opens (or creates) the SQLite file synchronously using `better-sqlite3`.
4. **`db.pragma('foreign_keys = ON')`** (`config/db.js:12`)
   - **Use:** SQLite disables foreign-key enforcement by default. Turning it on enforces `uploaded_by REFERENCES users(id) ON DELETE CASCADE` so orphan file rows cannot exist and deleting a user cascades to their files.
5. **`db.pragma('journal_mode = WAL')`** (`config/db.js:14`)
   - **Use:** Enables Write-Ahead Logging so concurrent reads (`GET /api/files`) never block writes (`POST /api/files`) and vice versa.
6. **`db.exec(...)`** (`config/db.js:19-40`)
   - **Parameter:** Raw multi-statement SQL string.
   - **Use:** Creates `users`, `files`, and index `idx_files_uploaded_by` (`ON files(uploaded_by)`) if they do not exist.
7. **Migration Check (`config/db.js:43-46`)**
   - `db.prepare('PRAGMA table_info(files)').all()` returns metadata objects for every column in `files`.
   - `fileColumns.some((col) => col.name === 'display_name')` checks if older DB files lack `display_name`; if missing, runs `ALTER TABLE files ADD COLUMN display_name TEXT;`.

---

## Part 2 — Global Middleware Pipeline (`server.js`)

Every single HTTP request entering your server travels top-to-bottom through [`server.js`](file:///C:/Users/ASUS/OneDrive/Desktop/File_Manager/server.js) until one handler sends a response (or passes an error).

```
Incoming HTTP Request
   │
   ▼
[server.js:22]  express.static(path.join(__dirname, 'public'))
   │  Matches a file inside public/ (e.g. /css/dashboard.css, /js/dashboard.js)?
   │  YES → sends static file & STOPS
   │  NO  → calls next()
   ▼
[server.js:26]  express.json()
   │  Is Content-Type "application/json"?
   │  YES → parses raw JSON string into req.body object, then calls next()
   │  NO  (e.g. GET or multipart/form-data) → skips without touching body, calls next()
   │  ERROR (malformed JSON) → calls next(SyntaxError) → jumps straight to Error Handler!
   ▼
[server.js:29]  app.use('/', viewRoutes)
   │  Matches GET /, /login, /register, or /dashboard?
   │  YES → sends HTML / redirects & STOPS
   │  NO  → calls next()
   ▼
[server.js:37]  app.use('/api/auth', authRoutes)
   │  URL starts with /api/auth?
   │  YES → strips '/api/auth' prefix and enters authRoutes.js
   │  NO  → calls next()
   ▼
[server.js:38]  app.use('/api/files', fileRoutes)
   │  URL starts with /api/files?
   │  YES → strips '/api/files' prefix and enters fileRoutes.js
   │  NO  → calls next()
   ▼
[server.js:41]  app.use('/api', (req, res) => res.status(404).json(...))
   │  Reached ONLY if URL started with /api and no route above matched → sends 404 JSON
   ▼
[server.js:47]  app.use((err, req, res, next) => { ... })
      Reached ONLY when any middleware/controller throws or calls next(err)
```

---

## Part 3 — View Routes

**Router mounted at:** `server.js:29` → [`routes/viewRoutes.js`](file:///C:/Users/ASUS/OneDrive/Desktop/File_Manager/routes/viewRoutes.js) → [`controllers/viewController.js`](file:///C:/Users/ASUS/OneDrive/Desktop/File_Manager/controllers/viewController.js)

### Journey & Functions Crossed

| Route | Route Entry | Controller Function | Parameters & Use |
|---|---|---|---|
| `GET /` | `viewRoutes.js:12` | Inline `(req, res) => res.redirect('/login')` | **`req`**: incoming Express request.<br>**`res`**: calls `res.redirect('/login')` (HTTP 302) to send the browser to `/login`. |
| `GET /login` | `viewRoutes.js:13` | `renderLogin(req, res)` (`viewController.js:4-6`) | Calls `res.sendFile(path.join(__dirname, '..', 'views', 'login.html'))` to stream the login page HTML. |
| `GET /register` | `viewRoutes.js:14` | `renderRegister(req, res)` (`viewController.js:8-10`) | Calls `res.sendFile(path.join(__dirname, '..', 'views', 'register.html'))` to stream the register page HTML. |
| `GET /dashboard` | `viewRoutes.js:15` | `renderDashboard(req, res)` (`viewController.js:12-14`) | Calls `res.sendFile(path.join(__dirname, '..', 'views', 'dashboard.html'))`. Note: HTML itself is public, and client JS checks `localStorage` for `token` while every data API call checks JWT via `authMiddleware`. |

*(Note: `viewRoutes.js:2` imports `authMiddleware`, though none of the 4 view routes apply it because browsers navigating to HTML pages don't attach an `Authorization: Bearer` header.)*

---

## Part 4 — Auth APIs

**Router mounted at:** `server.js:37` (`app.use('/api/auth', authRoutes)`)  
**Files crossed:** [`routes/authRoutes.js`](file:///C:/Users/ASUS/OneDrive/Desktop/File_Manager/routes/authRoutes.js) → [`controllers/authController.js`](file:///C:/Users/ASUS/OneDrive/Desktop/File_Manager/controllers/authController.js) → [`models/user.js`](file:///C:/Users/ASUS/OneDrive/Desktop/File_Manager/models/user.js) → [`config/db.js`](file:///C:/Users/ASUS/OneDrive/Desktop/File_Manager/config/db.js)

---

### Helper Functions Used by Auth (`controllers/authController.js`)

#### 1. `generateToken(userId)` (`authController.js:8-11`)
- **Parameter:**
  - `userId` (`number`): The user's primary key (`user.id`) from SQLite.
- **What it calls internally:** `jwt.sign({ id: userId }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '1d' })`
- **Returns:** Signed JWT string (`Header.Payload.Signature`).
- **Use:** Creates a stateless authentication token containing **only** `{ id }` (minimal data exposure) signed with HS256 (default algorithm of `jsonwebtoken` when using a string secret) and expiring in `30m` (from `.env`, or `'1d'` default).

#### 2. `validateCredentials(username, password)` (`authController.js:15-27`)
- **Parameters:**
  - `username` (`any`): Raw `req.body.username` sent by client.
  - `password` (`any`): Raw `req.body.password` sent by client.
- **Checks performed in order:**
  1. `typeof username !== 'string' || typeof password !== 'string'` → `'Username and password are required'` (blocks missing fields, numbers, objects, arrays, `null`).
  2. `username.trim().length < 3 || username.trim().length > 30` → `'Username must be 3-30 characters'`.
  3. `password.length < 6 || password.length > 72` → `'Password must be 6-72 characters'` (bcrypt silently ignores bytes past 72, so capping at 72 prevents truncation ambiguity).
- **Returns:** Error message `string` if invalid, or `null` if valid.
- **Use:** Keeps `register` clean and guarantees uniform `400 Bad Request` validation messages.

---

### Model Functions in `models/user.js` (`lines 1–35`)

Prepared SQL statements compiled once at module load:
- `insertUser` (`lines 5-7`): `'INSERT INTO users (username, password_hash) VALUES (?, ?)'`
- `selectByUsername` (`lines 8-10`): `'SELECT id, username, password_hash, created_at FROM users WHERE username = ?'`
- `selectById` (`lines 12-14`): `'SELECT id, username, created_at FROM users WHERE id = ?'` *(deliberately omits `password_hash`!)*

| Method | Parameters | Return Value | Use |
|---|---|---|---|
| `User.create(username, passwordHash)` (`lines 18-21`) | `username` (`string`, trimmed), `passwordHash` (`string`, bcrypt hash) | `{ id, username, created_at }` (via `selectById.get(result.lastInsertRowid)`) | Inserts user row using `insertUser.run(...)`, then fetches and returns the safe user record without `password_hash`. |
| `User.findByUsername(username)` (`lines 25-27`) | `username` (`string`) | `{ id, username, password_hash, created_at }` or `undefined` | Looks up user by unique username. Includes `password_hash` **only** so `login` can run `bcrypt.compare`. |
| `User.findById(id)` (`lines 30-32`) | `id` (`number`) | `{ id, username, created_at }` or `undefined` | Safe user lookup with no password hash. |

---

### API 1: `POST /api/auth/register`

**Full Journey:**
1. `server.js:22` (`express.static`) → no static file matches `/api/auth/register` → `next()`.
2. `server.js:26` (`express.json()`) → parses JSON body into `req.body` → `next()`.
3. `server.js:29` (`viewRoutes`) → no view matches → `next()`.
4. `server.js:37` (`authRoutes`) → matches `/register` (`authRoutes.js:8`) → calls `register(req, res)`.
5. **`register(req, res)` (`authController.js:30-61`):**
   - **Parameters:** `req` (contains `req.body`), `res`.
   - **Step A:** Extracts `{ username, password } = req.body || {}` (safe destructuring if `req.body` is undefined).
   - **Step B:** Calls `validateCredentials(username, password)` → if non-null error string, immediately returns `400 { message: error }`.
   - **Step C:** Trims whitespace: `cleanUsername = username.trim()`.
   - **Step D:** Calls `User.findByUsername(cleanUsername)` → if row exists, returns `409 { message: 'Username already taken' }`.
   - **Step E:** Calls `await bcrypt.hash(password, SALT_ROUNDS)` (`SALT_ROUNDS = 10` = `2^10 = 1024` cost rounds, runs on Libuv worker thread pool so event loop doesn't block).
   - **Step F:** Calls `User.create(cleanUsername, passwordHash)` inside `try/catch`. If two concurrent requests pass Step D simultaneously, SQLite's `UNIQUE` constraint throws `err.code === 'SQLITE_CONSTRAINT_UNIQUE'` → caught and returns `409`. Any other error is re-thrown to Express 5's error handler.
   - **Step G:** Calls `generateToken(user.id)` and responds **`201 Created`** with `{ token, user: { id: user.id, username: user.username } }`.

---

### API 2: `POST /api/auth/login`

**Full Journey:**
1. `server.js:22` (`express.static`) → skips → `server.js:26` (`express.json()`) → parses JSON → `server.js:29` (`viewRoutes`) → skips → `server.js:37` (`authRoutes`).
2. `authRoutes.js:11-12`: Matches `router.post('/login', authLimiter, login)` — passes through **two** handlers in order:
   - **`authLimiter(req, res, next)` (`authRoutes.js:11`):** Created by `rateLimit({ windowMs: 15 * 60 * 1000, max: 10 })`. Tracks request count per IP over a 15-minute window. If `> 10` requests, blocks with **`429 Too Many Requests`** and `login` never runs. Otherwise calls `next()`.
3. **`login(req, res)` (`authController.js:64-84`):**
   - **Parameters:** `req`, `res`.
   - **Step A:** Validates types & presence (`typeof username !== 'string' || typeof password !== 'string' || !username || !password`) → if invalid, returns `400 { message: 'Username and password are required' }`.
   - **Step B:** Calls `User.findByUsername(username.trim())`.
   - **Step C:** If `user` exists, runs `await bcrypt.compare(password, user.password_hash)` (timing-safe comparison); if `user` doesn't exist, sets `passwordOk = false`.
   - **Step D:** If `!passwordOk`, returns **`401 Unauthorized`** with generic `'Invalid username or password'` (prevents user enumeration).
   - **Step E:** Calls `generateToken(user.id)` and responds **`200 OK`** with `{ token, user: { id: user.id, username: user.username } }` (hand-built object — never leaks `password_hash`).

---

## Part 5 — Shared Security Gate & Upload Engine (`/api/files/*`)

Every request under `/api/files` enters [`routes/fileRoutes.js`](file:///C:/Users/ASUS/OneDrive/Desktop/File_Manager/routes/fileRoutes.js) (mounted at `server.js:38`).

The **very first** middleware registered on this router (`fileRoutes.js:62`) is:
```javascript
router.use(authMiddleware);
```
Because it runs *before* `upload.single('file')` and *before* every route handler, an unauthenticated attacker is stopped at `authMiddleware` **before Multer touches the disk**.

---

### Function 1: `authMiddleware(req, res, next)` (`middleware/authMiddleware.js:6-29`)
- **Parameters:**
  - `req` (`Request`): Express request object (reads `req.headers.authorization`).
  - `res` (`Response`): Express response object (used to send `401` if auth fails).
  - `next` (`NextFunction`): Callback to hand control to the next middleware/controller when verified.
- **Step-by-Step Execution:**
  1. Reads `header = req.headers.authorization`.
  2. Checks `!header || !header.startsWith('Bearer ')` → if missing or wrong scheme (e.g., `Basic`), stops with `401 { message: 'Authentication required' }`.
  3. Extracts `token = header.slice(7).trim()` (`'Bearer '` is 7 characters). If empty after trimming, stops with `401 { message: 'Authentication required' }`.
  4. Calls `jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] })`:
     - Verifies cryptographic signature against `JWT_SECRET`.
     - Verifies `exp` claim is not expired.
     - **Algorithm pinning (`{ algorithms: ['HS256'] }`)** prevents `alg: none` or public-key/HMAC confusion attacks.
  5. Attaches **`req.user = { id: decoded.id }`** — downstream controllers read **only** `req.user.id`, never trusting any user ID from `req.body` or `req.params`.
  6. Calls `next()` to proceed to Multer or the file controller.
  7. In `catch (err)`: if `err.name === 'TokenExpiredError'`, returns `401 { message: 'Token expired, please log in again' }`; otherwise `401 { message: 'Invalid token' }`.

---

### Function 2: Multer Pipeline (`upload.single('file')`, `routes/fileRoutes.js:35-56`)

Used **only** on `POST /api/files` (`line 64`) and `PUT /api/files/:id` (`line 67`).

When Multer runs on a `multipart/form-data` request, it crosses these 3 callbacks/configs:

1. **`fileFilter(req, file, cb)` (`fileRoutes.js:43-50`)**
   - **Parameters:**
     - `req`: Express request.
     - `file`: Metadata parsed from multipart part headers (`{ fieldname, originalname, encoding, mimetype }`).
     - `cb(err, acceptBoolean)`: Multer callback.
   - **Execution & Use:** Checks `ALLOWED_TYPES[file.mimetype]` (9 allowed types: png, jpeg, gif, webp, pdf, txt, csv, docx, xlsx).
     - If not in whitelist: creates `new Error('File type not allowed')`, sets `err.status = 400`, calls `cb(err)` → aborts upload and jumps directly to `server.js:47` Central Error Handler!
     - If allowed: calls `cb(null, true)` so Multer proceeds to save the stream to disk.

2. **`storage.destination(req, file, cb)` (`fileRoutes.js:36`)**
   - **Parameters:** `req`, `file`, `cb(err, destinationPath)`.
   - **Execution & Use:** Calls `cb(null, UPLOAD_DIR)` — tells Multer to write the file inside `<project_root>/uploads`.

3. **`storage.filename(req, file, cb)` (`fileRoutes.js:38-40`)**
   - **Parameters:** `req`, `file`, `cb(err, filename)`.
   - **Execution & Use:** Calls `cb(null, crypto.randomUUID() + ALLOWED_TYPES[file.mimetype])`.
     - `crypto.randomUUID()` generates a cryptographically random 36-char UUID (e.g., `3725240b-3b2d-4f5f-a820-1f5053b27d60`) so two users uploading `photo.jpg` never collide and path traversal (`../../server.js`) is impossible.
     - Extension comes strictly from our `ALLOWED_TYPES` map, **never** from `file.originalname`.

4. **`limits` (`fileRoutes.js:55`)**
   - `{ fileSize: MAX_FILE_SIZE_MB * 1024 * 1024, files: 1 }` (`5 MB` from `.env`, max 1 file per request).
   - If exceeded mid-stream, Multer deletes the partial temp file, throws a `multer.MulterError` (`code: 'LIMIT_FILE_SIZE'`), and `server.js:49-54` catches it and returns **`413 File is too large`**.

When Multer finishes successfully, it sets:
- `req.file` = `{ fieldname, originalname, mimetype, destination, filename, path, size }` (or `undefined` if no file was sent)
- `req.body` = text fields from the multipart form (e.g., `req.body.display_name`)

---

## Part 6 — File APIs (`controllers/fileController.js` + `models/file.js`)

### Shared Helper Functions in `controllers/fileController.js` (`lines 1–38`)

| Function & Line | Parameters | Return Value | Use |
|---|---|---|---|
| `toIso(sqliteDate)` (`line 10`) | `sqliteDate` (`string`, e.g. `'2026-11-20 01:33:00'`) | ISO-8601 UTC string (`'2026-11-20T01:33:00Z'`) | SQLite's `datetime('now')` omits `'T'` and `'Z'`. Without `'Z'`, browsers parse the timestamp as local time instead of UTC. |
| `toPublic(file)` (`lines 13-20`) | `file` (`object` — DB row from `files`) | `{ id, original_name, display_name, mime_type, size, uploaded_at }` | Response sanitizer/DTO. Falls back `display_name \|\| original_name`, converts `uploaded_at` with `toIso()`, and **deliberately strips** internal `path`, `stored_name`, and `uploaded_by`. |
| `resolveStoredPath(storedPath)` (`lines 23-26`) | `storedPath` (`string`, e.g. `'uploads/uuid.jpg'`) | Absolute path string or `null` | Resolves `path.resolve(ROOT_DIR, storedPath)` and checks `absolute.startsWith(UPLOAD_DIR + path.sep)`. Prevents directory-traversal reads/deletes outside `uploads/`. |
| `fixFilenameEncoding(name)` (`line 30`) | `name` (`string`, raw `req.file.originalname`) | UTF-8 string | Multer/Busboy decodes multipart filenames as `latin1` by default, garbling UTF-8 names (accents/Hindi). Re-interprets raw bytes as UTF-8. |
| `parseId(value)` (`line 33`) | `value` (`string`, i.e. `req.params.id`) | Positive integer `number` or `null` | Regex `/^\d+$/` ensures URL `:id` is strictly digits before querying SQLite (`'abc'`, `'-5'`, `'1;DROP'` become `null` → fast `404`). |

---

### Model Functions in `models/file.js` (`lines 1–105`)

Prepared statements compiled at module load (`lines 3-30`):
- `insertFile` — `INSERT INTO files (...) VALUES (@original_name, ...)`
- `selectByUser` — `SELECT * FROM files WHERE uploaded_by = ? ORDER BY uploaded_at DESC, id DESC`
- `selectByIdAndUser` — `SELECT * FROM files WHERE id = ? AND uploaded_by = ?`
- `deleteByIdAndUser` — `DELETE FROM files WHERE id = ? AND uploaded_by = ?`
- `updateFileQuery` — `UPDATE files SET ... COALESCE(@field, field) ... WHERE id = @id AND uploaded_by = @uploaded_by`

| Method & Lines | Parameters | Return Value | Use |
|---|---|---|---|
| `File.create(data)` (`lines 41-44`) | `data`: `{ original_name, display_name, stored_name, mime_type, size, path, uploaded_by }` | Newly inserted `files` row object | Executes `insertFile.run(data)` and fetches the full row (including auto-generated `id` and `uploaded_at`) via `result.lastInsertRowid`. |
| `File.findByUser(userId)` (`lines 47-49`) | `userId` (`number`) | Array of file rows | Returns all files for a user (ordered newest first). |
| `File.findByUserFiltered(userId, opts)` (`lines 53-74`) | `userId` (`number`), `opts`: `{ search, type, sort, order }` | Array of matching file rows | Dynamically builds a safe SQL query for `GET /api/files` query params: whitelists `sort` against `SORT_COLUMNS` (`name`, `size`, `type`, `uploaded`), sanitizes `order` (`'asc'` vs `'DESC'`), and binds `search` (`LIKE %...%`) & `type` (`= ?`) using `?` placeholders. |
| `File.findByIdAndUser(id, userId)` (`lines 77-79`) | `id` (`number`), `userId` (`number`) | File row object or `undefined` | **IDOR defense:** Returns `undefined` both when `id` doesn't exist AND when it belongs to another user. |
| `File.updateByIdAndUser(id, userId, data)` (`lines 82-97`) | `id` (`number`), `userId` (`number`), `data` (partial update fields) | Updated file row or `null` | Converts missing fields with `?? null` so SQLite's `COALESCE(@field, field)` keeps existing column values untouched while updating `uploaded_at = datetime('now')`. |
| `File.deleteByIdAndUser(id, userId)` (`lines 100-102`) | `id` (`number`), `userId` (`number`) | `boolean` (`changes > 0`) | Atomically deletes the row only if both `id` and `uploaded_by` match. |

---

### API 3: `POST /api/files` (Upload File)

**Full Journey:**
1. `server.js:22` (`express.static`) → no match → `server.js:26` (`express.json()`) → skips because Content-Type is `multipart/form-data` → `server.js:29` (`viewRoutes`) → skips → `server.js:37` (`authRoutes`) → skips → `server.js:38` (`fileRoutes`).
2. `fileRoutes.js:62`: **`authMiddleware(req, res, next)`** verifies `Authorization: Bearer <token>`, sets `req.user = { id }`, calls `next()`.
3. `fileRoutes.js:64`: **`upload.single('file')`** runs `fileFilter` → `storage.destination` → `storage.filename` → streams file bytes onto `uploads/<uuid>.<ext>` (checking 5 MB limit) → populates `req.file` & `req.body` → calls `next()`.
4. **`uploadFile(req, res)` (`fileController.js:40-68`):**
   - If `!req.file`, returns `400 { message: 'No file uploaded (use the field name "file")' }`.
   - Calls `fixFilenameEncoding(req.file.originalname).slice(0, 255)` → fixes UTF-8 characters and caps at 255 chars.
   - Picks `displayName` from `req.body?.name || req.body?.display_name` (trimmed, max 255 chars), or falls back to `rawOriginalName`.
   - Calls `File.create({ ..., path: path.posix.join('uploads', req.file.filename), uploaded_by: req.user.id })` (`path.posix.join` guarantees forward slashes `'uploads/...'` even on Windows).
   - **Orphan-file safety (`catch` block, lines 63-67):** If `File.create(...)` fails, calls `await fs.promises.unlink(req.file.path).catch(() => {})` so no unreferenced file remains on disk, then re-throws `err` to Express 5's error handler.
   - Calls `toPublic(saved)` (→ calls `toIso(saved.uploaded_at)`) and returns **`201 Created`**.

---

### API 4: `GET /api/files` (List, Search, Filter & Sort Files)

**Full Journey:**
1. `server.js:22` (`express.static`) → `server.js:26` (`express.json()`) → `server.js:29` (`viewRoutes`) → `server.js:37` (`authRoutes`) → `server.js:38` (`fileRoutes`).
2. `fileRoutes.js:62`: **`authMiddleware(req, res, next)`** verifies JWT and sets `req.user = { id }`.
3. `fileRoutes.js:65`: Matches `router.get('/', listFiles)` (no Multer on GET).
4. **`listFiles(req, res)` (`fileController.js:76-80`):**
   - Reads `{ search, type, sort, order } = req.query` (e.g., `?search=photo&type=image/jpeg&sort=size&order=desc`).
   - Calls `File.findByUserFiltered(req.user.id, { search, type, sort, order })` → whitelists `sort` via `SORT_COLUMNS`, binds `userId`, `search`, `type` safely via `?` placeholders, runs `db.prepare(sql).all(...params)`.
   - Maps results through `files.map(toPublic)` (→ `toIso` per row) and returns **`200 OK`** JSON array.

---

### API 5: `GET /api/files/:id/download` (Download File)

**Full Journey:**
1. `server.js` middleware → `fileRoutes.js:62` **`authMiddleware`** (`req.user = { id }`) → `fileRoutes.js:66` `router.get('/:id/download', downloadFile)`.
2. **`downloadFile(req, res)` (`fileController.js:83-105`):**
   - Calls `parseId(req.params.id)` → if non-numeric, `id` is `null`.
   - Short-circuits `id && File.findByIdAndUser(id, req.user.id)` → enforces ownership (IDOR check). If missing or owned by another user, returns **`404 { message: 'File not found' }`**.
   - Calls `resolveStoredPath(file.path)` + `fs.existsSync(absolutePath)` → verifies path stays inside `uploads/` and the physical file exists on disk; otherwise returns **`404 { message: 'File is missing on the server' }`**.
   - Preserves extension (`path.extname(file.original_name)`): if the user renamed `display_name` without an extension (e.g., `"My Photo"`), appends `.jpg` automatically so OS opens it properly.
   - Calls Express's `res.download(absolutePath, downloadFilename, callback)` which sets `Content-Disposition: attachment; filename="..."` and streams the file from disk to the client.

---

### API 6: `PUT /api/files/:id` (Update Display Name and/or Replace File)

**Full Journey:**
1. `server.js` middleware → `fileRoutes.js:62` **`authMiddleware`** → `fileRoutes.js:67` **`upload.single('file')`** (note: Multer runs *before* checking `:id`!).
2. **`updateFile(req, res)` (`fileController.js:108-171`):**
   - Calls `parseId(req.params.id)` and `File.findByIdAndUser(id, req.user.id)`.
   - **Cleanup if record not found (`lines 111-116`):** Because Multer already saved `req.file` to disk if one was attached, deletes that temp upload (`await fs.promises.unlink(req.file.path).catch(() => {})`) and returns **`404`**.
   - Extracts `rawDisplayName = req.body?.name ?? req.body?.display_name`; if non-empty string, sets `updateData.display_name` (trimmed, max 255).
   - Calls `resolveStoredPath(existingFile.path)` to remember `oldAbsolutePath` for cleanup later.
   - If `req.file` was uploaded:
     - Calls `fixFilenameEncoding(req.file.originalname).slice(0, 255)`
     - Populates `original_name`, `stored_name`, `mime_type`, `size`, and `path` (`path.posix.join('uploads', req.file.filename)`).
     - Syncs `display_name` to the new original name if user didn't give a new `display_name` and hadn't customized the old one.
   - If `Object.keys(updateData).length === 0`, returns **`400 { message: 'No update data provided ...' }`**.
   - Calls `File.updateByIdAndUser(id, req.user.id, updateData)` (uses SQLite `COALESCE` for partial update).
   - **Old-file cleanup (`lines 156-162`):** If replacement file succeeded, deletes `oldAbsolutePath` via `fs.promises.unlink` (ignoring `ENOENT`).
   - **Rollback on DB error (`lines 151, 165-169`):** If update fails/throws and a new file was uploaded, deletes the newly uploaded file so no orphan remains.
   - Responds **`200 OK`** with `toPublic(updated)` (→ `toIso`).

---

### API 7: `DELETE /api/files/:id` (Delete File)

**Full Journey:**
1. `server.js` middleware → `fileRoutes.js:62` **`authMiddleware`** → `fileRoutes.js:68` `router.delete('/:id', deleteFile)`.
2. **`deleteFile(req, res)` (`fileController.js:174-197`):**
   - Calls `parseId(req.params.id)` + `File.findByIdAndUser(id, req.user.id)` → returns **`404`** if invalid ID, non-existent, or owned by someone else.
   - Calls `File.deleteByIdAndUser(id, req.user.id)` to remove the SQLite row **first** (so DB never points to a deleted file).
   - Calls `resolveStoredPath(file.path)` to safely build `absolutePath` inside `uploads/`.
   - Calls `await fs.promises.unlink(absolutePath)` asynchronously (ignores `ENOENT` if file was already absent on disk; logs other FS errors without failing the response since DB record is already gone).
   - Responds **`200 OK`** with `{ message: 'File deleted' }`.

---

## Part 7 — 404 Catch-All & Central Error Handler

### 1. Unknown API 404 Handler (`server.js:41-43`)
```javascript
app.use('/api', (req, res) => {
  res.status(404).json({ message: 'Route not found' });
});
```
- **When reached:** Any request whose URL starts with `/api` and was **not** handled by `authRoutes` or `fileRoutes` (e.g., `GET /api/unknown` or `PATCH /api/files/1`).
- **Use:** Returns clean JSON (`404 { message: 'Route not found' }`) instead of Express's default HTML `Cannot GET ...` page.

### 2. Central Error Handler (`server.js:47-60`)
```javascript
app.use((err, req, res, next) => { ... });
```
- **Parameters (MUST be 4 arguments so Express treats it as an error middleware):**
  1. `err` — Error thrown synchronously, rejected from an `async` handler (auto-caught in **Express 5**!), or passed via `next(err)` / Multer `cb(err)`.
  2. `req` — Express request.
  3. `res` — Express response.
  4. `next` — Next middleware reference (unused, kept to preserve 4-argument `.length === 4`).
- **Decision Flow:**
  1. `if (err instanceof multer.MulterError)`:
     - `err.code === 'LIMIT_FILE_SIZE'` → **`413`** `{ message: 'File is too large' }`.
     - Other Multer error (e.g., unexpected field name `'avatar'` instead of `'file'`, or `> 1` file) → **`400`** `{ message: 'Upload error: ...' }`.
  2. Otherwise reads `status = err.status || 500`:
     - Example: `fileFilter` sets `err.status = 400` → returns **`400`** `{ message: 'File type not allowed' }`.
     - `express.json()` invalid JSON body sets `err.status = 400` → returns **`400`**.
     - Unexpected crash (`status >= 500`) → logs full error to server console (`console.error(err)`) and sends generic **`500 { message: 'Server error' }`** so stack traces/paths never leak to clients.

---

## Part 8 — Master Function Reference Table

| File | Function / Method | Parameters | Purpose |
|---|---|---|---|
| `config/db.js` | Startup init (`lines 6-46`) | `DB_PATH` (env) | Opens SQLite, sets `foreign_keys=ON` & `journal_mode=WAL`, creates tables/index, migrates `display_name`. |
| `middleware/authMiddleware.js` | `authMiddleware` | `(req, res, next)` | Extracts Bearer JWT, verifies HS256 signature & expiry, sets `req.user = { id }`. |
| `controllers/viewController.js` | `renderLogin` | `(req, res)` | Sends `views/login.html`. |
| `controllers/viewController.js` | `renderRegister` | `(req, res)` | Sends `views/register.html`. |
| `controllers/viewController.js` | `renderDashboard` | `(req, res)` | Sends `views/dashboard.html`. |
| `controllers/authController.js` | `generateToken` | `(userId)` | Signs JWT `{ id: userId }` with `JWT_SECRET` & expiry. |
| `controllers/authController.js` | `validateCredentials` | `(username, password)` | Validates types, username length (3–30), password length (6–72). |
| `controllers/authController.js` | `register` | `(req, res)` | Registers user, hashes password with bcrypt, creates row, returns 201 + JWT. |
| `controllers/authController.js` | `login` | `(req, res)` | Verifies credentials with `bcrypt.compare`, returns 200 + JWT (or 401 generic error). |
| `models/user.js` | `User.create` | `(username, passwordHash)` | Inserts user and returns safe row (no `password_hash`). |
| `models/user.js` | `User.findByUsername` | `(username)` | Fetches user row including `password_hash` for login check. |
| `models/user.js` | `User.findById` | `(id)` | Fetches safe user row by ID. |
| `routes/authRoutes.js` | `authLimiter` | IP window (15m, max 10) | Rate-limits `POST /api/auth/login` against brute force. |
| `routes/fileRoutes.js` | `storage.destination` | `(req, file, cb)` | Directs Multer to save files in `uploads/`. |
| `routes/fileRoutes.js` | `storage.filename` | `(req, file, cb)` | Names saved files `<UUID><trusted_ext>`. |
| `routes/fileRoutes.js` | `fileFilter` | `(req, file, cb)` | Allows only MIME types in `ALLOWED_TYPES`, else `400` error. |
| `controllers/fileController.js` | `toIso` | `(sqliteDate)` | Converts SQLite UTC datetime to ISO string ending in `'Z'`. |
| `controllers/fileController.js` | `toPublic` | `(file)` | Strips server-internal fields (`path`, `stored_name`, `uploaded_by`). |
| `controllers/fileController.js` | `resolveStoredPath` | `(storedPath)` | Resolves path and ensures it stays inside `uploads/` (path-traversal guard). |
| `controllers/fileController.js` | `fixFilenameEncoding` | `(name)` | Fixes UTF-8 filenames parsed as `latin1` by Multer. |
| `controllers/fileController.js` | `parseId` | `(value)` | Validates `:id` param is strictly positive digits. |
| `controllers/fileController.js` | `uploadFile` | `(req, res)` | Saves uploaded file metadata to SQLite; cleans orphan disk file on DB error. |
| `controllers/fileController.js` | `listFiles` | `(req, res)` | Reads `req.query` (`search`, `type`, `sort`, `order`) and returns user's files. |
| `controllers/fileController.js` | `downloadFile` | `(req, res)` | Verifies ownership & file existence, preserves extension, streams file via `res.download`. |
| `controllers/fileController.js` | `updateFile` | `(req, res)` | Updates display name and/or replaces file on disk; cleans up old or rolled-back file. |
| `controllers/fileController.js` | `deleteFile` | `(req, res)` | Deletes DB record (owner check) then removes file from `uploads/`. |
| `models/file.js` | `File.create` | `(data)` | Inserts file metadata row and returns created row. |
| `models/file.js` | `File.findByUser` | `(userId)` | Returns all files belonging to `userId`. |
| `models/file.js` | `File.findByUserFiltered` | `(userId, { search, type, sort, order })` | Runs safe filtered/sorted query for `GET /api/files` query params. |
| `models/file.js` | `File.findByIdAndUser` | `(id, userId)` | Ownership-checked single file lookup (IDOR protection). |
| `models/file.js` | `File.updateByIdAndUser` | `(id, userId, data)` | Partial update using SQLite `COALESCE`. |
| `models/file.js` | `File.deleteByIdAndUser` | `(id, userId)` | Ownership-checked row deletion. |
| `server.js` | 404 handler (`line 41`) | `(req, res)` | Returns JSON 404 for unknown `/api/*` routes. |
| `server.js` | Error handler (`line 47`) | `(err, req, res, next)` | Handles `MulterError` (413/400), status errors, and masks 500s. |
