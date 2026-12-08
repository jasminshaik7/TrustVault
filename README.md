# TrustVault — The Private Archive

**Snovasys Freshers Hiring Challenge 2026 – Recruitment II**

TrustVault is a secure, privacy-first document-sharing web application built with Next.js, TypeScript, Tailwind CSS, and Supabase. It is designed around the **Forest & Copper — The Private Archive** visual identity (`#F3EFE5` ivory, `#24483B` forest green, `#B77950` copper, `#252B27` charcoal).

---

## Production Deployment

- **Live Production URL:** https://trustvault-eosin.vercel.app
- **Hosting Platform:** Vercel (Next.js App Router, imported from private GitHub repository)
- **Production Environment Variable Names:**
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY` *(server-only; never exposed to client bundles)*
- **Supabase Auth URL Configuration:** Configured with `https://trustvault-eosin.vercel.app` as Site URL and `/auth/callback` + `/login` in Redirect URLs.
- **Verified Production Smoke Tests:** Homepage loads, login works, document upload works, Account A can share with verified Account B, Account B can view the shared document, Account A can revoke access, and Account B loses access after revocation.

---

## Technology Stack

- **Framework:** Next.js 16.5.0 (App Router, Cache Components)
- **UI:** React 19.3.1, TypeScript, Tailwind CSS v4
- **Backend / Auth / Storage:** Supabase Auth, PostgreSQL (RLS + `SECURITY DEFINER` transactions), and Private Supabase Storage (`@supabase/supabase-js`, `@supabase/ssr`, `server-only`)

---

## Current Implementation Status

### Completed & Verified
- **Authentication & Session Protection:**
  - Email/password registration and login (`app/login/page.tsx`), server-side email confirmation callback (`app/auth/callback/route.ts`), session refresh and route/API protection (`proxy.ts`, `lib/auth.ts`), and homepage auth navigation (`app/page.tsx`, `components/AccountMenu.tsx`).
- **Database & Private Storage Security (`supabase/schema.sql`, `supabase/storage.sql`):**
  - Tables: `profiles`, `documents`, `document_shares`, and hash-chained `audit_logs`.
  - Least-privilege grants (`REVOKE ALL` + `GRANT SELECT` only for `service_role` on `profiles`, `documents`, `document_shares`; zero table grants on `audit_logs` for `service_role`; `SELECT`-only RLS for `authenticated`).
  - Private `documents` Storage bucket (`public = false`) with fail-closed `storage_documents_deny_all_clients` (`AS RESTRICTIVE`) policy.
  - Verified live: `authenticated` `UPDATE`/`DELETE` on `audit_logs` denied (`42501`), `service_role` `TRUNCATE` on `audit_logs` denied (`42501`), and `verify_audit_log_chain()` returned `is_valid = true` across 19 records.
- **Core Document APIs & UI:**
  - Server-only admin client (`lib/supabase/admin.ts`).
  - Document upload (`POST /api/documents/upload` — 10 MB limit, PDF/DOCX/XLSX/TXT/PNG/JPEG, compensating Storage cleanup), listing (`GET /api/documents`), server-streamed viewing/downloading (`GET /api/documents/[id]/access` with `Cache-Control: private, no-store`), owner-only deletion (`DELETE /api/documents/[id]`), sharing/permission updates/immediate revocation (`GET/POST/PATCH/DELETE /api/documents/[id]/share`), audit log retrieval (`GET /api/audit`), and race-safe login audit (`POST /api/audit/login`).
  - **My Documents** (`app/documents/page.tsx`), **Shared With Me** (`app/shared/page.tsx`), **Dashboard** (`app/dashboard/page.tsx`), and **Document Viewer Modal** (`components/DocumentViewerModal.tsx`).
  - Live functional tests passed for listing, upload, view, download, deletion, sharing (`view` and `download`) with a verified second account, immediate revocation, and observed audit events (`upload`, `view`, `download`, `delete`, `share`, `revoke`).

### Remaining Limitations & Pending Checks
- **External Audit Checkpoint:** `verify_audit_log_chain()` does not have an external `(seq, entry_hash)` checkpoint to detect deletion of trailing audit records.
- **Privileged DBA Limitation:** Privileged database administrators (`postgres` superuser) can bypass database-level RLS and triggers.
- **Outstanding Live Tests:** Independent SQL Editor confirmation of Storage `UPDATE` and `DELETE`, unverified-user API blocking (`403`), and concurrent `'login'` deduplication remain pending.

---

## Local Development Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Create `.env.local` in the project root with:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` *(server-only; never prefix with `NEXT_PUBLIC_`)*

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
- [THREATS.md](./THREATS.md) — Security threat model, implemented controls, live test results, and remaining limitations.
