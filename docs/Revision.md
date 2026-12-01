# 📘 File Manager Project — Deep-Dive Revision Guide

> **Purpose:** A living, growing revision notebook for mastering every concept behind the **File Manager REST API** from fundamentals to production-level internals. Every question you ask is documented here with **in-depth theory**, **flowcharts & diagrams**, and **exact line-by-line links** to your codebase.

---

## 📑 Questions Index

| # | Question | Core Files Referenced |
|---|---|---|
| [Q1](#q1-what-is-node-and-v8-and-how-it-works) | What is Node.js and V8, and how does it work? | `server.js`, `controllers/authController.js`, `controllers/fileController.js`, `config/db.js` |
| [Q2](#q2-what-is-jwt-what-are-its-components-and-how-it-helps-in-verification) | What is JWT, what are its components, and how does it help in verification? | `controllers/authController.js`, `middleware/authMiddleware.js`, `models/revokedToken.js`, `.env` |
| [Q3](#q3-if-we-are-not-giving-cookies-how-is-the-request-getting-validated) | If we are not giving cookies, how is the request getting validated? | `public/js/login.js`, `public/js/dashboard.js`, `middleware/authMiddleware.js`, `routes/authRoutes.js` |
| [Q4](#q4-what-is-bcrypt-and-what-is-salting-and-rounds-of-salting) | What is bcrypt, what is salting, and what are rounds of salting? | `controllers/authController.js`, `models/user.js` |
| [Q5](#q5-journey-of-a-request-from-client-till-it-reaches-api-server-and-returns-a-response) | Journey of a request from client till it reaches API (server) and returns a response to client | `public/js/dashboard.js`, `server.js`, `routes/fileRoutes.js`, `middleware/authMiddleware.js`, `controllers/fileController.js`, `models/file.js` |
| [Q6](#q6-why-is-the-search-debounced-and-where-is-the-logic-written) | Why is the search debounced, and where is the logic written? | `public/js/dashboard.js`, `views/dashboard.html`, `controllers/fileController.js`, `models/file.js` |
| [Q7](#q7-jest--supertest--how-testing-is-implemented-and-its-complete-flow) | How Jest & Supertest are implemented to test the complete Upload API (`POST /api/files`), and its complete flow | `package.json`, `server.js`, `tests/auth.test.js`, `routes/fileRoutes.js`, `controllers/fileController.js`, `config/db.js` |
| [Q8](#q8-why-do-we-have-authmiddleware-on-the-logout-route-routesauthroutesjs14) | Why do we have `authMiddleware` on the `/logout` route (`routes/authRoutes.js:14`)? | `routes/authRoutes.js`, `middleware/authMiddleware.js`, `controllers/authController.js`, `models/revokedToken.js` |
| [Q9](#q9-controllersfilecontrollerjs--complete-word-for-word-line-by-line-explanation) | Complete word-for-word breakdown of every line, helper, JS syntax, and handler in `controllers/fileController.js` | `controllers/fileController.js`, `models/file.js`, `routes/fileRoutes.js` |
| [Q10](#q10-why-have-we-used-expressstatic-in-serverjs22) | Why have we used `express.static(path.join(__dirname, 'public'))` in `server.js:22`? | `server.js`, `public/css/*`, `public/js/*`, `views/*.html` |

---

# Q1: What is Node and V8 and how it works?

## 1.1 The Big Picture — What Are V8 and Node.js?

Before 2009, JavaScript could **only** run inside a web browser (like Chrome) because the browser contained a JavaScript engine. You could manipulate buttons on a webpage, validate forms, and change CSS — **but** you could not read files from a hard drive, open TCP ports, or talk to a SQLite database.

* **V8** is Google's open-source JavaScript engine written in **C++** (built for Google Chrome). Its *only* job is to take JavaScript text (`const x = 1 + 2;`), compile it directly into native CPU machine code (**JIT — Just-In-Time compilation**), and execute it super fast. V8 knows **nothing** about `fs` (files), `http` (network servers), or `setTimeout`.
* **Node.js** is a **JavaScript Runtime Environment** (also written mostly in C/C++ + JS). Ryan Dahl took Chrome's **V8 engine**, combined it with **Libuv** (a C library for asynchronous I/O) and built-in C++ bindings (`fs`, `http`, `crypto`, `path`), and made it possible to run JavaScript directly on your OS/server.

> **Simple Formula:**
> $$\text{Node.js} = \text{V8 Engine (runs JS)} + \text{Libuv (Event Loop + Thread Pool + Async I/O)} + \text{C++ Core Modules (fs, http, crypto, path)}$$

---

## 1.2 Architecture Diagram of Node.js

```mermaid
flowchart TB
    App["Your JavaScript Code<br/>(server.js, controllers, models)"]
    Bindings["Node.js Core APIs & C++ Bindings<br/>(http, fs, crypto, path, process)"]

    subgraph Runtime["Node.js C++ Runtime"]
        direction LR
        subgraph V8["V8 Engine (JS Execution)"]
            CallStack["Call Stack<br/>(1 Main JS Thread)"]
            MemoryHeap["Memory Heap<br/>(Objects, Closures)"]
            JIT["Ignition Interpreter +<br/>TurboFan JIT Compiler"]
        end

        subgraph Libuv["Libuv (Async I/O & Scheduling)"]
            EventLoop["Event Loop<br/>(6 Phases)"]
            EventQueue["Callback / Task Queues<br/>(Timers, Poll I/O, Check)"]
            ThreadPool["Worker Thread Pool<br/>(Default: 4 Threads<br/>fs, crypto, bcrypt, DNS)"]
        end
    end

    OS["Operating System Kernel<br/>(Windows / Linux Sockets, Epoll / IOCP, Disk)"]

    App --> Bindings
    Bindings --> V8
    Bindings --> Libuv
    V8 <-->|"Sync return / Invoke callbacks"| EventLoop
    EventLoop <--> EventQueue
    Libuv <--> ThreadPool
    Libuv <-->|"Network Sockets (Non-blocking OS)"| OS
    ThreadPool <-->|"Disk File Ops / Heavy Crypto"| OS
```

---

## 1.3 Inside V8 — How Your JavaScript Code Actually Runs

1. **Parsing → AST:** V8 reads your `.js` file (like `server.js`) and parses it into an **Abstract Syntax Tree (AST)**.
2. **Ignition (Interpreter):** Converts the AST into lightweight bytecode and starts running it immediately so startup is fast.
3. **TurboFan (Optimizing JIT Compiler):** Watches which functions run frequently ("hot functions", e.g., `toPublic()` or `authMiddleware`) and compiles them into **raw CPU machine code** (`x86_64` / `ARM64`).
4. **Memory Heap & Call Stack:**
   * **Memory Heap:** Unstructured memory pool where objects, functions, and closures (like `const app = express()` or prepared SQL statements in `models/file.js`) live.
   * **Call Stack:** A **LIFO (Last-In, First-Out)** stack tracking the currently executing function. Because V8 has **only ONE Call Stack**, JavaScript executes **one thing at a time** (*single-threaded*).

---

## 1.4 Inside Libuv — Why Node.js Doesn't Freeze on Slow Work

If JavaScript has only 1 thread (1 Call Stack), why can your File Manager handle 500 users at once without freezing while saving a 5 MB file or hashing a password?

Because **slow I/O and heavy crypto are offloaded out of the Call Stack**:

1. **OS Kernel Async (Network / Sockets):** Incoming HTTP connections (`app.listen(5000)` in `server.js:63`) are handed to Windows **IOCP** (or Linux `epoll`). The OS wakes Node up only when bytes actually arrive. This uses **0 extra threads**.
2. **Libuv Thread Pool (Default = 4 threads, configurable via `UV_THREADPOOL_SIZE`):** Operations that the OS cannot easily do non-blockingly—or CPU-heavy C++ tasks—run on the 4 background worker threads:
   * File system calls like `await fs.promises.unlink(...)` (`controllers/fileController.js:65, 188`)
   * Cryptographic calls like `await bcrypt.hash(...)` / `bcrypt.compare(...)` (`controllers/authController.js:42, 72`) or `crypto.randomUUID()`
   * DNS lookups

---

## 1.5 The Event Loop (6 Phases + Microtasks)

Once a background task finishes, its callback cannot interrupt code currently on the Call Stack. Instead, Libuv places the callback in a queue, and the **Event Loop** picks it up whenever the Call Stack becomes empty.

```
         ┌───────────────────────────────────────────┐
         │   Call Stack Empty? Check Microtasks!     │
         │   1. process.nextTick() queue             │
         │   2. Promise / async-await (.then) queue  │
         └─────────────────────┬─────────────────────┘
                               ▼
   ┌───────────────────────────────────────────────────────┐
   │ Phase 1: TIMERS       → setTimeout(), setInterval()   │
   └───────────────────────────┬───────────────────────────┘
                               ▼  (drain microtasks)
   ┌───────────────────────────────────────────────────────┐
   │ Phase 2: PENDING CBs  → deferred OS/TCP error CBs     │
   └───────────────────────────┬───────────────────────────┘
                               ▼  (drain microtasks)
   ┌───────────────────────────────────────────────────────┐
   │ Phase 3: IDLE/PREPARE → internal Libuv housekeeping   │
   └───────────────────────────┬───────────────────────────┘
                               ▼  (drain microtasks)
   ┌───────────────────────────────────────────────────────┐
   │ Phase 4: POLL         → Incoming HTTP requests,       │
   │                         completed fs/network I/O CBs  │
   └───────────────────────────┬───────────────────────────┘
                               ▼  (drain microtasks)
   ┌───────────────────────────────────────────────────────┐
   │ Phase 5: CHECK        → setImmediate() callbacks      │
   └───────────────────────────┬───────────────────────────┘
                               ▼  (drain microtasks)
   ┌───────────────────────────────────────────────────────┐
   │ Phase 6: CLOSE CBs    → socket.on('close'), cleanup   │
   └───────────────────────────────────────────────────────┘
```

### How This Applies Directly to *Your* Project

| Operation in Your Code | Where It Runs | Blocking or Non-Blocking? |
|---|---|---|
| `express()`, `parseId()`, `toPublic()` | V8 Call Stack (Main JS Thread) | Sync (microseconds — safe) |
| `await bcrypt.hash(password, 10)` (`authController.js:42`) | Libuv Thread Pool (background) | **Non-blocking** — main thread serves other users while hashing |
| `await fs.promises.unlink(...)` (`fileController.js:188`) | Libuv Thread Pool → OS Disk | **Non-blocking** — main thread doesn't wait for disk |
| `Multer` reading 5 MB stream (`fileRoutes.js:52`) | Node Streams + Libuv (`fs.WriteStream`) | **Non-blocking** — chunks stream incrementally to `uploads/` |
| `db.prepare(...).get(...)` (`models/file.js`, `models/user.js`) | V8 → `better-sqlite3` C++ addon | **Synchronous** (microseconds on local SSD; `WAL` mode avoids read/write locks) |

> **Golden Rule of Node.js:** *"Never block the Event Loop."* Never run `fs.readFileSync` on big files inside a route handler, never write infinite loops, and never do heavy CPU math synchronously on the main thread (like `bcrypt.hashSync`), or **every other user's API request stalls**.

---

# Q2: What is JWT, what are its components, and how it helps in verification?

## 2.1 What Is JWT?

**JWT (JSON Web Token)** is an open standard (**RFC 7519**) for representing claims securely between two parties (client and server) as a **compact, URL-safe, digitally signed string**.

Think of a JWT like an **official passport or airport boarding pass**:
* Anyone can *read* what is written on it (your user ID, issue time, expiry time).
* **Nobody can edit it** without invalidating the official cryptographic stamp (signature) created by the server's secret key.

### Stateless Auth vs Session Auth
* **Traditional Session:** Server creates a random ID (`sess_abc123`), saves `{ userId: 1 }` in server RAM/Redis/DB, and checks the DB on *every* request.
* **JWT:** Server encodes `{ id: 1 }` directly inside the token, signs it with `JWT_SECRET`, and gives it to the client. When the client sends it back, the server verifies the math signature **without needing to look up the user session in the database** (except our explicit `revoked_tokens` blacklist check for logout!).

---

## 2.2 The 3 Components of a JWT

A real JWT looks like 3 Base64URL-encoded strings separated by dots (`.`):

```
eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6MSwiaWF0IjoxNzAwMDAwMDAwLCJleHAiOjE3MDAwMDE4MDB9.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c
└───────────── HEADER ─────────────┘ └────────────────── PAYLOAD ──────────────────┘ └─────────────────── SIGNATURE ───────────────────┘
```

| Part | What It Contains | Encoding | Purpose |
|---|---|---|---|
| **1. Header** | `{"alg": "HS256", "typ": "JWT"}` | **Base64URL** | Tells the verifier which signing algorithm (`HS256` = HMAC with SHA-256) and token type (`JWT`) are used. |
| **2. Payload (Claims)** | `{"id": 1, "iat": 1700000000, "exp": 1700001800}` | **Base64URL** | Holds the data ("claims"): your `userId` (`id`), `iat` (issued-at Unix seconds), `exp` (expiration Unix seconds — 30 min later per `.env`). |
| **3. Signature** | `HMACSHA256(base64Url(header) + "." + base64Url(payload), JWT_SECRET)` | **Base64URL of raw hash bytes** | Proves the Header + Payload were created by your server and **have not been altered by 1 single bit**. |

> ⚠️ **Critical Security Fact (Mentor Favorite!):**
> **Base64URL is ENCODING, NOT ENCRYPTION!** Anyone can decode the Header and Payload at [jwt.io](https://jwt.io) or with `atob()`.
> Therefore, **NEVER put passwords, secrets, or sensitive PII inside a JWT payload**. Notice how in `controllers/authController.js:8-11`, you store **only** `{ id: userId }`!

---

## 2.3 How JWT Signing & Verification Works (Step-by-Step Math)

```mermaid
flowchart LR
    subgraph Signing["1. Login / Register (authController.js:8-11)"]
        A1["Header JSON + Payload { id: 1 }"] --> A2["Base64URL encode both<br/>H.P"]
        Secret1["JWT_SECRET (.env)"] --> A3["HMAC-SHA256(H.P, Secret)"]
        A2 --> A3
        A3 --> A4["Final Token:<br/>H.P.Signature"]
    end

    subgraph Verify["2. Protected Request (authMiddleware.js:20)"]
        B1["Incoming Token:<br/>H.P.S_client"] --> B2["Split on '.' → H, P, S_client"]
        B2 --> B3["Check header.alg === 'HS256'<br/>(Algorithm Pinning!)"]
        Secret2["JWT_SECRET (.env)"] --> B4["Recompute:<br/>S_server = HMAC-SHA256(H.P, Secret)"]
        B3 --> B4
        B4 --> B5{"S_server === S_client ?"}
        B5 -- "No (Tampered or Fake Secret)" --> Fail1["401 Invalid token"]
        B5 -- "Yes" --> B6{"now < payload.exp ?"}
        B6 -- "No" --> Fail2["401 Token expired"]
        B6 -- "Yes" --> B7{"In revoked_tokens ?"}
        B7 -- "Yes (Logged Out)" --> Fail3["401 Token revoked"]
        B7 -- "No" --> Pass["Valid! req.user = { id: decoded.id }<br/>next()"]
    end
```

### Why Tampering Is Impossible Without `JWT_SECRET`
Suppose an attacker takes a valid token for `id: 1`, Base64-decodes the payload, changes `id: 1` to `id: 2` (another user), re-encodes it, and sends it to `GET /api/files`:
1. The attacker **cannot** recompute a matching Signature because they do not know the 128-character hex `JWT_SECRET` in `.env`.
2. When `jwt.verify()` (`middleware/authMiddleware.js:20`) hashes the modified `Header.Payload` using `process.env.JWT_SECRET`, the computed signature differs completely from the token's signature (`S_server !== S_client`).
3. `jwt.verify()` throws `JsonWebTokenError` (`invalid signature`), and `authMiddleware` returns **`401 Invalid token`**.

### Extra Protections Implemented in Your Project
1. **Algorithm Pinning (`middleware/authMiddleware.js:20`):**
   ```javascript
   const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
   ```
   Stops the classic `"alg": "none"` attack (where an attacker changes Header to `{"alg":"none"}` and strips the signature) and algorithm-confusion attacks.
2. **Server-Side Revocation (`middleware/authMiddleware.js:24-26`):**
   ```javascript
   if (RevokedToken.isRevoked(token)) {
     return res.status(401).json({ message: 'Token has been revoked, please log in again' });
   }
   ```
   Handles early logout before the 30-minute expiry window ends.

---

# Q3: If we are not giving cookies, how is the request getting validated?

## 3.1 The Core Mechanism: `localStorage` + `Authorization: Bearer <token>` Header

Your application does **not** use HTTP cookies (`Set-Cookie` / `Cookie`). Instead, it uses **token-based authentication via HTTP request headers**.

* **Cookies:** Automatically stored and attached by the browser on every request to the matching domain.
* **Your Project (`Bearer` Token):** Your **frontend JavaScript manually stores the JWT** in browser `localStorage`, and **manually attaches it to the HTTP `Authorization` header** on every protected `fetch()` request.

---

## 3.2 Complete Validation Lifecycle Across Frontend & Backend

```mermaid
sequenceDiagram
    autonumber
    participant Browser as Browser (login.js / dashboard.js)
    participant LS as Browser localStorage
    participant API as Express Server (authRoutes / authMiddleware)
    participant DB as SQLite (users / revoked_tokens)

    Note over Browser,API: Phase A — Obtaining Proof of Identity
    Browser->>API: POST /api/auth/login { username, password }
    API->>DB: SELECT user + bcrypt.compare()
    API-->>Browser: 200 OK { token: "eyJ...", user: { id: 1, username } }
    Browser->>LS: localStorage.setItem('token', data.token)

    Note over Browser,API: Phase B — Validating Every Protected Request (No Cookies!)
    Browser->>LS: localStorage.getItem('token')
    Browser->>API: GET /api/files<br/>Header: Authorization: Bearer eyJ...
    API->>API: authMiddleware: extract token after "Bearer "
    API->>API: jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] })
    API->>DB: RevokedToken.isRevoked(token)?
    DB-->>API: false (not logged out)
    API->>API: req.user = { id: decoded.id } → next()
    API-->>Browser: 200 OK [ user's files ]

    Note over Browser,API: Phase C — Logout Invalidation
    Browser->>API: POST /api/auth/logout<br/>Header: Authorization: Bearer eyJ...
    API->>DB: INSERT INTO revoked_tokens (token, expires_at)
    API-->>Browser: 200 OK { message: "Logged out successfully" }
    Browser->>LS: localStorage.removeItem('token') & redirect /login
```

---

## 3.3 Exact Code Proof in Your Project

1. **Storing the Token (`public/js/login.js:68-69`, `public/js/register.js:80-81`):**
   After login/register succeeds, the backend sends the JWT in the JSON response body, and the browser saves it:
   ```javascript
   localStorage.setItem('token', data.token);
   localStorage.setItem('user', JSON.stringify(data.user));
   ```
2. **Sending the Token Manually (`public/js/dashboard.js`):**
   Every API request (`loadFiles`, `upload`, `download`, `update`, `delete`, `logout`) explicitly adds the `Authorization` header:
   ```javascript
   const res = await fetch(url, {
     headers: {
       Authorization: `Bearer ${token}`,
     },
   });
   ```
3. **Validating on the Backend (`middleware/authMiddleware.js:6-31`):**
   * Line 7: `const header = req.headers.authorization;`
   * Line 9: Rejects with `401` if header doesn't start with `'Bearer '`.
   * Line 13: Slices off `'Bearer '` (`header.slice(7).trim()`).
   * Line 20: Runs `jwt.verify(...)` to prove signature & expiry.
   * Line 24: Checks `RevokedToken.isRevoked(token)`.
   * Line 29: Sets **`req.user = { id: decoded.id }`** — downstream controllers (`fileController.js`) only trust `req.user.id` from the signed token, **never** from `req.body` or URL params.

> **Why doesn't the browser verify the user on `/dashboard` page load?**
> Notice `GET /dashboard` (`routes/viewRoutes.js:15`) serves static HTML without `authMiddleware`, because normal browser page navigations don't send custom `Authorization` headers. Instead, `dashboard.html` / `dashboard.js` checks `localStorage` immediately (and on `pageshow` for Back-button protection), and **real data security lives in the APIs** (`/api/files/*`), where no file metadata or bytes can ever be read or modified without passing `authMiddleware`.

---

## 3.4 Cookies vs `Authorization: Bearer` (Pro Comparison)

| Feature | `Authorization: Bearer` + `localStorage` (Your App) | `HttpOnly` Cookie |
|---|---|---|
| **Sent automatically?** | No — JS attaches header manually | Yes — browser sends automatically on same/matching origin |
| **CSRF (Cross-Site Request Forgery) risk** | **Immune** (external sites can't read `localStorage` or forge headers automatically) | **Vulnerable** unless `SameSite` + CSRF tokens are added |
| **XSS (Cross-Site Scripting) risk** | **Higher** (malicious JS on page could read `localStorage`) | **Protected** (`HttpOnly` cookies cannot be read by JS) |
| **Postman / Mobile App / Cross-Domain friendliness** | **Excellent** (standard for REST APIs & SPAs) | Harder with CORS / native mobile apps |

---

# Q4: What is bcrypt, and what is salting and rounds of salting?

## 4.1 Why Can't We Store Plain Passwords or Use SHA-256 / MD5?

1. **Plain Text:** If someone leaks `data/app.db`, every user's password is exposed immediately.
2. **Fast Hashing (MD5, SHA-1, SHA-256):** These algorithms were designed for **speed** (checking file integrity). A single modern GPU can compute **tens of billions of SHA-256 hashes per second**. An attacker with your database can brute-force weak/medium passwords in seconds.

**Hashing vs Encryption:**
* **Encryption** is two-way (you can decrypt ciphertext back to plaintext using a key).
* **Hashing** is **one-way** (you cannot mathematically reverse a hash back into the password). Login works by hashing the user's new guess and comparing hashes.

---

## 4.2 What Is `bcrypt`?

`bcrypt` (used via `bcryptjs` in `controllers/authController.js:1, 42, 72`) is a **cryptographic password-hashing function** designed in 1999 based on the Blowfish cipher. Its killer features are:
1. **Intentionally Slow (Adaptive Key Stretching):** You can configure how slow it is via **cost / salt rounds**, making brute-force attacks painfully expensive.
2. **Built-in Automatic Salting:** Every single call generates a fresh random salt automatically.
3. **Memory-Heavy Blowfish Key Schedule:** Resists parallel GPU/ASIC brute-forcing much better than SHA-256.

---

## 4.3 What Is Salting (and Why Do We Need It)?

### Problem Without a Salt
Suppose Alice and Bob both choose `"Password123"`:
* `SHA256("Password123")` → identical hash for both Alice and Bob!
* Attackers precompute massive lookup tables of common passwords called **Rainbow Tables** (e.g., `"Password123"` → `"ef92b778..."`). Looking up a stolen hash takes 1 millisecond.

### Solution: Random Salt
A **Salt** is a **random string** (128 bits = 16 random bytes, encoded as 22 characters in bcrypt) generated uniquely for **every single user** at registration time and mixed with their password before hashing.

* Alice (`"Password123"` + random salt `X9k2...`) → `$2b$10$X9k2...hashA`
* Bob (`"Password123"` + random salt `Lm7q...`) → `$2b$10$Lm7q...hashB`

Now:
1. Two users with the **same password** have **completely different hashes**.
2. **Rainbow Tables become useless** — an attacker would have to build a separate table for every unique 128-bit salt ($2^{128}$ tables = impossible).

---

## 4.4 What Are "Rounds of Salting" (Cost Factor)?

In `controllers/authController.js:5`:
```javascript
const SALT_ROUNDS = 10;
const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
```

Here, `SALT_ROUNDS = 10` does **NOT** mean "add 10 salts." It is the **cost factor** (log2 work factor) controlling how many key-setup iterations bcrypt runs:

$$\text{Number of Iterations} = 2^{\text{SALT\_ROUNDS}}$$

| `SALT_ROUNDS` | Iterations ($2^n$) | Approximate Time (Modern CPU) |
|---|---|---|
| `4` | $2^4 = 16$ | < 1 ms (Too weak!) |
| **`10` (Your App)** | **$2^{10} = 1,024$** | **~60–100 ms (Sweet spot for web logins)** |
| `12` | $2^{12} = 4,096$ | ~250–400 ms |
| `14` | $2^{14} = 16,384$ | ~1.2–1.6 seconds |

Every `+1` increase in `SALT_ROUNDS` **doubles** the CPU work required:
* For a legitimate user logging in once, ~80 ms is unnoticeable.
* For a hacker trying 1,000,000,000 passwords, `80 ms × 1 billion` takes years!
* As CPUs get faster in the future, you simply raise `SALT_ROUNDS` from `10` to `12` without breaking old hashes (because each old hash stores its own cost factor!).

---

## 4.5 Anatomy of a Stored `bcrypt` Hash String

Every `password_hash` stored in your SQLite `users` table looks like this 60-character string:

```text
$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy
├──┼──┼┼──────────────────────┼───────────────────────────────┤
│  │  │          │                             │
│  │  │          │                             └─ 31-char Password Hash
│  │  │          └─ 22-char Random Salt (128-bit)
│  │  └─ Cost Factor / Rounds (2^10 = 1,024 iterations)
└──┴─ Algorithm Version ($2a$, $2b$, or $2y$)
```

Because the **version + cost + salt** are embedded right inside the hash string, you do **not** need a separate `salt` column in SQLite!

---

## 4.6 How Registration & Login Use bcrypt (`authController.js`)

```mermaid
flowchart TB
    subgraph Register["Registration (controllers/authController.js:42)"]
        R1["Plain Password: 'Password123'"] --> R2["Generate Random 128-bit Salt"]
        R2 --> R3["Run 2^10 = 1,024 Blowfish rounds<br/>(on Libuv Thread Pool)"]
        R3 --> R4["Output: $2b$10$Salt+Hash"]
        R4 --> R5["User.create() → Saved in SQLite users table"]
    end

    subgraph Login["Login (controllers/authController.js:72)"]
        L1["User enters: 'Password123'"] --> L2["User.findByUsername() fetches<br/>stored $2b$10$Salt+Hash"]
        L2 --> L3["bcrypt.compare() extracts<br/>Version + Rounds (10) + Salt from stored string"]
        L3 --> L4["Re-hashes typed password with THAT exact salt & cost"]
        L4 --> L5["Timing-safe constant-time comparison:<br/>newHash === storedHash ?"]
        L5 -- "true" --> L6["generateToken(user.id) → 200 OK"]
        L5 -- "false" --> L7["401 'Invalid username or password'"]
    end
```

### Important Details in Your Auth Code (`authController.js`)
1. **72-Byte Limit (`authController.js:22-25`):** bcrypt's Blowfish key schedule ignores any characters beyond **72 bytes**. Your `validateCredentials()` rejects passwords `> 72` characters so users aren't misled into thinking characters 73+ affect security.
2. **Timing-Safe Comparison (`bcrypt.compare`):** A naive `===` check stops at the *first wrong character* (allowing timing side-channel attacks). `bcrypt.compare` compares in constant time.
3. **User Enumeration Protection (`authController.js:76-78`):** Returns the exact same `'Invalid username or password'` message for both missing usernames and wrong passwords.

---

# Q5: Journey of a request from client till it reaches API (server) and returns a response to client.

Let's trace the **full life of a real request** — using **`POST /api/files` (File Upload)** and **`GET /api/files?search=photo&sort=size` (Filtered List)** — from the moment the user clicks a button in the browser until the UI updates.

---

## 5.1 Visual End-to-End Flowchart

```mermaid
flowchart TD
    C1["1. Client Browser (dashboard.js)<br/>User clicks Upload / Filter"] --> C2["2. fetch() constructs HTTP Request:<br/>Method + URL + Authorization: Bearer JWT + Body"]
    C2 --> N1["3. Network / OS Kernel (TCP localhost:5000)<br/>OS IOCP notifies Libuv Poll Phase"]
    N1 --> N2["4. Node.js HTTP Parser builds IncomingMessage (req) & ServerResponse (res)"]
    N2 --> M1["5. server.js:22 — express.static('public')<br/>No static file match → next()"]
    M1 --> M2["6. server.js:26 — express.json()<br/>multipart/form-data? Skips body → next()<br/>(application/json? Parses req.body → next())"]
    M2 --> M3["7. server.js:29 — viewRoutes ('/')<br/>No match → next()"]
    M3 --> M4["8. server.js:37 — authRoutes ('/api/auth')<br/>No match → next()"]
    M4 --> M5["9. server.js:38 — fileRoutes ('/api/files')<br/>MATCHES! Enters routes/fileRoutes.js"]

    M5 --> G1["10. fileRoutes.js:62 — authMiddleware<br/>Check Bearer header → jwt.verify(HS256) → RevokedToken.isRevoked()"]
    G1 -- "Fail (missing/forged/expired/revoked)" --> E401["Stops! 401 JSON Response"]
    G1 -- "Valid" --> G2["Sets req.user = { id } → next()"]

    G2 --> RouteSwitch{"Which File Route?"}
    RouteSwitch -- "POST /api/files" --> U1["11a. Multer upload.single('file')<br/>fileFilter(MIME) → diskStorage(UUID + ext) → 5MB limit"]
    U1 -- "Bad type / >5MB" --> ErrH["server.js:47 Error Handler<br/>400 / 413 JSON"]
    U1 -- "Saved to uploads/" --> U2["11b. fileController.uploadFile()<br/>fixFilenameEncoding() → File.create()"]
    U2 -- "DB Error" --> U3["fs.promises.unlink() removes orphan → Error Handler"]
    U2 -- "Success" --> Res201["toPublic(saved) → 201 Created JSON"]

    RouteSwitch -- "GET /api/files?search=..." --> L1["12a. fileController.listFiles()<br/>Reads req.query → File.findByUserFiltered()"]
    L1 --> L2["SQLite WAL query:<br/>Whitelisted SORT_COLUMNS + ? placeholders"]
    L2 --> Res200["files.map(toPublic) → 200 OK JSON Array"]

    Res201 --> Back["13. Express serializes JSON → Node HTTP writes TCP packet →<br/>Browser fetch() resolves res.json() → renderTable() updates UI"]
    Res200 --> Back
```

---

## 5.2 Detailed 12-Stage Breakdown

### Stage 1: Client Preparation (`public/js/dashboard.js`)
* User picks `photo.jpg`, types `"Holiday"`, and clicks **Upload** (`dashboard.js` submit handler).
* Frontend builds a `FormData` object (`formData.append('file', selectedUploadFile); formData.append('display_name', 'Holiday');`), reads `token` from `localStorage`, and invokes `fetch('/api/files', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: formData })`.
* The browser automatically adds `Content-Type: multipart/form-data; boundary=----WebKitFormBoundary...` and opens a TCP connection to `127.0.0.1:5000`.

### Stage 2: OS Kernel & Node.js Event Loop (`server.js:63`)
* Windows receives the TCP bytes on port `5000`.
* Libuv wakes up during the **Poll Phase**, hands the stream to Node's HTTP parser, and emits a `request` event creating Express's `(req, res)` objects.

### Stage 3: Global Middleware Pipeline (`server.js:22-38`)
Express walks middleware sequentially in exact registration order:
1. `express.static('public')` (`line 22`): Checks if `/api/files` exists as a file in `public/`. It doesn't → `next()`.
2. `express.json()` (`line 26`): Inspects `Content-Type`. Since upload uses `multipart/form-data` (not `application/json`), it skips parsing and calls `next()`. *(For `/api/auth/login`, it **does** read the JSON stream and populates `req.body`.)*
3. `viewRoutes` (`line 29`), `authRoutes` (`line 37`): URL `/api/files` doesn't match → `next()`.
4. `fileRoutes` (`line 38`): Prefix `/api/files` matches! Express strips `/api/files` so `fileRoutes` sees `/` (or `/:id`).

### Stage 4: Authentication Gate (`routes/fileRoutes.js:62` → `middleware/authMiddleware.js`)
* `router.use(authMiddleware)` executes **before** Multer or any file controller.
* Extracts the Bearer token, checks HS256 signature & expiry via `jwt.verify`, checks `RevokedToken.isRevoked(token)` in SQLite, sets `req.user = { id: decoded.id }`, and calls `next()`.

### Stage 5: Route-Specific Middleware (`routes/fileRoutes.js:64`)
* `upload.single('file')` (Multer) streams the incoming multipart request:
  * `fileFilter` checks `ALLOWED_TYPES[file.mimetype]` (rejects `.exe`/`.js` with `400`).
  * `diskStorage.destination` targets `<project>/uploads`.
  * `diskStorage.filename` generates `<UUID><trusted-extension>` (prevents collisions & path traversal).
  * Enforces `limits.fileSize = 5 MB` (rejects oversized files with `413`).
* Populates `req.file` and `req.body`, then calls `next()`.

### Stage 6: Controller Business Logic (`controllers/fileController.js`)
* `uploadFile(req, res)`:
  * Ensures `req.file` exists (`400` if missing).
  * Fixes UTF-8 filename encoding (`fixFilenameEncoding`).
  * Calls `File.create(...)` to save metadata to SQLite.
  * If SQLite throws an error, deletes the already-written file on disk (`fs.promises.unlink`) so no orphan file remains!
* *(For `GET /api/files?search=photo&sort=size`)*: `listFiles(req, res)` skips Multer, reads `req.query`, calls `File.findByUserFiltered(req.user.id, ...)`.

### Stage 7: Model & SQLite Database (`models/file.js` + `config/db.js`)
* Runs pre-compiled prepared statements (`?` / `@param` bindings prevent SQL injection; `SORT_COLUMNS` whitelist prevents `ORDER BY` injection; `AND uploaded_by = ?` prevents IDOR).
* `WAL` mode lets reads and writes execute concurrently without blocking each other.

### Stage 8: Response Sanitization & Sending
* `toPublic(saved)` strips internal server fields (`path`, `stored_name`, `uploaded_by`) and formats `uploaded_at` via `toIso()` (appends `'T'` and `'Z'` so browsers parse UTC properly).
* `res.status(201).json(...)` sets HTTP status `201`, adds `Content-Type: application/json`, serializes the object to JSON text, and ends the HTTP response.

### Stage 9: Fallback / Error Paths (`server.js:41-60`)
* **Unknown `/api/*` path:** Reaches `app.use('/api', ...)` (`line 41`) → `404 { message: 'Route not found' }`.
* **Any error (Multer limit, thrown DB error, `next(err)`):** Express 5 automatically forwards both sync and `async` errors to the 4-argument central error handler `(err, req, res, next)` (`line 47`), returning `413`/`400` for Multer errors or masked `500 { message: 'Server error' }` for unexpected server failures.

### Stage 10: Back on the Client (`public/js/dashboard.js`)
* `await fetch(...)` resolves with the HTTP response.
* Frontend checks `res.status === 401` (auto-redirects to `/login` via `handleUnauthorized()`), parses `await res.json()`, shows success alert, and re-fetches / re-renders the file table (`renderTable()`).

---

# Q6: Why is the search debounced, and where is the logic written?

## 6.1 Exact Location in the Codebase

The debounce logic lives on the **frontend** in **`public/js/dashboard.js` (lines `269–274`)**:

```javascript
// public/js/dashboard.js (lines 269–277)

// Re-load files whenever any filter control changes
let searchDebounceTimer = null;
filterSearch.addEventListener('input', () => {
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(loadFiles, 350); // debounce: wait 350ms after typing
});
filterType.addEventListener('change', loadFiles);
filterSort.addEventListener('change', loadFiles);
filterOrder.addEventListener('change', loadFiles);
```

And here are the other places connected to it:
* **HTML Input Element:** `views/dashboard.html:82-88` (`<input type="search" id="filter-search" ... />`)
* **DOM Reference:** `public/js/dashboard.js:46` (`const filterSearch = document.getElementById('filter-search');`)
* **Query Builder & Fetch Call:** `public/js/dashboard.js:214-265` (`loadFiles()` reads `filterSearch.value.trim()`, attaches `?search=...` via `URLSearchParams`, and calls `fetch('/api/files?...')`)
* **Backend Receiver:** `controllers/fileController.js:76-80` (`listFiles` reads `req.query.search`) → `models/file.js:60-64` (`LIKE '%...%'` SQL query)

> Notice that `filterType`, `filterSort`, and `filterOrder` (`lines 275–277`) do **NOT** use debounce — they call `loadFiles` immediately on `'change'` because picking an option from a `<select>` dropdown happens once, whereas typing in `<input id="filter-search">` fires the `'input'` event on **every single keystroke**.

---

## 6.2 What Does "Debouncing" Mean?

**Debouncing** is a technique where a function waits for a pause in events before running. Every time a new event happens before the delay finishes, the previous timer is **cancelled and restarted**.

**Simple Analogy (Elevator Door):**
Imagine holding an elevator door open as people walk in. Every time someone steps in, the 3-second closing timer resets to 0. The elevator only closes and moves **3 seconds after the LAST person enters** — not after the first person!

---

## 6.3 Why Do We Debounce Search? (3 Huge Reasons)

Suppose a user wants to search for the word **`"photo"`** (5 letters):

### ❌ Without Debouncing
Every keystroke triggers an immediate API call + database query:
1. Type `p` → `GET /api/files?search=p` (DB scans + network request #1)
2. Type `h` → `GET /api/files?search=ph` (DB scans + network request #2)
3. Type `o` → `GET /api/files?search=pho` (DB scans + network request #3)
4. Type `t` → `GET /api/files?search=phot` (DB scans + network request #4)
5. Type `o` → `GET /api/files?search=photo` (DB scans + network request #5)

**3 problems caused without debounce:**
1. **Wasted Server & DB Load:** 5 API requests and 5 SQL `LIKE` queries were fired when the user only cared about the 5th one (`"photo"`). Multiply by 1,000 users = server overload.
2. **UI Flicker & Loading Spinners:** `loadFiles()` hides the table (`fileTableWrap.classList.add('hidden')`) and shows `"Loading files..."` on every call — the table would flash 5 times while typing one word.
3. **Race Condition (Out-of-Order Responses!):** If request #2 (`?search=ph`, returning 50 rows) happens to finish slower over the network than request #5 (`?search=photo`, returning 2 rows), then #2 arrives *last* and overwrites the table with wrong results!

### ✅ With 350 ms Debounce
The user types `p-h-o-t-o` at normal typing speed (~100 ms between letters). Because no pause exceeds **350 ms**, timers 1–4 are cancelled before they ever run. After the final `'o'`, the user pauses 350 ms → **only 1 API request fires**: `GET /api/files?search=photo`!

---

## 6.4 Flowchart & Keystroke Timeline

```mermaid
flowchart TD
    K["User presses a key in #filter-search<br/>('input' event fires)"] --> C["clearTimeout(searchDebounceTimer)<br/>Cancel any previous pending timer"]
    C --> S["searchDebounceTimer = setTimeout(loadFiles, 350)<br/>Start a fresh 350ms countdown"]
    S --> Q{"Does user type another key<br/>within 350ms?"}
    Q -- "YES (e.g. typed 'h' after 120ms)" --> K
    Q -- "NO (350ms silence reached!)" --> Run["Timer fires → calls loadFiles()"]
    Run --> Build["URLSearchParams builds:<br/>/api/files?search=photo"]
    Build --> API["fetch() → GET /api/files?search=photo<br/>→ listFiles() → File.findByUserFiltered()"]
    API --> UI["renderTable(files) updates UI once!"]
```

### Timeline View (Typing `"photo"`)
```text
Time (ms)   User Action   What dashboard.js:270-274 Does
───────────────────────────────────────────────────────────────────────
  0 ms      Types 'p'     clearTimeout(null) → sets Timer #1 (due 350ms)
100 ms      Types 'h'     clearTimeout(Timer #1 ❌) → sets Timer #2 (due 450ms)
210 ms      Types 'o'     clearTimeout(Timer #2 ❌) → sets Timer #3 (due 560ms)
300 ms      Types 't'     clearTimeout(Timer #3 ❌) → sets Timer #4 (due 650ms)
390 ms      Types 'o'     clearTimeout(Timer #4 ❌) → sets Timer #5 (due 740ms)
  ...       (user pauses)
740 ms      (350ms idle)  Timer #5 FIRES ✅ → loadFiles() sends 1 GET request!
```

---

## 6.5 Line-by-Line Code Explanation

1. **`let searchDebounceTimer = null;` (`line 270`):**
   Holds the numeric ID returned by `setTimeout()`. Declared *outside* the event listener so it persists between keystrokes (via JavaScript closure).
2. **`filterSearch.addEventListener('input', () => { ... });` (`line 271`):**
   `'input'` fires on every change to the text box — typing, backspacing, pasting with `Ctrl+V`, or clicking the clear `×` button on `<input type="search">`.
3. **`clearTimeout(searchDebounceTimer);` (`line 272`):**
   Cancels the previously scheduled `loadFiles` call if the user typed again before 350 ms elapsed. (Passing `null` on the very first keystroke is safely ignored by JS.)
4. **`searchDebounceTimer = setTimeout(loadFiles, 350);` (`line 273`):**
   Schedules `loadFiles` to run after **350 milliseconds** (via the browser's Web APIs → Callback Queue / Event Loop — another great link back to Q1!).

---

## 6.6 Bonus (Pro Knowledge): Debounce vs Throttle

| | **Debounce** *(Used here)* | **Throttle** |
|---|---|---|
| **Rule** | Run **only after** activity stops for `X` ms | Run **at most once every** `X` ms during continuous activity |
| **If user types non-stop for 3 sec** | Fires **0 times** while typing, **1 time** at the end | Fires repeatedly every `X` ms (e.g. every 350 ms) |
| **Best used for** | **Search boxes**, form validation, window resize end | Scroll listeners, button spam prevention, mouse tracking |

---

# Q7: Jest & Supertest — How Testing Is Implemented and Its Complete Flow

## 7.1 What Are Jest and Supertest?

Your project uses **two libraries together** (listed under `devDependencies` in `package.json:17-20`, because test tools are only needed during development, not in production):

1. **Jest (`^30.5.2`):** The **test runner & assertion framework**. It discovers `*.test.js` files, executes test blocks (`describe`, `it`), runs lifecycle hooks (`beforeAll`, `afterAll`), verifies expected outcomes (`expect(...)`), and prints the PASS/FAIL report.
2. **Supertest (`^7.3.2`):** An **HTTP testing library** built specifically for Node/Express apps. Instead of manually opening port `5000` and running `fetch('http://localhost:5000/...')`, Supertest wraps your Express `app` object (`request(app)`), spins up an **ephemeral internal socket**, fires real HTTP requests (`POST`, `multipart/form-data`, headers, file Buffers), and gives you back `res.statusCode` and `res.body`.

> **What is tested in `tests/auth.test.js`?**
> Satisfying the case-study requirement *"Write test cases for at least one API using JEST"*, `tests/auth.test.js` runs **14 complete integration tests** dedicated to the **Upload API (`POST /api/files`)** — covering authentication, multipart upload, SQLite metadata storage, physical disk verification, filename encoding, MIME whitelist, and Multer size/field limits!

---

## 7.2 How the Project Is Wired for Testing (`package.json` + `server.js`)

### 1. The Test Script (`package.json:9`)
```json
"scripts": {
  "start": "node server.js",
  "dev": "node --watch server.js",
  "test": "jest --runInBand --detectOpenHandles"
}
```
* **`--runInBand`:** By default, Jest spawns multiple parallel worker processes across CPU cores. Because this project uses a **single SQLite file (`data/app.db`)**, parallel processes writing simultaneously can trigger SQLite `SQLITE_BUSY` locking conflicts. `--runInBand` forces Jest to run tests **sequentially in 1 single process**, sharing one DB connection cleanly.
* **`--detectOpenHandles`:** After all tests finish, Node normally exits. If anything (an open TCP server socket, unclosed timer, or stray DB handle) keeps the event loop alive and makes Jest hang, `--detectOpenHandles` pinpoints exactly what stayed open.

### 2. The `require.main === module` Guard (`server.js:62-65`) — *Crucial!*
```javascript
if (require.main === module) {
  app.listen(PORT, () => console.log(`Application running on http://localhost:${PORT}`));
}
module.exports = app;
```
* When you run `node server.js`, `require.main` **is** `server.js` → `true` → `app.listen(5000)` binds port 5000 and stays running forever.
* When Jest runs `const app = require('../server');` (`tests/auth.test.js:5`), `require.main` is **Jest's CLI runner**, NOT `server.js` → `false`! So port `5000` is **never opened** (no port-already-in-use conflicts even if `npm run dev` is running, and Jest won't hang after tests finish!). Instead, `module.exports = app` hands the Express app directly to Supertest.

---

## 7.3 Complete Jest Execution Flow (From `npm test` to Exit)

```mermaid
flowchart TD
    S1["1. Terminal: npm test<br/>Runs: jest --runInBand --detectOpenHandles"] --> S2["2. Jest discovers tests/auth.test.js"]
    S2 --> S3["3. Imports supertest, jwt, fs, path, db, and ../server"]
    S3 --> S4["4. server.js loads:<br/>dotenv.config() → config/db.js (opens data/app.db, creates tables)<br/>→ registers middlewares & routes → require.main === module is FALSE (skips app.listen!)<br/>→ exports app"]
    S4 --> S5["5. beforeAll() hook (lines 22–41)<br/>Registers test user → saves authToken<br/>Registers 2nd user → logs them out → saves revokedToken"]

    S5 --> G1["6. Group 1: Auth Checks (4 tests)<br/>Missing header, forged secret, expired JWT, revoked JWT → 401 before Multer"]
    G1 --> G2["7. Group 2: Valid File Uploads (5 tests)<br/>Uploads .txt/.png/.csv buffers → checks 201 JSON, no internal path leaked,<br/>SQLite files row & physical UUID file inside uploads/"]
    G2 --> G3["8. Group 3: Validation & Multer Limits (5 tests)<br/>No file (400), wrong field name (400), .js disallowed MIME (400),<br/>>5MB buffer (413 LIMIT_FILE_SIZE), 2 files attached (400)"]

    G3 --> Clean["9. afterAll() hook (lines 44–59)<br/>Deletes test files from uploads/<br/>Deletes test users (ON DELETE CASCADE removes files rows) & revoked_tokens row"]
    Clean --> Exit["10. --detectOpenHandles checks for leaked sockets/timers<br/>Prints '14 passed, 14 total' & exits with code 0"]
```

---

## 7.4 Core Jest & Supertest Functions Used in `tests/auth.test.js`

| Keyword / Method | Where Used | Purpose |
|---|---|---|
| `describe(name, fn)` | `lines 11, 70, 123, 236` | Groups related tests into sections (outer Upload API suite + 3 nested groups). |
| `beforeAll(async fn)` | `lines 22–41` | Runs **once** before any test: registers a main user (`authToken`) and a logged-out user (`revokedToken`). |
| `afterAll(fn)` | `lines 44–59` | Runs **once** after all 14 tests finish: unlinks test files from `uploads/` and deletes dummy rows from SQLite. |
| `it(name, async fn)` | 14 times (`lines 71–295`) | Defines one test case. Uses `async`/`await` for Supertest HTTP requests. |
| `request(app).post('/api/files')` | Every test | Uses Supertest to invoke Express directly without starting a live port. |
| `.set('Authorization', ...)` | Authenticated & invalid-token tests | Attaches the `Authorization: Bearer <token>` header. |
| `.field(key, val)` | `display_name` / `name` tests | Adds text fields to a `multipart/form-data` request (parsed into `req.body` by Multer). |
| `.attach(field, buf, opts)` | Upload & error tests | Sends an in-memory `Buffer` as a multipart file upload (no dummy fixture files needed on disk!). |
| `expect(val).toBe(x)` | Status codes, DB checks, `fs.existsSync` | Strict equality (`===`) assertion. |
| `expect(obj).toHaveProperty(k)` / `.not.toHaveProperty(k)` | `toPublic()` assertions (`lines 139–149`) | Confirms `id` exists while internal fields (`path`, `stored_name`, `uploaded_by`) are hidden. |
| `expect(str).toMatch(/regex/i)` | Message, ISO date, UUID filename checks | Case-insensitive regex assertion. |

---

## 7.5 All 14 Test Cases Breakdown (`tests/auth.test.js`)

### Group 1 — Authentication Checks (`authMiddleware`, `lines 70–118`, **4 tests**)
1. **Missing `Authorization` header (`line 71`):** No header sent → `401` (`Authentication required`).
2. **Invalid / forged JWT (`line 80`):** Signed with `'wrong_secret_key'` → `401` (`Invalid token`).
3. **Expired JWT (`line 94`):** Signed with real secret and `expiresIn: '0s'` → `401` (`Token expired`).
4. **Revoked JWT (`line 108`):** Uses `revokedToken` that was logged out in `beforeAll` → `401` (`revoked`).

### Group 2 — Valid File Uploads, Disk & SQLite Metadata (`lines 123–231`, **5 tests**)
5. **Text file + custom `display_name` (`line 124`):**
   * Returns `201`, checks `original_name`, `display_name`, `mime_type` (`text/plain`), `size`, and UTC ISO `uploaded_at`.
   * Checks `toPublic()` hides `path`, `stored_name`, and `uploaded_by`.
   * Queries SQLite `files` table (`uploaded_by === testUserId`, `stored_name` matches UUID + `.txt`) **and** verifies the physical file exists on disk in `uploads/` with exact byte contents!
6. **Image upload without `display_name` (`line 160`):** Uploads PNG magic-bytes buffer → `201`, `display_name` defaults to `'sample.png'`, `stored_name` ends with `.png`.
7. **`name` alias field (`line 181`):** Sends `.field('name', 'Alias Display Name')` with `.csv` file → `201`, `display_name` uses `'Alias Display Name'`.
8. **Trimming & 255-char cap (`line 198`):** Sends `'   ' + 'A'.repeat(300) + '   '` → `201`, trimmed & truncated to `255` characters.
9. **UTF-8 filename encoding (`line 215`):** Uploads `'résumé.txt'` → `201`, `original_name` preserves `'résumé.txt'` (verifying `fixFilenameEncoding` in `fileController.js:30`).

### Group 3 — Validation & Multer Error Handling (`lines 236–297`, **5 tests**)
10. **No file attached (`line 237`):** Form has only `display_name` → `400` (`No file uploaded`).
11. **Wrong field name (`line 246`):** `.attach('wrongField', ...)` instead of `'file'` → `MulterError` → `400` (`Upload error`).
12. **Disallowed MIME type (`line 257`):** Uploads `script.js` (`application/javascript`) → `fileFilter` rejects → `400` (`File type not allowed`).
13. **Oversized file (`line 268`):** Sends `Buffer.alloc(5 * 1024 * 1024 + 1, 'a')` (5 MB + 1 byte) → `MulterError LIMIT_FILE_SIZE` handled by `server.js:49-54` → `413` (`File is too large`).
14. **Multiple files (`line 281`):** Attaches 2 files under `'file'` (`limits.files: 1`) → `MulterError` → `400` (`Upload error`).

---

## 7.6 Smart Design Details & Real Edge Cases Caught

1. **Why `beforeAll` Creates Two Separate Users (`lines 13, 22–41`):**
   If you call `register` and `login` for the **same** user within the **same second**, `jwt.sign({ id }, secret, { expiresIn })` produces the **exact same JWT string** (same `iat` timestamp and same payload)! Revoking that second token would accidentally revoke the main `authToken` too. Creating a dedicated `revokedUsername` user guarantees two distinct tokens.
2. **Why `trackUploadedFile(res.body.id)` + `afterAll()` Is Essential:**
   Because tests hit the real `uploads/` folder and real `data/app.db`, `trackUploadedFile()` records every created file's relative path so `afterAll()` deletes the physical files from disk (`fs.unlinkSync`), and `DELETE FROM users WHERE id = ?` uses SQLite's `ON DELETE CASCADE` (`config/db.js:35`) to clean up all `files` rows automatically.
3. **Why In-Memory `Buffer.from(...)` Is Better Than Committing Fixture Files:**
   Using `Buffer.from(...)` and `Buffer.alloc(5MB + 1)` with `.attach()` creates test payloads dynamically in RAM — keeping the git repository clean with zero dummy binary files.

---

# Q8: Why do we have `authMiddleware` on the `/logout` route (`routes/authRoutes.js:14`)?

In `routes/authRoutes.js`:
```javascript
router.post('/register', register);
router.post('/login', authLimiter, login);
router.post('/logout', authMiddleware, logout); // ← line 14
```

Notice `/register` and `/login` are **public** (no `authMiddleware`), whereas `/logout` **requires `authMiddleware`**. There are **3 specific reasons** for this:

## 8.1 Flow Diagram

```mermaid
flowchart LR
    Req["POST /api/auth/logout<br/>Authorization: Bearer <token>"] --> MW["authMiddleware<br/>(middleware/authMiddleware.js)"]
    MW -- "No header / fake / expired / already revoked" --> Stop["401 Unauthorized<br/>(Stops! DB never touched)"]
    MW -- "Valid HS256 JWT" --> Attach["Sets req.user, req.token, req.tokenExp<br/>Calls next()"]
    Attach --> Ctrl["logout() (authController.js:88-92)<br/>RevokedToken.revoke(req.token, expiresAt)"]
    Ctrl --> Res["200 { message: 'Logged out successfully' }"]
```

## 8.2 Three Reasons Explained

1. **`logout()` depends on `req.token` and `req.tokenExp` set by `authMiddleware`:**
   Look at `controllers/authController.js:88-92`:
   ```javascript
   const logout = (req, res) => {
     const expiresAt = req.tokenExp || Math.floor(Date.now() / 1000) + 86400;
     RevokedToken.revoke(req.token, expiresAt);
     res.json({ message: 'Logged out successfully' });
   };
   ```
   `authMiddleware` (`middleware/authMiddleware.js:29-31`) already parses `Authorization: Bearer <token>`, verifies the signature, and attaches `req.token` and `req.tokenExp = decoded.exp`. Without `authMiddleware`, `req.token` would be `undefined`!

2. **Protects `revoked_tokens` DB table from spam / fake data:**
   `RevokedToken.revoke(...)` writes rows into SQLite (`data/app.db`). Putting `authMiddleware` first guarantees that **only real, validly signed, unexpired JWTs** ever enter `revoked_tokens`. Without it, an unauthenticated attacker could spam `/api/auth/logout` with random garbage strings (`Bearer junk123`) and bloat the database.

3. **Access Control Logic:**
   * `/register` & `/login` **issue** a new token — the user doesn't have one yet, so they cannot pass `authMiddleware`.
   * `/logout` **revokes** an active token — only an authenticated user holding a currently valid, unrevoked JWT can log out (`401` if not logged in or already logged out).

---

# Q9: `controllers/fileController.js` — Complete Word-for-Word, Line-by-Line Explanation

`controllers/fileController.js` (`199 lines`) contains all **business logic** for uploading, listing/filtering, downloading, updating, and deleting files. Below is **every single line, helper, operator, and design decision** explained word for word.

```mermaid
flowchart LR
    Routes["routes/fileRoutes.js<br/>(after authMiddleware + Multer)"] --> Ctrl["controllers/fileController.js"]
    Ctrl -->|"uploadFile / listFiles / downloadFile<br/>updateFile / deleteFile"| Model["models/file.js (SQLite)"]
    Ctrl -->|"fs.existsSync / fs.promises.unlink<br/>res.download"| Disk["uploads/ (Local Disk)"]
```

---

## 9.1 Imports & Base Paths (`lines 1–6`)

```javascript
1: const path = require('path');
2: const fs = require('fs');
3: const File = require('../models/file');
4:
5: const ROOT_DIR = path.join(__dirname, '..');
6: const UPLOAD_DIR = path.join(ROOT_DIR, 'uploads');
```

* **`path`** (`line 1`): Node's built-in module for safely manipulating file paths across Windows (`\`) and Linux (`/`).
* **`fs`** (`line 2`): Node's built-in File System module (`fs.existsSync`, `fs.promises.unlink`).
* **`File`** (`line 3`): Imports our Model (`models/file.js`) that runs all SQLite queries on the `files` table.
* **`__dirname`**: Special Node.js variable holding the folder path of the current file (`.../File_Manager/controllers`).
* **`ROOT_DIR = path.join(__dirname, '..')`** (`line 5`): Moves up one folder (`..`) to the project root (`.../File_Manager`).
* **`UPLOAD_DIR = path.join(ROOT_DIR, 'uploads')`** (`line 6`): Builds the exact absolute path to `.../File_Manager/uploads`.

---

## 9.2 Helper Functions (`lines 10–37`)

### Helper 1: `toIso` (`line 10`)
```javascript
const toIso = (sqliteDate) => sqliteDate.replace(' ', 'T') + 'Z';
```
* **Input:** `sqliteDate`, e.g. `"2026-11-20 01:33:00"` (created by SQLite's `datetime('now')`, which is always UTC time, **without** a timezone label).
* **`.replace(' ', 'T')`:** Replaces the middle space with `'T'` → `"2026-11-20T01:33:00"`.
* **`+ 'Z'`:** Appends `'Z'` (Zulu / UTC marker) → `"2026-11-20T01:33:00Z"`.
* **Why:** Without `'T'` and `'Z'`, `new Date("2026-11-20 01:33:00")` in the browser treats the timestamp as **local time** (e.g. IST `+05:30`), shifting timestamps by 5.5 hours!

---

### Helper 2: `toPublic` (`lines 13–20`)
```javascript
const toPublic = (file) => ({
  id: file.id,
  original_name: file.original_name,
  display_name: file.display_name || file.original_name,
  mime_type: file.mime_type,
  size: file.size,
  uploaded_at: toIso(file.uploaded_at),
});
```
* **`=> ({ ... })`**: Arrow function wrapped in parentheses `(...)` so JavaScript knows `{ ... }` is a returned **object literal**, not a function code block!
* **`file.display_name || file.original_name`**: Fallback — if `display_name` is `null` or empty, return `original_name`.
* **`uploaded_at: toIso(file.uploaded_at)`**: Converts the timestamp to UTC ISO-8601.
* **Security Purpose (Data Sanitizer / DTO):** Deliberately leaves out `file.path`, `file.stored_name` (the server UUID filename), and `file.uploaded_by`. Internal disk paths must never be exposed to clients.

---

### Helper 3: `resolveStoredPath` (`lines 23–26`)
```javascript
const resolveStoredPath = (storedPath) => {
  const absolute = path.resolve(ROOT_DIR, storedPath);
  return absolute.startsWith(UPLOAD_DIR + path.sep) ? absolute : null;
};
```
* **`path.resolve(ROOT_DIR, storedPath)`:** Turns `'uploads/uuid.jpg'` into `'C:\...\File_Manager\uploads\uuid.jpg'`. (Note: if `storedPath` somehow had `../../Windows/System32/config`, `path.resolve` resolves those `..` segments completely.)
* **`absolute.startsWith(UPLOAD_DIR + path.sep)`:** Verifies the resolved path is **strictly inside `uploads/`** (`path.sep` is `\` on Windows, `/` on Linux).
  * **Why `+ path.sep` matters:** Without the trailing slash (`uploads\`), a sneaky folder named `uploads_secret\file.txt` would still pass `.startsWith('...\uploads')`! Including `path.sep` closes that loophole.
* **`? absolute : null`**: Ternary operator — returns the safe `absolute` path if valid, otherwise `null` (Path Traversal defense).

---

### Helper 4: `fixFilenameEncoding` (`line 30`)
```javascript
const fixFilenameEncoding = (name) => Buffer.from(name, 'latin1').toString('utf8');
```
* **Why:** Browsers send multipart filenames encoded in **UTF-8**, but Multer/Busboy decodes the header bytes using **Latin-1 (ISO-8859-1)** by default. That turns `"résumé.txt"` into `"rÃ©sumÃ©.txt"`!
* **`Buffer.from(name, 'latin1')`:** Recovers the exact original raw bytes.
* **`.toString('utf8')`:** Decodes those exact bytes properly as UTF-8, restoring `"résumé.txt"` or Hindi characters cleanly.

---

### Helper 5: `parseId` (`line 33`)
```javascript
const parseId = (value) => (/^\d+$/.test(value) ? Number(value) : null);
```
* URL parameters (`req.params.id`) are always **strings** (e.g., `"5"` or `"abc"`).
* **Regex `/^\d+$/`:**
  * `^` = start of string
  * `\d` = a digit (`0–9`)
  * `+` = one or more digits
  * `$` = end of string
* **`.test(value)`:** Returns `true` ONLY if the **entire** string consists of positive digits.
  * `"5"` → `true` → `Number("5")` returns `5`.
  * `"5abc"`, `"-1"`, `"1.5"`, `"abc"` → `false` → returns `null`.
  * *(Why not `parseInt("5abc")`? Because `parseInt("5abc")` silently returns `5`! This regex is strict.)*

---

## 9.3 `uploadFile` — `POST /api/files` (`lines 40–68`)

```javascript
40: const uploadFile = async (req, res) => {
41:   if (!req.file) {
42:     return res.status(400).json({ message: 'No file uploaded (use the field name "file")' });
43:   }
```
* **`async (req, res)`:** Marks the function asynchronous so we can use `await` inside, and in **Express 5**, any thrown error automatically forwards to the central error handler (`server.js:47`).
* **`if (!req.file)`:** Multer sets `req.file` only if a file was uploaded under field name `'file'`. If missing, stops immediately with `400 Bad Request`.

```javascript
45:   const rawOriginalName = fixFilenameEncoding(req.file.originalname).slice(0, 255);
46:   const rawDisplayName = req.body?.name || req.body?.display_name;
47:   const displayName =
48:     typeof rawDisplayName === 'string' && rawDisplayName.trim().length > 0
49:       ? rawDisplayName.trim().slice(0, 255)
50:       : rawOriginalName;
```
* **`line 45`:** Fixes UTF-8 filename encoding and truncates to `255` characters (`.slice(0, 255)`).
* **`line 46`:** Uses optional chaining (`req.body?.name`) so it won't crash if `req.body` is undefined; accepts either `name` or `display_name`.
* **`lines 47–50`:** Checks `typeof rawDisplayName === 'string'` (prevents crashes if someone sends an array/object) and `trim().length > 0` (rejects blank whitespace). If valid, trims spaces and caps at `255` chars; otherwise falls back to `rawOriginalName`.

```javascript
52:   try {
53:     const saved = File.create({
54:       original_name: rawOriginalName,
55:       display_name: displayName,
56:       stored_name: req.file.filename,
57:       mime_type: req.file.mimetype,
58:       size: req.file.size,
59:       path: path.posix.join('uploads', req.file.filename),
60:       uploaded_by: req.user.id,
61:     });
62:     res.status(201).json(toPublic(saved));
63:   } catch (err) {
64:     await fs.promises.unlink(req.file.path).catch(() => { });
65:     throw err;
66:   }
```
* **`stored_name: req.file.filename`:** The safe `<UUID>.<ext>` generated by Multer (`routes/fileRoutes.js:39`).
* **`path.posix.join('uploads', req.file.filename)` (`line 59`):** Forces forward slashes (`'uploads/uuid.jpg'`) regardless of Windows `\`, keeping DB paths portable across OSes.
* **`uploaded_by: req.user.id` (`line 60`):** Taken **exclusively** from the verified JWT (`authMiddleware`), never from `req.body`.
* **`res.status(201).json(toPublic(saved))` (`line 62`):** Sends `201 Created` with sanitized metadata.
* **Orphan File Cleanup (`lines 63–67`):** Because Multer already saved the file onto disk *before* `uploadFile` ran, if `File.create(...)` fails (e.g., DB error), `await fs.promises.unlink(req.file.path)` deletes that disk file so no orphan remains. `.catch(() => {})` prevents an unlink failure from hiding the real DB error, and `throw err;` passes the original error to `server.js:47`!

---

## 9.4 `listFiles` — `GET /api/files` (`lines 76–80`)

```javascript
76: const listFiles = async (req, res) => {
77:   const { search, type, sort, order } = req.query;
78:   const files = File.findByUserFiltered(req.user.id, { search, type, sort, order });
79:   res.json(files.map(toPublic));
80: };
```
* **`const { search, type, sort, order } = req.query;` (`line 77`):** Extracts URL query parameters (from `?search=photo&type=image/jpeg&sort=size&order=desc`). Any missing param is `undefined`.
* **`File.findByUserFiltered(...)` (`line 78`):** Queries SQLite strictly filtered by `uploaded_by = req.user.id`, applying safe parameterized `LIKE`/`=` filters and whitelisted `ORDER BY` sorting (`models/file.js:53-74`).
* **`files.map(toPublic)` (`line 79`):** Runs `toPublic()` on every DB row in the array and returns `200 OK` JSON.

---

## 9.5 `downloadFile` — `GET /api/files/:id/download` (`lines 83–105`)

```javascript
83: const downloadFile = async (req, res) => {
84:   const id = parseId(req.params.id);
85:   const file = id && File.findByIdAndUser(id, req.user.id);
86:   if (!file) return res.status(404).json({ message: 'File not found' });
```
* **`parseId(req.params.id)` (`line 84`):** Parses `:id` from `/api/files/5/download` into `5` (or `null`).
* **`id && File.findByIdAndUser(id, req.user.id)` (`line 85`):** Short-circuit evaluation — if `id` is `null`, doesn't even touch SQLite; otherwise queries `WHERE id = ? AND uploaded_by = ?` (**IDOR protection**).
* **`if (!file)` (`line 86`):** Returns `404` whether the file doesn't exist OR belongs to someone else (never confirms existence of other users' files!).

```javascript
88:   const absolutePath = resolveStoredPath(file.path);
89:   if (!absolutePath || !fs.existsSync(absolutePath)) {
90:     return res.status(404).json({ message: 'File is missing on the server' });
91:   }
```
* Checks path traversal safety (`resolveStoredPath`) AND verifies the physical file actually exists on disk (`fs.existsSync`).

```javascript
94:   let downloadFilename = file.display_name || file.original_name;
95:   const ext = path.extname(file.original_name);
96:   if (ext && !downloadFilename.toLowerCase().endsWith(ext.toLowerCase())) {
97:     downloadFilename += ext;
98:   }
```
* **`path.extname('photo.jpg')` → `'.jpg'`:** If the user renamed `display_name` to `"Holiday"` (no `.jpg`), this appends `.jpg` → `"Holiday.jpg"` so the user's OS knows what program should open it! Uses `.toLowerCase()` so `"Holiday.JPG"` doesn't become `"Holiday.JPG.jpg"`.

```javascript
100:   res.download(absolutePath, downloadFilename, (err) => {
101:     if (err && !res.headersSent) {
102:       res.status(500).json({ message: 'Could not send file' });
103:     }
104:   });
```
* **`res.download(path, filename, cb)`:** Express sets `Content-Disposition: attachment; filename="..."` + `Content-Type` and streams the file.
* **`!res.headersSent` (`line 101`):** Crucial Express guard — you cannot send a `500 JSON` response if the file stream already started sending HTTP headers/bytes to the client (`ERR_HTTP_HEADERS_SENT`).

---

## 9.6 `updateFile` — `PUT /api/files/:id` (`lines 108–171`)

```javascript
108: const updateFile = async (req, res) => {
109:   const id = parseId(req.params.id);
110:   const existingFile = id && File.findByIdAndUser(id, req.user.id);
111:   if (!existingFile) {
112:     if (req.file) {
113:       await fs.promises.unlink(req.file.path).catch(() => { });
114:     }
115:     return res.status(404).json({ message: 'File not found' });
116:   }
```
* **Important Multer timing detail:** Because `upload.single('file')` runs *before* `updateFile` (`routes/fileRoutes.js:67`), if a user sends a replacement file to a non-existent or unauthorized `:id`, Multer already wrote `req.file` to disk! Lines `112–114` immediately delete that orphan upload before returning `404`.

```javascript
118:   const rawDisplayName = req.body?.name ?? req.body?.display_name;
119:   const hasNewName = typeof rawDisplayName === 'string' && rawDisplayName.trim().length > 0;
120:   const newDisplayName = hasNewName ? rawDisplayName.trim().slice(0, 255) : undefined;
121:
122:   const updateData = {};
123:   if (newDisplayName !== undefined) {
124:     updateData.display_name = newDisplayName;
125:   }
126:
127:   const oldAbsolutePath = resolveStoredPath(existingFile.path);
```
* **`??` (Nullish Coalescing):** Picks `req.body.name` unless it is `null`/`undefined`, in which case picks `req.body.display_name`.
* Stores `newDisplayName` in `updateData` only if non-empty, and saves `oldAbsolutePath` so we can clean up the old file *after* replacing it.

```javascript
130:   if (req.file) {
131:     const rawOriginalName = fixFilenameEncoding(req.file.originalname).slice(0, 255);
132:     updateData.original_name = rawOriginalName;
133:     updateData.stored_name = req.file.filename;
134:     updateData.mime_type = req.file.mimetype;
135:     updateData.size = req.file.size;
136:     updateData.path = path.posix.join('uploads', req.file.filename);
137:
138:     if (newDisplayName === undefined && (!existingFile.display_name || existingFile.display_name === existingFile.original_name)) {
139:       updateData.display_name = rawOriginalName;
140:     }
141:   }
```
* If a replacement file was attached (`req.file`), updates all 5 file metadata columns (`original_name`, `stored_name`, `mime_type`, `size`, `path`).
* **Smart UX (`lines 138–140`):** If the user didn't pass a new `display_name` AND hadn't previously given the old file a custom name (its `display_name` was equal to its old `original_name`), update `display_name` to match the new file's name! (Whereas if they *had* named it `"Resume"`, keep `"Resume"`!)

```javascript
144:   if (Object.keys(updateData).length === 0) {
145:     return res.status(400).json({ message: 'No update data provided (provide a new file or display name)' });
146:   }
```
* `Object.keys(updateData).length === 0` catches empty `PUT` requests (neither new file nor valid `display_name`).

```javascript
148:   try {
149:     const updated = File.updateByIdAndUser(id, req.user.id, updateData);
150:     if (!updated) {
151:       if (req.file) await fs.promises.unlink(req.file.path).catch(() => { });
152:       return res.status(404).json({ message: 'File not found' });
153:     }
154:
155:     if (req.file && oldAbsolutePath) {
156:       await fs.promises.unlink(oldAbsolutePath).catch((err) => {
157:         if (err.code !== 'ENOENT') {
158:           console.error(`Could not delete old file ${oldAbsolutePath}:`, err.message);
159:         }
160:       });
161:     }
162:
163:     res.json(toPublic(updated));
164:   } catch (err) {
165:     if (req.file) {
166:       await fs.promises.unlink(req.file.path).catch(() => { });
167:     }
168:     throw err;
169:   }
```
* **`File.updateByIdAndUser(...)` (`line 149`):** Uses SQLite `COALESCE` so omitted fields stay unchanged.
* **Safe Two-Step Swap:**
  * Only **after** the DB update succeeds (`lines 155–161`) do we delete `oldAbsolutePath`! Ignoring `ENOENT` (*Error NO ENTry* = file already gone on disk).
  * If DB update returns null (`line 151`) or throws (`line 166`), we delete the **new** uploaded `req.file.path` so the old DB record & old file remain intact (rollback!).

---

## 9.7 `deleteFile` — `DELETE /api/files/:id` (`lines 174–197`)

```javascript
174: const deleteFile = async (req, res) => {
175:   const id = parseId(req.params.id);
176:   const file = id && File.findByIdAndUser(id, req.user.id);
177:   if (!file) return res.status(404).json({ message: 'File not found' });
178:
179:   const deleted = File.deleteByIdAndUser(id, req.user.id);
180:   if (!deleted) return res.status(404).json({ message: 'File not found' });
```
* Verifies `id` + ownership (`findByIdAndUser`), then deletes the SQLite record **first** (`deleteByIdAndUser`).
* **Why DB first, Disk second?** If you deleted the disk file first and then the DB delete failed, the user would see a broken record pointing to a missing file (`404` on download). Deleting the DB record first prevents ghost records.

```javascript
185:   const absolutePath = resolveStoredPath(file.path);
186:   if (absolutePath) {
187:     try {
188:       await fs.promises.unlink(absolutePath);
189:     } catch (err) {
190:       if (err.code !== 'ENOENT') {
191:         console.error(`Could not delete ${absolutePath}:`, err.message);
192:       }
193:     }
194:   }
195:
196:   res.json({ message: 'File deleted' });
197: };
```
* Safely resolves `absolutePath` inside `uploads/` and deletes the physical file (`fs.promises.unlink`).
* Ignores `ENOENT` (if someone manually deleted the file from `uploads/` already) and logs unexpected FS errors without crashing the response since the DB record is already gone.

---

## 9.8 Exports (`line 199`)

```javascript
module.exports = { uploadFile, listFiles, downloadFile, updateFile, deleteFile };
```
* Exports all 5 controller handlers as named properties so [`routes/fileRoutes.js`](file:///C:/Users/ASUS/OneDrive/Desktop/File_Manager/routes/fileRoutes.js#L8-L14) can import and attach each one to its HTTP route (`POST /`, `GET /`, `GET /:id/download`, `PUT /:id`, `DELETE /:id`).

---

# Q10: Why have we used `express.static` in `server.js:22`?

```javascript
app.use(express.static(path.join(__dirname, 'public')));
```

## 10.1 What Is a "Static" File?
A **static file** is any file sent to the browser **exactly as it sits on disk**, without running backend logic or building JSON dynamically — such as your CSS stylesheets and frontend JavaScript files inside `public/`:
* `public/css/login.css`, `public/css/register.css`, `public/css/dashboard.css`
* `public/js/login.js`, `public/js/register.js`, `public/js/dashboard.js`

## 10.2 Why We Need `express.static`
By default, **Express blocks direct access to ALL folders on your server** for security (otherwise anyone could visit `http://localhost:5000/.env` or `http://localhost:5000/data/app.db` and steal your secrets and database!).

When `views/dashboard.html` loads in the browser, it contains:
```html
<link rel="stylesheet" href="/css/dashboard.css">
<script src="/js/dashboard.js"></script>
```
The browser automatically sends two separate HTTP requests:
1. `GET http://localhost:5000/css/dashboard.css`
2. `GET http://localhost:5000/js/dashboard.js`

* **Without `express.static('public')`:** Express has no routes for `/css/dashboard.css` or `/js/dashboard.js` → both return **`404 Not Found`** → your page looks unstyled and buttons stop working!
* **With `express.static(path.join(__dirname, 'public'))`:** Express exposes **ONLY** the `public/` folder to the browser, sets the proper `Content-Type` (`text/css` or `application/javascript`), and serves those files automatically (note the URL omits `public/` — `/css/dashboard.css` maps to `public/css/dashboard.css`).

## 10.3 Why `path.join(__dirname, 'public')` Instead of Just `'public'`?
* Using a relative string `'public'` depends on **where** you ran `node` from (Current Working Directory). If you run `node File_Manager/server.js` from Desktop, `'public'` breaks.
* `path.join(__dirname, 'public')` always resolves relative to `server.js`'s own folder, regardless of where the command was launched.

## 10.4 Why Put `express.static` Near the Top (`server.js:22`)?
Static requests (`/css/...`, `/js/...`) match and finish immediately **before** `express.json()` or any routers run — saving unnecessary work on every asset request. And because `uploads/` and `data/` are **outside** `public/`, nobody can ever access `.env`, `app.db`, or uploaded files directly via URL without going through `authMiddleware`!

---

*Ask your next questions anytime — I will append them straight into this `docs/Revision.md` file!*
