# TripLedger

> **Every Rupee. Every Journey. Accounted For.**

TripLedger is a production-quality, mobile-first, centralized travel expense management platform and installable PWA built for group trips (seeded for **Family South India Trip 2026–27** across **10 travellers** in **3 families**).

TripLedger is built for this group trip: Jitendra Deshpande, Kishor Lokhande, and Ajay Shikhare can sign in and record expenses, while the ledger keeps family-wise totals, individual member statements, category breakdowns, daily summaries, destination expenditures, budgets, receipts, and downloadable PDF/Excel reports.

---

## Architecture & Project Structure

```
tripledger/
  client/                # React + Vite + TypeScript + Tailwind CSS + Recharts + Dexie PWA
  server/                # Node.js + Express + TypeScript + Prisma + PostgreSQL
    prisma/
      schema.prisma      # Normalized integer-paise PostgreSQL schema
      seed.ts            # Initial trip, 5 destinations, 10 days, 3 families, 10 members, 7 categories
    src/
      config/            # Env & Prisma client
      middleware/        # JWT authentication, ADMIN role guard, centralized error handler
      routes/            # REST API endpoints
      services/          # Split engine, analytics reconciliation, PDF & Excel report generation
      utils/             # Integer-paise money arithmetic, audit logging, API response helpers
    tests/               # Unit & PostgreSQL integration tests (Vitest + Supertest)
  .env.example           # Root environment template
  README.md              # Documentation & deployment guide
```

### Financial Integrity Rules
- **Integer Paise Arithmetic:** All amounts are stored and calculated in integer paise (`1 INR = 100 paise`). No floating-point arithmetic is used in financial splits or totals.
- **Exact Reconciliation:** Every expense creates `ExpenseSplit` rows inside a database transaction such that `SUM(allocatedAmountPaise) === Expense.amountPaise`.
- **Historical Preservation & Soft Delete:** `ExpenseSplit` snapshots `familyId` alongside `memberId`. Expenses use soft deletion (`deletedAt`) with mandatory `ActivityLog` audit records.
- **Offline Idempotency:** Expenses created offline receive a client-generated UUID (`clientId`), stored in IndexedDB (`Dexie.js`) and synced idempotently to prevent duplicates.

---

## Seeded Accounts

| Family | Email | Password | Permissions |
| --- | --- | --- | --- |
| **JD — Jitendra Deshpande** | `jitendra@gmail.com` | `jitendra123` | Can log expenses and manage trip records |
| **KL — Kishor Lokhande** | `kishor@gmail.com` | `kishor123` | Can log expenses and manage trip records |
| **AS — Ajay Shikhare** | `ajay@gmail.com` | `ajay123` | Can log expenses and manage trip records |

---

## Local Setup & Installation

### Prerequisites
- Node.js 20+
- PostgreSQL 15+ (or Supabase PostgreSQL connection string)

### 1. Configure Environment Variables

Copy `.env.example` into `server/.env` and `client/.env`:

```bash
# server/.env
PORT=4000
NODE_ENV=development
CLIENT_URL=http://localhost:5173
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/tripledger?schema=public"
JWT_SECRET="replace-with-a-long-random-secret-at-least-32-chars"
JWT_EXPIRES_IN="7d"

# Optional: Supabase Storage for receipts (falls back to server/uploads/ when blank)
SUPABASE_URL=""
SUPABASE_SERVICE_ROLE_KEY=""
SUPABASE_RECEIPTS_BUCKET="trip-receipts"
```

```bash
# client/.env
VITE_API_URL=http://localhost:4000/api
```

### 2. Install Dependencies, Migrate, & Seed

```bash
cd server
npm install
npx prisma generate
npx prisma migrate deploy
npx tsx prisma/seed.ts

cd ../client
npm install
```

### 3. Run Development Servers

```bash
# Terminal 1 (Backend on http://localhost:4000)
cd server
npm run dev

# Terminal 2 (Frontend on http://localhost:5173)
cd client
npm run dev
```

