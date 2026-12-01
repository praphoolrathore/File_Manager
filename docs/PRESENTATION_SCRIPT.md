# 🎤 Project Presentation Script
### File Manager — Node.js REST API with JWT Auth, MVC, SQLite & Jest

> **How to use this:** Read each section OUT LOUD before your presentation. The parts in `[ ]` are your actions. The rest is what you say. Speak slowly and confidently — you built this.

---

## ⏱️ Timing Guide
| Section | Time |
|---|---|
| Introduction | 1 min |
| Project Structure (MVC) | 2 min |
| Live Demo | 5–6 min |
| Technical Deep Dive | 3 min |
| Tests | 1 min |
| Query Params | 1 min |
| Wrap Up | 30 sec |
| **Total** | **~15 min** |

---

## 🟢 PART 1 — Introduction (1 minute)

> *Stand straight, make eye contact, speak clearly.*

---

**"Good [morning/afternoon], ma'am.**

**The project I've built is a File Manager REST API.**

A user can:
- Register and log in securely using JWT authentication
- Upload files — which are saved on the local disk
- View, update, and delete those files
- And the file metadata — like name, type, size, and upload time — is stored in a SQLite database

I've used **Express.js** as the web framework, **Multer** for file uploads, **better-sqlite3** as the database, **bcryptjs** for password hashing, and **jsonwebtoken** for authentication.

The project also has a **frontend** — two HTML pages: a login/register page and a dashboard — so I can show you everything working end to end.

Let me start by showing you the **project structure**."

---

## 🟡 PART 2 — Project Structure / MVC (2 minutes)

> *Open VS Code or your terminal. Show the folder tree.*
> *Run:* `tree /F /A` *or just show the Explorer sidebar.*

---

**"This project follows the MVC architecture — Model, View, Controller.**

Let me walk you through it:

**`server.js`** — This is the entry point. It sets up Express, registers all the middleware, connects routes, and starts the server.

**`config/db.js`** — This opens the SQLite database file, sets two important pragmas — foreign keys ON, and WAL mode — and creates the tables if they don't exist.

**`models/`** — This is the **Model** layer. These files only talk to the database. `user.js` handles user queries, `file.js` handles file queries. No HTTP logic here — no req, no res.

**`controllers/`** — This is the **Controller** layer. This is where the business logic lives. `authController.js` handles register and login. `fileController.js` handles upload, list, download, update, and delete.

**`routes/`** — Routes just map URLs to controllers. `authRoutes.js` maps `/api/auth/*`. `fileRoutes.js` maps `/api/files/*`.

**`middleware/authMiddleware.js`** — This runs before every protected route and verifies the JWT token.

**`views/`** — These are the HTML pages — the **View** layer. `login.html` is the login page, `dashboard.html` is the main app.

**`tests/auth.test.js`** — Jest and Supertest integration tests.

The separation is clean: Models never know about HTTP. Controllers never write SQL directly. Routes never have business logic."

---

## 🔴 PART 3 — Live Demo (5–6 minutes)

> *Open the browser. Navigate to `http://localhost:5000`*
> *Make sure the server is running: `npm run dev`*

---

### Step 1 — Register

> *Click "Create an account" link on the login page*

**"First, let me register a new user.**

I'll type a username and password.

[Type username: `demouser` and password: `demo1234`]

[Click Register]

The frontend sends a `POST` request to `/api/auth/register` with the username and password in the request body as JSON.

On the backend, the controller validates the input — username must be 3 to 30 characters, password must be 6 to 72 characters.

Then it hashes the password using bcrypt with 10 salt rounds — that's 2 to the power of 10 iterations — intentionally slow to prevent brute-force attacks.

The user is saved to the database, and the server responds with a JWT token.

The frontend stores that token in localStorage and redirects me to the dashboard."

---

### Step 2 — Dashboard Overview

> *You're now on the dashboard*

**"I'm now on the dashboard.**

At the top, you can see my username — `demouser` — which was decoded from the JWT token stored in localStorage.

There are two sections:
- **Upload File** at the top
- **Stored Files** below, with a search bar and filters"

---

### Step 3 — Upload a File

> *Click "Choose file", select any image or PDF*

**"Let me upload a file.**

[Select a file — e.g., a photo]

I can also give it a custom display name. Let me type 'My Demo Photo'.

[Click Upload]

When I click Upload, the frontend creates a `FormData` object and sends a `multipart/form-data` POST request to `/api/files` with the Authorization header set to `Bearer <token>`.

