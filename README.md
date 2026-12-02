<div align="center">

# 🏏 PitchMate

**Your Game. Your Pitch.**

A full-stack cricket turf marketplace where players discover and book pitches, owners manage their venues, and admins keep the platform running.

![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma)
![Tailwind](https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss&logoColor=white)
![Razorpay](https://img.shields.io/badge/Payments-Razorpay-0C2451)

</div>

---

## Table of contents

- [About](#about)
- [Features](#features)
- [Tech stack](#tech-stack)
- [System architecture](#system-architecture)
- [How the main flows work](#how-the-main-flows-work)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Scripts](#scripts)
- [Testing](#testing)
- [Deployment](#deployment)
- [Security](#security)
- [Documentation](#documentation)
- [Team](#team)

---

## About

PitchMate connects cricket players with turf owners. A player can search turfs by city, pick a time slot, pay online and get a confirmed booking. An owner can list venues, set prices, block slots, check players in and see analytics. An admin approves owners and venues and monitors payments, refunds and system health.

The app is a **modular monolith**: one Next.js application (UI and API together) talking to one PostgreSQL database.

## Features

### 👤 Customer (player)

- Register, verify email, log in (email + password or Google)
- Search turfs by city, date and filters, in list or map view
- Venue page with photo gallery, pitches, add-ons, amenities and reviews
- Live slot availability and live price quote (pricing rules, add-ons, platform fee, tax, coupons)
- Slot is **held** for a few minutes while the player pays through Razorpay
- Booking history, receipts (PDF), calendar file (.ics), cancel and reschedule with refund quote
- Favorites, notifications and post-session reviews

### 🏟️ Owner

- Owner registration with admin approval
- Venue wizard with draft saving, image upload and publish workflow
- Pitches, operating hours, schedule exceptions and pricing rules
- Calendar view, block and unblock slots, manual (offline) bookings
- Check-in with token, complete or mark no-show
- Coupons, cancellation policies, refunds and review replies
- Staff invitations with per-venue permissions
- Analytics (revenue, occupancy, bookings) and CSV reports

### 🛡️ Admin

- Approve or reject owners and venues, suspend or restore venues
- Manage users, bookings, payments, refunds and coupons
- Moderate reviews
- Audit logs, platform settings and reports
- System health and data-integrity checks with recovery tools

### ⚙️ Platform

- No double booking, enforced by database locks and constraints
- Signed Razorpay webhooks with server-side payment verification
- Background jobs for hold expiry, payment reconciliation, reminders and email outbox
- Dark and light theme, accessible UI (WCAG 2.2 AA target)

## Tech stack

| Layer         | Technology                                                    |
| ------------- | ------------------------------------------------------------- |
| Framework     | Next.js 16 (App Router), React 19, TypeScript                 |
| Styling / UI  | Tailwind CSS 4, Radix UI, class-variance-authority, next-themes, Sonner |
| Forms         | React Hook Form + Zod                                         |
| Auth          | NextAuth (Auth.js) v4, JWT sessions, Argon2id password hashing |
| Database      | PostgreSQL 17, Prisma 7 (`pg` adapter)                        |
| Payments      | Razorpay                                                      |
| Email         | Nodemailer (SMTP, Gmail supported)                            |
| Media         | Cloudinary (or local storage in development), Sharp           |
| Maps / Charts | Leaflet, Recharts                                             |
| Documents     | pdf-lib (receipts)                                            |
| Observability | OpenTelemetry, structured logs, health endpoints              |
| Testing       | Vitest, Playwright, axe-core                                  |
| Tooling       | Bun, ESLint, Prettier, Docker, GitHub Actions                 |

## System architecture

```mermaid
flowchart LR
  User["Browser<br/>(Customer / Owner / Admin)"] --> Edge["Next.js proxy<br/>CSP + security headers"]
  Edge --> Pages["Server Components<br/>(pages + guards)"]
  Edge --> API["Route Handlers<br/>(/api/*)"]
  Pages --> Guards["Session + role guards"]
  API --> Guards
  Guards --> Services["Domain services<br/>auth, bookings, payments,<br/>venues, pricing, jobs"]
  Services --> Repos["Repositories"]
  Repos --> Prisma["Prisma + pg pool"]
  Prisma --> DB[("PostgreSQL")]
  Services --> Razorpay["Razorpay"]
  Razorpay -- "signed webhook" --> API
  Services --> Mail["SMTP / email"]
  Services --> Cloud["Cloudinary"]
  Cron["Scheduler / cron"] -- "internal job endpoints" --> API
```

**Layers**

1. **UI**: Server Components render pages; Client Components handle forms, dialogs, theme and payment.
2. **Route handlers**: read the request, validate with Zod and map results to HTTP responses.
3. **Guards**: check the session, role (`CUSTOMER`, `OWNER`, `ADMIN`) and owner approval on the server.
4. **Services**: business rules (booking, pricing, payment, refunds, jobs).
5. **Repositories**: all database queries and transactions through Prisma.
6. **PostgreSQL**: single source of truth, including slot inventory and locks.

## How the main flows work

### Sign up and log in

```mermaid
sequenceDiagram
  participant U as User
  participant F as Next.js (form)
  participant A as API / Auth.js
  participant D as PostgreSQL
  participant M as Email

  U->>F: Fill register form
  F->>A: POST /api/auth/register
  A->>A: Zod validate + rate limit + Argon2 hash
  A->>D: Create user + verification token (SHA-256 digest)
  A-->>F: 201 Created
  A->>M: Send verification link (after response)
  U->>F: Open link, enter password
  F->>A: POST /api/auth/verify-email
  A->>D: Mark email verified
  U->>F: Log in
  F->>A: POST /api/auth/callback/credentials
  A->>D: Verify password, status and email
  A-->>U: HttpOnly JWT cookie, then redirect by role
```

### Booking and payment

```mermaid
sequenceDiagram
  participant P as Player
  participant App as PitchMate API
  participant DB as PostgreSQL
  participant RP as Razorpay

  P->>App: Choose slots, request quote
  P->>App: Create booking (Idempotency-Key)
  App->>DB: Lock rows, slot AVAILABLE to HELD
  App-->>P: Booking PENDING_PAYMENT + hold timer
  P->>App: Create payment order
  App->>RP: Create order
  P->>RP: Pay in Razorpay checkout
  RP-->>P: Payment result
  P->>App: Verify payment
  RP->>App: Signed webhook
  App->>RP: Fetch payment to confirm
  App->>DB: Booking CONFIRMED, slot BOOKED
  App-->>P: Confirmation + receipt email
```

**Booking states:** `PENDING_PAYMENT → CONFIRMED → CHECKED_IN → COMPLETED`, with `EXPIRED`, `CANCELLED`, `RESCHEDULED` and `NO_SHOW` as other outcomes.
**Slot states:** `AVAILABLE → HELD → BOOKED`, plus `BLOCKED` for owner maintenance.

If the payment is not completed before the hold deadline, a background job expires the booking and frees the slot.

## Project structure

```text
pitchmate/
├── docs/                    # Architecture, API, DB, security, payments, ops guides
├── prisma/
│   ├── schema.prisma        # 49 models, 26 enums
│   ├── migrations/
│   └── seed.ts              # Admin and demo data
├── public/                  # Images and logos
├── scripts/                 # Jobs, smoke tests, load tests, DB audit
├── src/
│   ├── app/
│   │   ├── (public)/        # Home, turf search, venue pages, policies
│   │   ├── (auth)/          # Login, register, verify, reset password
│   │   ├── (customer)/      # Dashboard, bookings, checkout
│   │   ├── owner/           # Owner workspace
│   │   ├── admin/           # Admin workspace
│   │   └── api/             # Route handlers
│   ├── components/          # ui, forms, layouts, bookings, venues, operations
│   ├── modules/             # Domain logic (auth, bookings, payments, venues,
│   │                        #   pricing, inventory, jobs, refunds, reviews, ...)
│   ├── lib/                 # Auth, Prisma, env, logging, helpers
│   ├── config/              # Navigation and dashboard config
│   └── proxy.ts             # CSP and security headers
├── tests/                   # unit, integration, e2e
├── Dockerfile
└── docker-compose.yml       # Local PostgreSQL
```

## Getting started

### Prerequisites

- [Bun](https://bun.sh) 1.4+
- Node.js 20.19+, 22.12+ or 24+
- Docker with Compose (for local PostgreSQL)
- OpenSSL

### 1. Clone and install

```bash
git clone https://github.com/<your-username>/<your-repo>.git
cd <your-repo>
bun install --frozen-lockfile
```

### 2. Configure environment

```bash
cp .env.example .env
openssl rand -base64 48      # paste the output as AUTH_SECRET
```

Keep `DATABASE_URL` consistent with the `POSTGRES_*` values and use `http://localhost:3000` for `APP_URL`.

### 3. Start the database and run migrations

```bash
docker compose up -d --wait
bun run db:generate
bun run db:migrate
```

### 4. (Optional) Seed data

```bash
# Admin account: set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (16+ chars) in .env
bun run db:seed

# Demo venues in 4 cities + demo owner and player accounts:
# set DEMO_ACCOUNT_PASSWORD (16+ chars) in .env
bun run db:seed:demo
```

### 5. Run

```bash
bun run dev
```

Open <http://localhost:3000>. In local mode, verification and reset emails are saved as files in `.pitchmate-mail/`. Open the full link, including the `#` fragment.

## Configuration

Copy `.env.example` and fill in the values. Never commit your real `.env`.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `DIRECT_DATABASE_URL` | Optional direct connection for Prisma migrations |
| `AUTH_SECRET` | Random secret, at least 32 characters |
| `APP_URL` | App origin, no trailing slash (HTTPS in production) |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Enable Google sign-in |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Email delivery |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Payments (start with test keys) |
| `BOOKING_HOLD_MINUTES` | How long a slot stays held during payment |
| `MAX_ACTIVE_HOLDS_PER_USER` | Limit of simultaneous holds per player |
| `PLATFORM_FEE_PAISE`, `TAX_RATE_BPS` | Fee and tax applied to bookings |
| `INTERNAL_JOB_SECRET`, `CRON_SECRET` | Protect background job endpoints |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Hosted image uploads (local folder is used if unset) |
| `DEFAULT_TIMEZONE`, `DEFAULT_CURRENCY` | Defaults: `Asia/Kolkata`, `INR` |
| `SLOT_GENERATION_DAYS` | How many days of slots are generated ahead |

### Sending email with Gmail

Enable 2-Step Verification, create a Google [App Password](https://support.google.com/accounts/answer/185833) and set:

```dotenv
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=your-account@gmail.com
SMTP_PASS=your-google-app-password
SMTP_FROM=your-account@gmail.com
```

### Payments

Create a Razorpay test account, add the keys to `.env`, and point the webhook to `https://<your-domain>/api/webhooks/razorpay`. See [docs/PAYMENT_INTEGRATION.md](docs/PAYMENT_INTEGRATION.md).

### Background jobs

Run this about once a minute from a scheduler (or call the internal endpoints with `INTERNAL_JOB_SECRET`):

```bash
bun run bookings:work
```

It expires unpaid holds, reconciles payments, sends reminders and processes the email outbox. Use `bun run slots:extend` to generate future slots.

## Scripts

| Command | What it does |
| --- | --- |
| `bun run dev` | Start the dev server |
| `bun run build` / `bun run start` | Production build and server |
| `bun run lint` / `bun run typecheck` | Lint and type check |
| `bun run format` | Format with Prettier |
| `bun run db:migrate` | Create and apply migrations (dev) |
| `bun run db:deploy` | Apply committed migrations (production) |
| `bun run db:studio` | Open Prisma Studio |
| `bun run db:seed` / `db:seed:demo` | Seed admin / demo data |
| `bun run test` | Unit and integration tests |
| `bun run test:e2e` | Playwright browser tests |
| `bun run test:security` | Security tests and dependency audit |
| `bun run test:contention` | Booking race-condition test |

## Testing

```bash
bun run lint
bun run typecheck
bun run test
bun run build
```

Integration and browser tests need a separate disposable database. Set `TEST_DATABASE_URL`, apply migrations to it, then:

```bash
bun run test
bunx playwright install chromium
bun run test:e2e
```

The concurrency tests cover 100 customers racing for one slot, overlapping multi-slot selections, expiry racing payment capture, and repeated delivery of one signed webhook.

## Deployment

- **Vercel**: connect the repo, set the environment variables, run `bun run db:deploy` against the production database.
- **Docker**: the included `Dockerfile` builds a standalone image with a health check on `/api/health/live`.

Create the first production admin from a trusted environment:

```bash
NODE_ENV=production bun run db:provision-admin --confirm
```

Details: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Security

- Passwords hashed with **Argon2id**; email must be verified before login
- JWT in **HttpOnly** cookies; role and status are re-checked from the database on every protected request
- Changing a password revokes all earlier sessions
- Verification and reset tokens are stored only as SHA-256 digests and travel in the URL fragment
- Zod validation on every input, rate limiting backed by PostgreSQL, parameterized queries
- Idempotency keys on booking creation
- Razorpay webhooks verified by HMAC signature and confirmed against the provider API
- Security headers: CSP, HSTS, `X-Frame-Options`, `nosniff`, referrer and permissions policies
- Audit log for sensitive actions

Full details: [docs/SECURITY.md](docs/SECURITY.md).

## Documentation

| Topic | File |
| --- | --- |
| Architecture and folders | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Database and ER diagram | [docs/DATABASE.md](docs/DATABASE.md) |
| API reference | [docs/API.md](docs/API.md) |
| Booking engine and states | [docs/BOOKING_ENGINE.md](docs/BOOKING_ENGINE.md), [docs/BOOKING_STATE_MACHINE.md](docs/BOOKING_STATE_MACHINE.md) |
| Concurrency control | [docs/CONCURRENCY_CONTROL.md](docs/CONCURRENCY_CONTROL.md) |
| Payments and webhooks | [docs/PAYMENT_INTEGRATION.md](docs/PAYMENT_INTEGRATION.md), [docs/PAYMENT_WEBHOOKS.md](docs/PAYMENT_WEBHOOKS.md) |
| Pricing and slots | [docs/PRICING_RULES.md](docs/PRICING_RULES.md), [docs/SLOT_GENERATION.md](docs/SLOT_GENERATION.md) |
| Background jobs | [docs/BACKGROUND_JOBS.md](docs/BACKGROUND_JOBS.md) |
| Design system | [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) |
| Deployment and operations | [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), [docs/MONITORING.md](docs/MONITORING.md) |

## Team

| Name | Responsibility |
| --- | --- |
| **Aman** | Authentication (login, signup, verification, password reset) and Admin panel |
| **Prince** | Turf management for owners and the customer booking experience |
| **Chandani** | Payments (Razorpay) and UI / design system |

---

<div align="center">

Made with ❤️ for cricket lovers.

</div>
