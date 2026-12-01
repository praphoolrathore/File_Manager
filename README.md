# File Manager REST API (Express 5 + SQLite + JWT + Multer + Jest)

A secure, production-structured **File Manager REST API** with a lightweight Vanilla HTML/CSS/JS frontend, built following the **Model-View-Controller (MVC)** architectural pattern.

Users can register, log in, log out (with server-side JWT revocation), upload files to local disk, store file metadata in SQLite, search/filter/sort via query parameters, download, update/replace, and delete **their own** files with strict ownership isolation.

---

## Tech Stack

- **Runtime & Framework:** Node.js (v22+), Express `^5.3.0`
- **Database:** SQLite via `better-sqlite3` (`^13.2.0`, WAL mode & Foreign Keys enabled)
- **Authentication & Security:** `jsonwebtoken` (HS256 pinning + SQLite token revocation on logout), `bcryptjs` (10 salt rounds), `express-rate-limit` (brute-force protection on `/login`)
- **File Uploads:** `multer` (`^2.5.0`, disk storage with UUID renaming, MIME whitelist, 5 MB cap)
- **Testing:** `jest` (`^30.5.2`) + `supertest` (`^7.3.2`)
- **Frontend:** Multi-page Vanilla HTML5, CSS3, and JavaScript (direct `fetch()` calls, debounced search, BFCache/Back-button logout guard)

---

## Project Structure (MVC + Middleware + Utils + Tests)

```text
File_Manager/
├── config/
│   └── db.js                 # Opens SQLite (WAL + FK pragmas) & creates tables/indexes
├── controllers/              # [C] Request orchestration & business logic
│   ├── authController.js     # Register, login, and server-side JWT logout
│   ├── fileController.js     # Upload, list/filter, download, update/replace, delete
│   └── viewController.js     # Serves HTML views (no-cache headers on /dashboard)
├── middleware/
│   └── authMiddleware.js     # Verifies Bearer JWT (HS256) & rejects revoked tokens
├── models/                   # [M] Prepared-statement SQLite queries only
│   ├── user.js               # User creation & lookup (never exposes password_hash)
│   ├── file.js               # File CRUD, ownership checks, safe query filtering & sorting
│   └── revokedToken.js       # Blacklists logged-out JWTs & prunes expired entries
├── routes/                   # Maps HTTP method + URL to middlewares & controllers
│   ├── authRoutes.js         # /api/auth/* (with rate limiting & logout protection)
│   ├── fileRoutes.js         # /api/files/* (authMiddleware + Multer upload config)
│   └── viewRoutes.js         # /, /login, /register, /dashboard
├── utils/                    # Reusable validation, token, path & file helpers
│   ├── authHelpers.js        # SALT_ROUNDS, generateToken(), validateCredentials()
│   └── fileHelpers.js        # ALLOWED_TYPES, toIso(), toPublic(), resolveStoredPath(),
│                             # fixFilenameEncoding(), parseId(), safeUnlink()
├── views/                    # [V] Dedicated HTML pages
│   ├── login.html
│   ├── register.html
│   └── dashboard.html
├── public/                   # Static assets served via express.static()
│   ├── css/                  # login.css, register.css, dashboard.css
│   └── js/                   # login.js, register.js, dashboard.js
├── tests/
│   └── auth.test.js          # 14 Jest + Supertest integration tests for POST /api/files
├── docs/
│   └── Revision.md           # Concept notes, architecture diagrams & Q&A revision guide
├── uploads/                  # Local disk directory for UUID-renamed uploaded files
├── data/                     # SQLite database storage (app.db)
├── .env                      # Environment variables (ignored by git)
├── package.json
└── server.js                 # Express entry point, middleware pipeline & error handler
```

---

## Setup & Running Locally

### 1. Prerequisites
- **Node.js 20+** (tested on Node v22)

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure `.env`
Create a `.env` file in the project root:
```env
PORT=5000
DB_PATH=./data/app.db
JWT_SECRET=replace_with_a_long_random_secret_string
JWT_EXPIRES_IN=30m
MAX_FILE_SIZE_MB=5
```

### 4. Start the Server
```bash
# Start server
npm start

# Or start with auto-reload during development
npm run dev
```

Open **`http://localhost:5000`** in your browser (redirects to `/login`).

---

## API Reference

### Authentication Endpoints (`/api/auth`)

| Method | Endpoint | Auth | Rate Limit | Request Body / Notes |
|---|---|---|---|---|
| `POST` | `/api/auth/register` | No | — | JSON `{ "username": "3-30 chars", "password": "6-72 chars" }` → `201` `{ token, user }` |
| `POST` | `/api/auth/login` | No | 10 req / 15 min | JSON `{ "username": "...", "password": "..." }` → `200` `{ token, user }` |
| `POST` | `/api/auth/logout` | `Bearer <token>` | — | Revokes active JWT in `revoked_tokens` → `200` `{ "message": "Logged out successfully" }` |

### File Management Endpoints (`/api/files`)
> All `/api/files` routes require `Authorization: Bearer <token>` (`authMiddleware` runs before Multer).