On the backend:
1. First, `authMiddleware` runs — it checks the JWT token. If it's invalid, the request is rejected immediately, before Multer even touches the file.
2. Then Multer processes the file — it validates the MIME type against an allowed list, checks the file is under 5 MB, and saves it to the `uploads/` folder with a UUID filename — like `550e8400-uuid.jpg` — to prevent path traversal attacks and name collisions.
3. Then the controller saves the file metadata to the database — original name, display name, stored name, MIME type, size, path, and the uploader's user ID from the token.
4. The server responds with 201 Created and the file metadata.

The file now appears in the list."

---

### Step 4 — View Files / Query Params

> *Files list is now showing*

**"You can see the file I just uploaded in the table.**

Now let me show you the query params I've implemented.

[Type in the search box — e.g., 'photo']

When I type in the search box, the frontend builds a URL like:

`GET /api/files?search=photo`

After a 350 millisecond debounce — so it doesn't call the API on every keystroke — it sends the request with that query param.

On the backend, `req.query.search` is read, and the SQL query uses a `LIKE '%photo%'` clause on both the display name and original name.

[Change sort dropdown to 'Size']

I can also sort by size:

`GET /api/files?sort=size&order=desc`

The sort column is **whitelisted** on the backend from a fixed map — raw user input is never interpolated into the SQL, only safe column names. So SQL injection via query params is impossible.

[Change type dropdown to 'JPEG']

And I can filter by file type:

`GET /api/files?type=image/jpeg`

This adds `AND mime_type = 'image/jpeg'` to the SQL query."

---

### Step 5 — Download

> *Click the Download button on a file*

**"Let me download the file.**

[Click Download]

The frontend sends a `GET /api/files/5/download` request — where `5` is the file ID, a **route param** in the URL.

The backend checks ownership: the SQL query includes `WHERE id = 5 AND uploaded_by = [my user id]`. So I can only download files I uploaded — not anyone else's. This prevents what's called an IDOR attack — Insecure Direct Object Reference.

Then `res.download()` streams the file to the browser with the correct filename."

---

### Step 6 — Update

> *Click the Update button on a file*

**"Let me rename the file.**

[Click Update — modal opens]

[Change the display name to 'Updated Photo']

[Click Save]

This sends a `PUT /api/files/5` request with multipart form data containing the new display name.

The SQL uses `COALESCE` — which means: use the new value if provided, otherwise keep the existing value. So I can update just the name, or just replace the file, or both at once — with a single endpoint."

---

### Step 7 — Delete

> *Click the Delete button on a file*

**"Finally, let me delete a file.**

[Click Delete — confirmation modal opens]

[Click 'Delete Permanently']

A `DELETE /api/files/5` request is sent.

The backend first deletes the database record — which only succeeds if the file belongs to the current user.

Then it deletes the physical file from the `uploads/` folder using `fs.promises.unlink()` — which is non-blocking, so the event loop is not frozen during the disk operation.

The file disappears from the list."

---

## 🔵 PART 4 — Technical Deep Dive (3 minutes)

> *Switch to VS Code. Show the files as you explain.*

---

**"Let me walk through a few technical decisions I want to highlight."**

---

### 4A — How Node.js handles all this without freezing

**"My mentor asked how Node.js works. The key insight is the Event Loop.**

Node.js is single-threaded — there is only one JavaScript call stack. But it uses Libuv's thread pool in the background for slow operations like file system access and bcrypt hashing.

[Show `fileController.js` — the `fs.promises.unlink` line]

This `fs.promises.unlink()` call is non-blocking. Node.js hands off the file deletion to the OS via Libuv, frees the call stack, and continues handling other requests. When the deletion is done, the callback is placed in the event loop queue and executed.

[Show `authController.js` — the `bcrypt.hash` line]

Similarly, `bcrypt.hash()` runs in Libuv's thread pool — it doesn't block the main JavaScript thread. The `await` suspends this async function, the event loop picks up other tasks, and resumes here when bcrypt is done."

---

### 4B — JWT Authentication Flow

> *Show `authMiddleware.js`*

**"Every protected route passes through this middleware.**

[Point to the `jwt.verify()` line]

I've pinned the algorithm to HS256 — this prevents the 'alg: none' attack, where an attacker crafts a token with no signature.

[Point to `req.user = { id: decoded.id }`]