### 4. Run Automated Tests

```bash
cd server
npm test
```

---

## REST API Documentation

All protected endpoints require `Authorization: Bearer <token>`. Write endpoints require `ADMIN` role (`403 Forbidden` for `MEMBER`).

### Authentication
- `POST /api/auth/login` — Email + password login, returns JWT & user profile
- `POST /api/auth/logout` — Records logout audit event
- `GET /api/auth/me` — Returns current authenticated user

### Trips & Activity Logs
- `GET /api/trips` — List trips
- `POST /api/trips` — Create new trip (Admin only)
- `GET /api/trips/:id` — Get full trip context (destinations, tripDays, families, members)
- `PATCH /api/trips/:id` — Update trip details / active flag (Admin only)
- `PATCH /api/trips/:tripId/days/:dayId` — Edit day destination/notes (Admin only)
- `GET /api/trips/:tripId/activity-logs` — View audit trail (Admin only)

### Families & Members
- `GET /api/families` | `GET /api/families/:id` | `POST /api/families` (Admin) | `PATCH /api/families/:id` (Admin)
- `GET /api/members` | `GET /api/members/:id` | `POST /api/members` (Admin) | `PATCH /api/members/:id` (Admin)

### Categories & Destinations
- `GET /api/categories` | `POST /api/categories` (Admin) | `PATCH /api/categories/:id` (Admin)
- `POST /api/categories/:id/subcategories` (Admin) | `PATCH /api/categories/subcategories/:subId` (Admin)
- `GET /api/destinations` | `POST /api/destinations` (Admin) | `PATCH /api/destinations/:id` (Admin)

### Expenses & Sharing Engine
- `GET /api/expenses` — Filterable (`tripId`, `destinationId`, `categoryId`, `familyId`, `memberId`, `paymentMode`, `dateFrom`, `dateTo`, `search`, `page`, `limit`)
- `GET /api/expenses/:id` — Expense detail with splits & receipts
- `POST /api/expenses` — Create expense & atomic splits (`ALL_MEMBERS`, `FAMILY_WISE`, `SELECTED_MEMBERS`, `CUSTOM_SPLIT`); supports idempotent `clientId` (Admin only)
- `PATCH /api/expenses/:id` — Edit expense, reversing old splits and applying new splits atomically (Admin only)
- `DELETE /api/expenses/:id` — Soft-delete expense & record audit log (Admin only)

### Analytics, Budgets, Receipts & Reports
- `GET /api/analytics/overview` | `families` | `individuals` | `categories` | `daily` | `destinations`
- `GET /api/budgets` | `POST /api/budgets` (Admin) | `PATCH /api/budgets/:id` (Admin)
- `POST /api/expenses/:id/receipts` (Admin, multipart `receipt`) | `GET /api/expenses/:id/receipts` | `GET /api/receipts/:receiptId/file`
- `GET /api/reports/trip?format=pdf|xlsx` (Admin)
- `GET /api/reports/family/:id` (Admin or allowed family member)
- `GET /api/reports/member/:id` (Admin or self/family member)

---

## Deployment Guide

### Database & Receipt Storage (Supabase)
1. Create a Supabase project and copy the PostgreSQL connection string into `DATABASE_URL` (use direct/session pooler string for Prisma migrations).
2. Create a private storage bucket named `trip-receipts` in Supabase Storage.
3. Set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_RECEIPTS_BUCKET="trip-receipts"` in your backend environment.

### Backend (Render or Railway)
- **Root Directory:** `server`
- **Build Command:** `npm install && npx prisma generate && npm run build`
- **Start Command:** `npx prisma migrate deploy && npm start`
- **Environment Variables:** `PORT`, `NODE_ENV=production`, `CLIENT_URL=https://your-vercel-domain.vercel.app`, `DATABASE_URL`, `JWT_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_RECEIPTS_BUCKET`.

### Frontend (Vercel)
- **Root Directory:** `client`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Environment Variables:** `VITE_API_URL=https://your-backend-domain.onrender.com/api`
