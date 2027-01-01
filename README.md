# ArogyaDisha

A web-based digital healthcare & teleconsultation platform for India: patients register and sign in with mobile number, email (for password recovery), and password; manage multiple family member profiles; discover doctors or describe symptoms; book video or in-clinic appointments against live slot availability; pay online with optional promo codes; join in-app WebRTC video consultations; and receive digital prescriptions and medical reports. Doctors and Admins manage consultations, slots, credentials, and operations from dedicated portals.

## Stack

| Layer | Choice |
|---|---|
| Frontend | React 18 + Vite + React Router + Tailwind CSS |
| Backend | Node.js + Express (REST over HTTPS in production) |
| Database | PostgreSQL via Prisma ORM (migrations + seed) |
| Realtime | Socket.IO (live slot availability & WebRTC signaling) |
| Auth | Password authentication (Mobile/ID + Password), Email Password Recovery (6-digit code), JWT httpOnly session cookie |

### Integrations

External integrations are abstracted in `server/src/integrations/` and default to **mock mode** (`MOCK_INTEGRATIONS=true`) in local development and tests so no credentials are needed to run the full booking, payment, video, upload, and password-reset flows locally.

1. **Email Password Recovery** — `integrations/email.js` supports Resend (`RESEND_API_KEY`) or direct SMTP over TLS/STARTTLS (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`) with zero extra npm dependencies.
2. **Payment gateway** (no raw card data touches this server) — `integrations/payment.js` targets Razorpay (order creation, checkout signature verification, webhook verification at `/api/payments/webhook`, and refunds).
3. **WebRTC video calling** — both participants sign in to their own account and join `/consultation/:id`. The room opens 15 minutes before the scheduled start and closes 2 hours after start, or when the doctor ends the call. Set `CONSULTATION_TURN_URLS` and `CONSULTATION_TURN_SECRET` in production for coturn relay support.
4. **File storage** — `integrations/storage.js` delivers local or S3 files through an authenticated download route (`/uploads`).
5. **Doctor Ask AI (optional)** — `integrations/genAi.js` uses Anthropic Claude (`ANTHROPIC_API_KEY`) when configured, or sandbox mode when omitted.

## Project layout

```
server/            Express API, Prisma schema/migrations/seed, Jest tests
  prisma/schema.prisma     Full data model (accounts, patients, doctors,
                           slots, appointments, payments, promo codes,
                           reports, prescriptions, documents, ...)
  src/routes/              One router per feature area
  src/integrations/        Email, payment, storage, and Gen AI modules
  src/jobs/                Slot lock sweeper & in-app reminder job
  tests/                   Auth, password reset, booking, active-patient, consultation tests
client/            React SPA (Vite)
  src/pages/patient/       Patient dashboard, doctors, booking, messages, health monitoring
  src/pages/doctor/        Doctor dashboard, calendar, patients, finance, clinical notes
  src/pages/consultation/  In-app WebRTC video consultation room
  src/pages/admin/         Admin operations console
docker-compose.yml Local Postgres for development
```

## Setup

### Prerequisites
- Node.js 18+
- Docker (for local Postgres) — or any PostgreSQL 14+ instance

### 1. Database
```bash
docker compose up -d db     # Postgres on localhost:5433
```

### 2. Backend
```bash
cd server
cp .env.example .env
npm install
npm run prisma:migrate:deploy
npm run seed
npm run dev                 # http://localhost:4000
```

Default seeded accounts:
- **Admin**: UID `8101421053` / Password `Saha@123` (configurable via `ADMIN_UID` / `ADMIN_PASSWORD`)
- **Doctors**: Seeded across major specialities with admin-manageable login IDs, emails, and passwords
- **Promo codes**: `WELCOME10` (10% off), `FLAT100` (20% off), `EXPIRED5` (expired test code)

### 3. Frontend
```bash
cd client
npm install
npm run dev                 # http://localhost:5173 (proxies /api and /socket.io to :4000)
```

### 4. Tests
```bash
cd server
npm test
```

## Environment variables

See `server/.env.example` for the complete list of environment variables (core auth, database, email delivery, Razorpay, WebRTC TURN, S3 storage, and business rules).