The user's ID comes exclusively from the signed token — never from `req.body`. So a client cannot fake their identity by sending `{ userId: 999 }` in the body. The token's signature guarantees the ID is authentic."

---

### 4C — SQL Injection Prevention

> *Show `models/file.js`*

**"All database queries use prepared statements.**

[Point to the `?` placeholders]

The `?` placeholders mean the SQL is compiled once, and user input is passed separately as a bound parameter — never as part of the SQL string itself. No matter what the user submits, it's always treated as a plain string, never as SQL code.

For the `UPDATE`, I use `COALESCE(@param, existing_column)` — which allows partial updates without overwriting fields the user didn't touch."

---

## 🟣 PART 5 — Tests (1 minute)

> *Open the terminal. Run `npm test`*

---

**"The project has 19 integration tests written with Jest and Supertest.**

[Run: `npm test`]

Supertest lets me send real HTTP requests to the Express app without starting a live server on a port. This is possible because of the `require.main === module` guard in `server.js` — during tests, `app.listen()` never runs, so no port is opened.

I've tested:
- Successful registration and login
- Duplicate username rejection
- Input validation — short/long username and password
- Username whitespace trimming
- JWT middleware — missing token, wrong scheme, empty token, malformed token, forged token with wrong secret, expired token
- And successful access with a valid token

All 19 pass."

---

## ⚫ PART 6 — Wrap Up (30 seconds)

---

**"To summarise:**

- The project is a secure REST API with JWT authentication, MVC structure, file uploads via Multer, metadata stored in SQLite, and query param support for search, filter, and sort.
- It follows security best practices — prepared statements, algorithm pinning, IDOR prevention, orphan file cleanup, and rate limiting on login.
- It has 19 passing tests.
- The code is clean, separated by responsibility, and follows professional conventions.

Thank you."

---

## ❓ QUICK ANSWERS — If She Asks Follow-Up Questions

| She asks... | You say... |
|---|---|
| "What is the Event Loop?" | "It's the mechanism that lets Node.js handle async operations. When a slow task like file reading is triggered, it's handed to Libuv. The event loop picks up the result when it's ready and runs the callback. The JS thread never blocks." |
| "What is middleware?" | "A function with `req, res, next`. It runs before the route handler. If I call `next()`, control passes to the next middleware. If I send a response, the chain stops." |
| "What is WAL mode?" | "Write-Ahead Logging. Writers write to a separate WAL file. Readers read from the main database file simultaneously. So reads and writes never block each other." |
| "Why bcrypt and not SHA256?" | "SHA256 is very fast — a GPU can compute billions per second, making brute force easy. bcrypt is intentionally slow with configurable rounds. 10 rounds = 1024 iterations. Brute force becomes impractical." |
| "What is IDOR?" | "Insecure Direct Object Reference. If I fetch `/api/files/5`, without the ownership check, I could access any user's file. We prevent it by adding `AND uploaded_by = req.user.id` to every query." |
| "Why `--runInBand` in Jest?" | "By default Jest runs test files in parallel processes. But we have one shared SQLite file. Parallel access causes locking errors. `--runInBand` runs all tests sequentially in one process." |
| "What is a query param?" | "Key-value pairs after `?` in the URL. Like `GET /api/files?search=photo&sort=size`. The backend reads them with `req.query`. We use them for search, type filter, sort field, and sort order." |
| "What is COALESCE?" | "`COALESCE(a, b)` returns `a` if not null, else `b`. In the UPDATE query, if the user didn't provide a new value, we pass null, so COALESCE keeps the existing DB value unchanged." |
| "Why is the token stored in localStorage?" | "It's simple and works for a demo project. In production, an `httpOnly` cookie would be safer because localStorage is accessible by JavaScript — making it vulnerable to XSS attacks." |
| "What is multipart/form-data?" | "It's the HTTP encoding format used to send files. Unlike JSON, it can carry binary data. Multer parses this format and makes the file available as `req.file` in the controller." |

---

## 🎯 Pro Tips for the Day

1. **Start the server before she arrives** — `npm run dev` — so it's ready instantly
2. **Have a test file ready to upload** — a small JPG or PDF
3. **If something breaks**, say *"Let me show you the code that handles this"* — turn it into a teaching moment
4. **Speak slowly** — especially during the technical parts
5. **If you don't know something**, say *"I haven't implemented that yet, but the way I'd approach it is..."*
6. **Point to the code** as you explain — don't just talk in the air