| Method | Endpoint | Body / Query Params | Description |
|---|---|---|---|
| `POST` | `/api/files` | `multipart/form-data`: `file` *(required)*, `display_name` or `name` *(optional)* | Validates MIME & size (max 5 MB), saves file with UUID name to `uploads/`, stores metadata in SQLite (`201`) |
| `GET` | `/api/files` | Optional query params: `?search=`, `?type=`, `?sort=name\|size\|type\|uploaded`, `?order=asc\|desc` | Lists files owned by the authenticated user with safe search, filter & sort (`200`) |
| `GET` | `/api/files/:id/download` | Path param `:id` | Verifies ownership & disk existence, preserves file extension, streams attachment (`200`) |
| `PUT` | `/api/files/:id` | Path param `:id`; `multipart/form-data` or JSON: `display_name`/`name`, optional replacement `file` | Partially updates metadata via SQL `COALESCE` and/or swaps physical file cleanly (`200`) |
| `DELETE` | `/api/files/:id` | Path param `:id` | Removes SQLite row first (owner check), then unlinks file from `uploads/` (`200`) |

### Page Routes (`/`)
- `GET /` → redirects to `/login`
- `GET /login` → serves `views/login.html`
- `GET /register` → serves `views/register.html`
- `GET /dashboard` → serves `views/dashboard.html` with `Cache-Control: no-store` headers

---

## Security & Engineering Highlights

1. **Authentication & Logout Revocation:**
   - Passwords hashed with `bcryptjs` (`SALT_ROUNDS = 10`, timing-safe comparison, generic login errors to prevent user enumeration).
   - JWTs pinned to `HS256` (`algorithms: ['HS256']`) to block `alg: none` attacks; logged-out tokens are persisted in SQLite `revoked_tokens` (with an `expires_at` index for auto-pruning) and rejected by `authMiddleware`.
2. **File Upload Hardening:**
   - `authMiddleware` executes **before** Multer so unauthenticated requests never write to disk.
   - Allowed MIME whitelist (`png`, `jpg`, `gif`, `webp`, `pdf`, `txt`, `csv`, `docx`, `xlsx`) with server-chosen extensions + `crypto.randomUUID()` filenames (no collisions or path traversal).
   - UTF-8 filename recovery (`fixFilenameEncoding`), `resolveStoredPath()` containment guard, and automatic orphan-file cleanup (`safeUnlink`) if a database write fails.
3. **Database & Query Safety:**
   - SQLite `PRAGMA foreign_keys = ON` (`ON DELETE CASCADE`) and `PRAGMA journal_mode = WAL` for non-blocking concurrent reads/writes.
   - Prepared statements (`?` and `@param` bindings) across all models, strict `WHERE id = ? AND uploaded_by = ?` IDOR ownership checks, and whitelisted `ORDER BY` columns (`SORT_COLUMNS`).
4. **Centralized Error Handling & UI Safeguards:**
   - Express 5 auto-forwards async errors to the 4-argument handler in `server.js` (mapping `LIMIT_FILE_SIZE` to `413`, Multer/filter errors to `400`, and masking `500` internals).
   - Dashboard search is debounced (`350ms`), and Back-button access after logout is blocked via `no-store` headers + `pageshow` session checks + `window.location.replace()`.

---

## Automated Testing (`Jest` + `Supertest`)

Run the test suite:
```bash
npm test
```

* Runs `jest --runInBand --detectOpenHandles` (`--runInBand` runs tests sequentially so SQLite has zero lock contention; `require.main === module` in `server.js` prevents `app.listen()` from binding a port during tests).
* [`tests/auth.test.js`](tests/auth.test.js) runs **14 integration tests** covering the **Upload API (`POST /api/files`)**:
  - **Auth Guard (4 tests):** missing header, invalid/forged token, expired token, revoked/logged-out token (`401`)
  - **Valid Uploads & Storage (5 tests):** text upload + custom `display_name` + SQLite row & physical disk byte verification + `toPublic()` sanitization, image upload without `display_name`, `name` alias, whitespace trim & 255-char cap, and UTF-8 filename preservation (`201`)
  - **Validation & Multer Limits (5 tests):** missing file (`400`), wrong field name (`400`), disallowed `.js` MIME type (`400`), file > 5 MB (`413`), and multiple files (`400`)
* `afterAll()` cleans up every uploaded test file from `uploads/` and removes temporary test users/tokens from SQLite.

---

## Additional Project Docs
- [`docs/Revision.md`](docs/Revision.md) — Detailed Q&A revision notes with flowcharts
- [`docs/API_FLOW_AND_FUNCTIONS.md`](docs/API_FLOW_AND_FUNCTIONS.md) — Step-by-step request pathways from `server.js`
- [`docs/LEARNING_GUIDE.md`](docs/LEARNING_GUIDE.md) — Beginner-to-pro study guide
- [`docs/MENTOR_QA.md`](docs/MENTOR_QA.md) — Mentor interview Q&A bank
