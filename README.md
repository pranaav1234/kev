# Kaveri Buildcraft — Construction & Renovation Platform

Full-stack construction, renovation, and architectural interior design web platform built with React, Vite, Tailwind CSS, Express.js, Mongoose schemas, and Razorpay payment architecture.

## Key Modules
- **Public Website**: Home, About Us (history, mission, leadership, safety), Services (all 15 categories with detail modals), Project Gallery (filterable, searchable, paginated with before/after slider), Contact (form, WhatsApp, embedded map).
- **Authentication**: Email/password login, customer registration (role strictly locked to `customer`), Mobile OTP adapter (MSG91), forgot/reset password, and a one-time inline first-run administrator claim flow.
- **6-Step Quotation Request**: Service selection, property details, requirements, validated file upload (JPG/PNG/WEBP/PDF up to 5 MB), customer details, and review/submit generating a unique enquiry number (`KB-ENQ-YYYY-NNNN`).
- **Customer Dashboard**: Enquiries, itemised quotations (print/save PDF, accept/reject/request modification), confirmed bookings, milestone schedule, progress updates, Razorpay Checkout integration, GST invoices/receipts, notifications, and profile/address book.
- **Admin Dashboard**: Analytics KPIs, customer directory, enquiry status/assignment, itemised quotation builder with version history, booking progress publishing, payment history, services & projects management, site content CMS, and audit logs.

## Environment Variables
Copy `.env.example` to `.env` (or configure in AI Studio Secrets):
- `MONGODB_URI` — MongoDB Atlas connection string (required in production; falls back to `server/data/store.json` only in local preview/dev).
- `JWT_SECRET` / `OTP_PEPPER` — Strong random secrets (required in production so restarts never invalidate sessions or OTP hashes).
- `ADMIN_EMAIL` / `ADMIN_PASSWORD` — Optional server-side administrator override. When unset, use the one-time **Claim the Administrator Account** link on `/admin/login`.
- `ADMIN_SETUP_TOKEN` — One-time secret token protecting `POST /api/auth/claim-admin` (required in production).
- `ADMIN_PHONE` / `ADMIN_PHONES` — Optional authorized Indian mobile number(s) (comma-separated) permitted to sign in via the restricted Admin Mobile OTP login (`/admin/login`).
- `CORS_ALLOWED_ORIGINS` — Comma-separated extra allowed origins (e.g. `https://username.github.io`) when the frontend is hosted separately from the API.
- `VITE_API_BASE_URL` — Optional backend API base URL for decoupled static frontend hosting (defaults to `/api`).
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` — Required for live/test Razorpay order capture and webhook verification.
- `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID` — Required for live SMS OTP delivery.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` — Required for Nodemailer email dispatch.
- `VITE_GOOGLE_MAPS_API_KEY` — Optional scoped browser key for Google Maps embed.

## Commands
- `npm run dev` — Start Express API + Vite frontend on port 3000
- `npm run build` — Build production frontend bundle into `dist/`
- `npm run seed` — Reset and seed catalog data (`server/data/store.json`)
- `npm run test:api` — Run critical phone normalization, OTP hashing, NoSQL sanitization, and HMAC checks
- `npm run lint` — TypeScript check

## Core REST Endpoints
- `POST /api/auth/register`, `/login`, `/logout`, `/claim-admin`, `/otp/send`, `/otp/verify`, `/admin/otp/send`, `/admin/otp/verify`, `/forgot-password`, `/reset-password`
- `GET /api/public/content`, `/services`, `/projects`, `/reviews`, `POST /api/public/contact`
- `POST /api/uploads` (validated JPG/PNG/WEBP/PDF uploads)
- `GET/POST/PATCH /api/enquiries`
- `GET/POST /api/quotations`, `POST /api/quotations/:id/respond`
- `GET/PATCH /api/bookings`, `POST /api/bookings/:id/progress`
- `POST /api/payments/create-order`, `/verify`, `/webhook` (raw-body HMAC verified), `GET /api/payments/history`, `GET /api/payments/:id`
- `GET /api/invoices`, `GET /api/invoices/:id`
- `GET /api/admin/analytics`, `/customers`, `/audit-logs`, `POST/PUT /api/admin/services`, `/projects`, `PUT /api/admin/content`

## Easy Deployment from GitHub

### Option 1: Full-Stack Live Site (Recommended — includes `/admin`, bookings, uploads & payments)
1. Push this repo to GitHub.
2. Create a new **Blueprint** or **Web Service** on [Render](https://render.com) and select your repository.
3. Render automatically reads `render.yaml` (`npm install --legacy-peer-deps && npm run build`, starts with `npx tsx server.ts`).
4. Add your `MONGODB_URI`, `ADMIN_PHONE`, `MSG91_*`, `RAZORPAY_*`, and `VITE_GOOGLE_MAPS_API_KEY` values in Render's Environment tab.

### Option 2: GitHub Pages (Static Frontend Preview Only)
1. Push this repo to GitHub (includes `.github/workflows/deploy-pages.yml`).
2. Open your repo **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. Wait ~1 minute for the **Deploy to GitHub Pages** workflow to finish, then refresh your `github.io` link.
   > Note: GitHub Pages hosts static files only, so backend features (`/admin`, booking submissions, file uploads, OTP, and payments) require Option 1 (Render) or AI Studio Publish.

