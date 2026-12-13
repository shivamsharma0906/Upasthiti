# Upasthiti 2.0 — Production Deployment Guide

## 1. Architecture Split (Frontend vs. Backend)

Upasthiti 2.0 deploys as two separate services:

1. **Frontend (Static React/Vite SPA on Vercel):** Built via `npm run build` into `dist/` and served with SPA rewrites defined in [`vercel.json`](vercel.json).
2. **Backend (Node.js/Express REST API):** Compiled TypeScript (`npm run build:server` -> `server/dist/`) executed in production with `npm run start:server` (`node server/dist/index.js`).

> **Important:** Deploying the Vite frontend on Vercel alone does **not** deploy the Express API. You must host the backend separately (Render, Railway, Fly.io, AWS ECS, DigitalOcean App Platform, etc.) and configure `VITE_API_BASE` on Vercel.

---

## 2. Environment Variables

### Frontend (Vercel / CI Build Environment)

Defined in [`.env.example`](.env.example):

| Variable | Required in Production | Example / Notes |
| --- | --- | --- |
| `VITE_API_BASE` | Yes (when API is hosted separately) | `https://api.your-domain.com/api` (never set to `localhost` in production) |

> **Security Rule:** Never expose `JWT_SECRET`, `DATABASE_URL`, or private keys in `VITE_*` variables. Vite bundles all `VITE_*` variables into public browser JavaScript.

### Backend (`server/.env` / Host Environment)

Defined in [`server/.env.example`](server/.env.example):

| Variable | Required in Production | Example / Notes |
| --- | --- | --- |
| `NODE_ENV` | Yes | `production` |
| `PORT` | Recommended | `5000` (or platform-injected port) |
| `JWT_SECRET` | **Yes (Mandatory)** | High-entropy random string >= 32 characters. Backend startup throws immediately in production if missing or using the dev default. |
| `JWT_EXPIRES_IN` | Recommended | `7d` (or `12h` for stricter sessions) |
| `CORS_ORIGINS` | **Yes** | Comma-separated approved browser origins, e.g. `https://upasthiti-gamma.vercel.app` |
| `DATABASE_URL` | Required for PostgreSQL | PostgreSQL connection string (`postgresql://...`) |
| `ENABLE_DEMO_SEED` | No (`false`) | Demo seeding is disabled when `NODE_ENV=production`. |
| `ALLOW_DEV_OTP_PREVIEW` | No (`false`) | Must remain `false` in production so OTP codes are never returned in HTTP payloads. |

---

## 3. Vercel Frontend Deployment

1. Connect the repository to Vercel.
2. Confirm [`vercel.json`](vercel.json) is present at the repository root:
   - `buildCommand`: `npm run build`
   - `outputDirectory`: `dist`
   - `rewrites`: rewrites non-file routes (`!api/`, `!assets/`, no extension) to `/index.html` so direct URL navigation and refreshes (e.g., `/student/attendance`, `/teacher/classes/123`) load cleanly via React Router.
   - `headers`: immutable caching for hashed `/assets/*` bundles.
3. Add `VITE_API_BASE` in **Vercel Project Settings -> Environment Variables** pointing to your deployed backend `/api` base URL (e.g., `https://upasthiti-api.onrender.com/api`).
4. Trigger a clean production build so `vite build` bakes `VITE_API_BASE` into the client bundle.

---

## 4. Backend Production Build & Startup

Do **not** run `ts-node-dev` (`npm run server`) in production. Always compile and run the JavaScript output:

```bash
npm ci
npm run prisma:generate
npm run build:server
NODE_ENV=production npm run start:server
```

Verify backend health after boot:

```bash
curl -fsS https://api.your-domain.com/api/health
```

Expected response includes `{ "ok": true, "status": "healthy", "database": ... }`.

---

## 5. Production Security Checklist

- Strong unique `JWT_SECRET` set (>= 32 chars)
- `NODE_ENV=production` enabled on backend host
- `CORS_ORIGINS` restricted strictly to deployed frontend origin(s)
- `ALLOW_DEV_OTP_PREVIEW=false` and `ENABLE_DEMO_SEED=false`
- HTTPS termination enforced at both Vercel edge and backend host
- Rate limiters active on `/api/auth/login`, `/api/auth/signup`, `/api/auth/otp`, `/api/auth/change-password`, and global `/api`
- PostgreSQL backups scheduled before running [`DATABASE_MIGRATION.md`](DATABASE_MIGRATION.md) steps
