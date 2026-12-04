# TrustVault — The Private Archive

**Snovasys Freshers Hiring Challenge 2026 – Recruitment II**

TrustVault is a secure, privacy-first document-sharing web application built with Next.js, TypeScript, Tailwind CSS, and Supabase. It is designed around the **Forest & Copper — The Private Archive** visual identity (`#F3EFE5` ivory, `#24483B` forest green, `#B77950` copper, `#252B27` charcoal).

---

## Technology Stack

- **Framework:** Next.js 16.5.0 (App Router, Cache Components)
- **UI:** React 19.3.1, TypeScript, Tailwind CSS v4
- **Backend / Auth:** Supabase Auth (`@supabase/supabase-js`, `@supabase/ssr`)

---

## Current Implementation Status

### Completed (Authentication & Foundation)
- **Homepage (`app/page.tsx`):** Forest & Copper editorial landing page with `<Suspense>`-wrapped server-side auth navigation (`Sign in`, `Get started`, `Create account` CTA for visitors; `AccountMenu` with initials, email, verification badge, dashboard link, and sign-out for authenticated users; verification reminder banner for unverified users).
- **Authentication (`app/login/page.tsx`):** Email/password registration and login, password visibility toggle, resend verification email, verified vs. unverified session views, and toast notifications (`components/ToastProvider.tsx`).
- **Server Auth Callback (`app/auth/callback/route.ts`):** Handles Supabase email confirmation (`code` via `exchangeCodeForSession` and `token_hash`+`type` via `verifyOtp`) with open-redirect validation.
- **Server-Side Session & Route Protection (`proxy.ts`, `lib/auth.ts`):** Refreshes Supabase session cookies and blocks unauthenticated or unverified users from `/dashboard`, `/documents`, and `/shared`.
- **Protected Dashboard Placeholder (`app/dashboard/page.tsx`):** Server-protected route (`requireVerifiedUser()`) awaiting document features.

### Pending (Next Phases)
- PostgreSQL schema (`documents`, `document_shares`, `audit_logs`) with Row Level Security (RLS) policies
- Private Supabase Storage bucket and short-lived signed URLs
- Document upload, **My Documents**, and **Shared With Me** pages
- Owner-only sharing (`view` / `download` permissions), immediate revocation, and deletion
- Append-only, tamper-evident audit logging

---

## Local Development Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Create `.env.local` in the project root with your Supabase project credentials:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

   In your Supabase Dashboard (**Authentication → URL Configuration**), set:
   - **Site URL:** `http://localhost:3000`
   - **Redirect URLs:** `http://localhost:3000/auth/callback` and `http://localhost:3000/login`

3. **Run the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

4. **Build & lint verification:**
   ```bash
   npm run build
   npm run lint
   ```

---

## Project Documentation

- [PROMPTS.md](./PROMPTS.md) — AI-assisted development log, prompts, root-cause fixes, and verification status.
- [THREATS.md](./THREATS.md) — Security threat model, implemented controls, and pending security requirements.
