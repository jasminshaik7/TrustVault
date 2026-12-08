# TrustVault — AI-Assisted Development Log (`PROMPTS.md`)

**Project:** TrustVault — The Private Archive  
**Challenge:** Snovasys Freshers Hiring Challenge 2026 – Recruitment II  
**Date:** December 4, 2026  

This document records the development workflow, technical guidance, prompts given to the Antigravity Agent, implementation outcomes, verification results, and known limitations.

---

## 1. Pre-Session Setup & External Guidance (Prior to Antigravity Session)

The following foundation was completed prior to the Antigravity Agent session (guided externally via ChatGPT; original ChatGPT prompt transcripts are not stored in this repository):

1. Bootstrapped the Next.js 16.5.0 project (`create-next-app`, commit `d128e05 Initial commit from Create Next App`) with React 19.3.1, TypeScript, and Tailwind CSS.
2. Designed and implemented the **Forest & Copper — The Private Archive** homepage in `app/page.tsx`.
3. Installed `@supabase/supabase-js` and `@supabase/ssr`.
4. Created the Supabase project (Asia-Pacific region) with Data API enabled, automatic API access to new tables disabled, and automatic Row Level Security (RLS) enabled on new tables.
5. Configured `.env.local` with the Supabase Project URL and Publishable Key (excluded from Git via `.gitignore`).
6. Implemented `lib/supabase/client.ts` (browser client) and `lib/supabase/server.ts` (server client).
7. Verified initial `npm run build` passed.

---

## 2. Antigravity Agent Prompts & Implementation Reports (December 4, 2026)

### Session Task 1 — Initial Authentication Page
- **User Prompt Summary:**
  - Inspect the existing project structure and implement a complete authentication page at `app/login/page.tsx` using the existing Supabase browser client (`lib/supabase/client.ts`), supporting email/password signup and login, email confirmation handling, loading indicators, error/success messages, and Forest & Copper styling, without modifying `app/page.tsx` or implementing document uploads/sharing.
- **Agent Implementation Report:**
  - Created `app/login/page.tsx` with Sign in / Create account tabs, client-side validation, password visibility toggle, `signInWithPassword`, `signUp`, `resend`, and `exchangeCodeForSession` handling.
  - **Verification:** `npm run build` and `npm run lint` both exited with code `0`.

### Session Task 2 — Fix Contradictory Auth State, Homepage Navigation, Toasts & Route Protection
- **User Prompt Summary:**
  - Fix the contradictory state where `/login` displayed both `"Signed in"` and `"Could not complete email confirmation"`.
  - Add visible authentication navigation to `app/page.tsx` (Sign in, Get started, hero CTA for logged-out visitors; account indicator with initials, email, dashboard link, and sign-out for authenticated users; verification reminder and blocked access to protected document pages for unverified users).
  - Add toast notifications for registration, verification email sent, email verified, login successful, invalid credentials, verification required, session expired, and logout successful.
  - Run `npm run build` and `npm run lint`.
- **Root Cause Identified:**
  - Under React 19 Strict Mode in `next dev`, `useEffect` ran twice on `/login?code=...`, causing the PKCE `code` to be exchanged twice—the first succeeded and created a session, while the second failed and set an error message alongside the active session.
- **Agent Implementation Report:**
  - Created `components/ToastProvider.tsx` and wrapped `app/layout.tsx`.
  - Created `app/auth/callback/route.ts` to handle PKCE `code` (`exchangeCodeForSession`) and `token_hash`+`type` (`verifyOtp`) server-side with open-redirect protection.
  - Created `lib/auth.ts` (`getServerUser`, `requireVerifiedUser`) and `proxy.ts` (Next.js 16.5 Proxy replacing deprecated `middleware.ts`) to refresh sessions and block unauthenticated/unverified users from `/dashboard`, `/documents`, and `/shared`.
  - Created `components/AccountMenu.tsx` and `app/dashboard/page.tsx` (protected placeholder).
  - Updated `app/login/page.tsx` and `app/page.tsx` (using `<Suspense>` boundaries for `cacheComponents: true`).
  - **Verification:** `npm run build` and `npm run lint` both exited with code `0`.

### Session Task 3 — Fix Next.js 16 Prerendering Error (`Date.now()` in `<NavAuthActions />`)
- **User Prompt Summary:**
  - Investigate and fix `Blocking Route: unstable value Date.now() while prerendering` at `app/page.tsx` line 181 (`<NavAuthActions />`) after clicking Sign in following logout.
- **Root Cause Identified:**
  - With `cacheComponents: true` enabled in `next.config.ts`, `getServerUser()` in `lib/auth.ts` initialized `@supabase/ssr` / `@supabase/supabase-js`, which invokes `Date.now()` internally before `cookies()` suspended prerendering.
- **Agent Implementation Report:**
  - Updated `lib/auth.ts` to call `await connection()` (from `next/server`) at the start of `getServerUser()` and wrapped `getServerUser` with React's `cache()` so `<Suspense>`-wrapped server components on `/` defer session lookups to request time.
  - **Verification:** `npm run build` and `npm run lint` both exited with code `0`.

### Session Task 4 — Fix Stuck Sign-In Experience (`GET /login?mode=signin 200`)
- **User Prompt Summary:**
  - Investigate why clicking `Sign in` on the homepage returned `GET /login?mode=signin 200` but the sign-in experience appeared stuck / did nothing.
- **Root Cause Identified:**
  - In `app/login/page.tsx`, `hasInitializedRef` returned early on the second mount of React 19 Strict Mode before reaching `finally { setIsCheckingSession(false) }`, while the first mount's `isMounted` flag had already been set to `false` by cleanup—leaving `isCheckingSession` stuck at `true` on `"Checking your session..."`.
  - Reading `?mode=signin` only inside a one-time `useEffect` and stripping it via `history.replaceState` also prevented reactive mode switching.
- **Agent Implementation Report:**
  - Wrapped `LoginContent` in `<Suspense>` in `app/login/page.tsx` and derived `mode` directly from `useSearchParams()`.
  - Updated `switchMode` to use `router.replace('/login?mode=...', { scroll: false })`.
  - Separated one-time URL flag handling (`handledUrlEventRef`) from `supabase.auth.getUser()` so `isCheckingSession` always resolves to `false`.
  - **Verification:** `npm run build` and `npm run lint` both exited with code `0`.

### Session Task 5 — GitHub Version Control & Documentation Preparation
- **User Prompt Summary:**
  - Inspect existing project structure, Git status, GitHub CLI availability, and `.gitignore`; prepare `PROMPTS.md`, `THREATS.md`, and propose `README.md` updates without committing, pushing, creating a repo, or modifying application behavior.

---

## 3. Build, Lint & Known Limitations

- **Latest Build & Lint Status:** `npm run build` and `npm run lint` both passed with exit code `0` after the latest code changes.
- **Known Limitations / Pending Live Verification:**
  - Live end-to-end flows against the hosted Supabase project (registration email delivery, `/auth/callback` confirmation redirect, resend verification, invalid vs. valid login, logout, and `/dashboard` redirect enforcement) still require manual browser testing by the developer.
  - Supabase Dashboard URL Configuration (`Site URL` and `Redirect URLs` for `/auth/callback` and `/login`) must be configured manually.
  - Document upload, private storage buckets, sharing permissions (`view` / `download`), immediate revocation, and immutable audit logging are **not yet implemented**.

---

## 4. Antigravity Agent Prompts & Implementation Reports — Day 2 (December 5, 2026)

### Session Task 6 — Day 2 Auth, Database & Storage Inspection
- **User Prompt Summary:**
  - Inspect existing authentication (`signUp`, `signInWithPassword`, cookies, `/auth/callback`), database, and Storage state without modifying files, executing SQL, or exposing `.env.local`, and propose a schema and RLS design for `profiles`, `documents`, `document_shares`, and `audit_logs`.
- **Agent Report:**
  - Documented all Supabase Auth methods in `app/login/page.tsx`, `lib/auth.ts`, `proxy.ts`, and `app/auth/callback/route.ts`, confirmed registered accounts currently live only in `auth.users`, noted that live Supabase Dashboard/DB/Storage cannot be inspected directly from this workspace, and proposed the 4-table schema + RLS + server-streaming design.

### Session Task 7 — Initial `supabase/schema.sql` & `supabase/storage.sql` Drafts
- **User Prompt Summary:**
  - Prepare documented `supabase/schema.sql` and `supabase/storage.sql` migrations (without executing SQL) supporting owner-only document management, `'view'`/`'download'` shares, immediate revocation, append-only audit logs, non-recursive RLS, private Storage bucket, and a security test plan.
- **Agent Implementation Report:**
  - Created `supabase/schema.sql` and `supabase/storage.sql` with tables, indexes, `profiles` sync trigger + backfill, `SECURITY DEFINER` helpers, and RLS policies.

### Session Task 8 — Iterative Security Reviews & SQL Hardening
- **User Prompt Summary:**
  - Perform multiple targeted security reviews and fixes across `supabase/schema.sql`, `supabase/storage.sql`, and `THREATS.md`:
    1. Eliminate direct `storage.objects` recipient reads so `'view'`-only recipients cannot bypass the Next.js server endpoint.
    2. Add `'login'` to `audit_logs.action` and preserve audit history across account/document deletions.
    3. Revoke direct `INSERT`/`UPDATE`/`DELETE` privileges on `documents`, `document_shares`, and `audit_logs` from `anon` and `authenticated` so all mutations and audit logs run through trusted server-side `service_role` transactional functions (`tx_*`).
    4. Replace `GENERATED ALWAYS AS IDENTITY` and `concat_ws('|', ...)` with serialized `seq` allocation inside `compute_audit_log_hash()` (under `pg_advisory_xact_lock`) and unambiguous `jsonb_build_array(...)::text` SHA-256 hashing, plus `trg_audit_logs_prevent_tampering` and `verify_audit_log_chain()`.
    5. Replace regex-based Storage policy cleanup in `supabase/storage.sql` with a fail-closed `AS RESTRICTIVE` policy (`storage_documents_deny_all_clients` on `storage.objects` for `anon, authenticated`) and an informational `pg_policies` `RAISE NOTICE` loop.

### Session Task 9 — Email Verification & Owner-Only Audit Visibility
- **User Prompt Summary:**
  - Enforce verified-email checks in PostgreSQL RLS (verified from installed `@supabase/auth-js` types that `JwtPayload` does not guarantee `email_confirmed_at`), restrict `audit_logs` `SELECT` so document events are owner-only and users only see their own `'login'` events, and add `requireVerifiedApiUser()` for future API handlers.
- **Agent Implementation Report:**
  - Updated `supabase/schema.sql` to add `public.is_verified_user()` (checking `auth.users.email_confirmed_at IS NOT NULL`), updated `public.is_document_owner()`, and updated all four `SELECT` RLS policies (`profiles_select_own_or_shared_counterparty`, `documents_select_owner_or_recipient`, `document_shares_select_owner_or_recipient`, `audit_logs_select_owner_or_own_login`).
  - Updated `lib/auth.ts` with `requireVerifiedApiUser()` (`401` unauthenticated / `403` unverified).
  - Updated `proxy.ts` with `PROTECTED_API_PREFIXES` (`/api/documents`, `/api/audit`) returning JSON `401`/`403` as defense-in-depth.
  - Updated `THREATS.md` (**T-01**, **T-05**, **T-07**, **T-09**, **T-10**, **T-11**, **T-12**, **T-13**).

### Day 2 Build, Lint & Current Status
- **Build & Lint:** `npm run build` and `npm run lint` both passed with exit code `0` after the updates to `lib/auth.ts`, `proxy.ts`, `supabase/schema.sql`, and `THREATS.md`.
- **Supabase Execution & Verification:**
  - `supabase/storage.sql` was successfully executed in Supabase.
  - The updated `supabase/schema.sql` was successfully executed in Supabase.
  - The four updated `SELECT` RLS policies were verified in Supabase.
  - Both helper functions (`is_verified_user()` and `is_document_owner()`) and their execution permissions were verified in Supabase.
  - The three audit triggers (`trg_audit_logs_hash_chain`, `trg_audit_logs_prevent_tampering`, and `on_auth_user_created_or_updated` / `audit_logs` triggers) were verified in Supabase.
- **Pending Live Testing & Application Features:**
  - Full live security behaviour tests are still pending.
  - Document upload, sharing, download, and revocation application functionality (API routes and UI pages) is still pending.

---

## 5. Antigravity Agent Prompts & Implementation Reports — Day 3 (December 6, 2026)

### Session Task 10 — Server-Only Admin Client & Core Document APIs
- **User Prompt Summary:**
  - Inspect unfinished Day 2/Day 3 work, create `lib/supabase/admin.ts` (`server-only`, `SUPABASE_SERVICE_ROLE_KEY`, session persistence disabled), implement `POST /api/documents/upload` and `GET /api/documents`, implement `GET /api/documents/[id]/access` (server-side streaming) and `DELETE /api/documents/[id]`, and implement `GET/POST/PATCH/DELETE /api/documents/[id]/share` and `GET /api/audit`.
- **Agent Implementation Report:**
  - Installed `server-only` and created `lib/supabase/admin.ts`.
  - Implemented `app/api/documents/upload/route.ts` (10 MB limit, PDF/DOCX/XLSX/TXT/PNG/JPEG MIME+extension validation, `tx_create_document_with_audit`, compensating Storage cleanup on DB failure).
  - Implemented `app/api/documents/route.ts` (`owned` and `sharedWithMe` collections), later refined to use separate single-table queries instead of an embedded PostgREST `documents!inner(...)` join.
  - Implemented `app/api/documents/[id]/access/route.ts` (`tx_authorize_and_log_document_access`, server-side streaming with `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, inline view for safe formats only, no signed URLs).
  - Implemented `app/api/documents/[id]/route.ts` (`tx_delete_document_with_audit` + Storage object removal).
  - Implemented `app/api/documents/[id]/share/route.ts` (`find_verified_user_by_email`, `tx_upsert_share_with_audit`, `tx_revoke_share_with_audit`) and `app/api/audit/route.ts` (user-scoped RLS `GET`).

### Session Task 11 — Document Management UI & Race-Safe Login Audit
- **User Prompt Summary:**
  - Build **My Documents** (`app/documents/page.tsx`), **Shared With Me** (`app/shared/page.tsx`), and update **Dashboard** (`app/dashboard/page.tsx`) in the Forest & Copper theme; implement server-verified `'login'` audit logging and fix the check-then-insert deduplication race condition.
- **Agent Implementation Report:**
  - Created `components/ArchiveNav.tsx`, `components/DocumentViewerModal.tsx`, `components/MyDocumentsClient.tsx`, `components/SharedWithMeClient.tsx`, `lib/document-client.ts`, `app/documents/page.tsx`, and `app/shared/page.tsx`; updated `app/dashboard/page.tsx` and `components/AccountMenu.tsx`.
  - Created `app/api/audit/login/route.ts` and updated `tx_log_login_audit` in `supabase/schema.sql` with a per-actor `pg_advisory_xact_lock` and `last_sign_in_at` deduplication (marking `deduplication_skipped: true` if `last_sign_in_at` is absent).

### Session Task 12 — `service_role` Least-Privilege Grants & Live Security Testing
- **User Prompt Summary:**
  - Diagnose `42501 permission denied for table documents` in `GET /api/documents`, add least-privilege `service_role` `SELECT` grants after revoking default privileges (`TRUNCATE`/`REFERENCES`/`TRIGGER`), and run live functional and audit security tests.
- **Agent Implementation Report:**
  - Updated `supabase/schema.sql` with `REVOKE ALL ON public.profiles, public.documents, public.document_shares, public.audit_logs FROM service_role;` followed by `GRANT SELECT` on `profiles`, `documents`, and `document_shares` only (preserving zero table grants on `audit_logs` for `service_role`).

### Day 3 Live Verification & Remaining Limitations
- **Build & Lint:** `npm run build` and `npm run lint` passed (`exit code 0`).
- **Live Tests Verified by Developer:**
  - `service_role` least-privilege `SELECT` grants verified in Supabase.
  - Document listing, upload, view, download, and owner-only deletion tested successfully.
  - Sharing with a verified second account using both `view` and `download` permissions tested successfully.
  - View-only download restriction live test passed:
    - Account A shared a document with Account B using `view` permission.
    - Account B could open and view the document.
    - Account B directly called `GET /api/documents/{id}/access?intent=download` and received HTTP `403 Forbidden` with `"You do not have permission to access this document."`; no download was permitted.
  - Immediate revocation tested successfully (revoked recipient blocked on subsequent access).
  - Audit log events observed for `upload`, `view`, `download`, `delete`, `share`, and `revoke`.
  - Live authentication & access-isolation tests:
    - Unverified account blocked from normal sign-in until email verification.
    - Logged-out visitor redirected from `/documents` to `/login`.
    - Logged-out `GET /api/documents` returned `401` (`"Authentication required"`).
    - Account B's `GET /api/audit?documentId=...` for Account A's document returned `200` with `{ logs: [] }`.
  - Live audit security tests:
    - `authenticated` `UPDATE` on `audit_logs` denied (`42501`).
    - `authenticated` `DELETE` on `audit_logs` denied (`42501`).
    - `service_role` `TRUNCATE` on `audit_logs` denied (`42501`).
    - `verify_audit_log_chain()` returned `is_valid = true` with `19` records.
- **Remaining Limitations & Outstanding Tests:**
  - **No external checkpoint:** `verify_audit_log_chain()` verifies internal consistency of remaining rows, but there is no external `(seq, entry_hash)` checkpoint to detect deletion of trailing audit records.
  - **Privileged DBA bypass:** Database superusers (`postgres`) can disable triggers or rewrite the table.
  - **Outstanding live checks:** Cross-user `POST`/`PATCH`/`DELETE` `/share` requests, Storage `UPDATE` and `DELETE` SQL Editor checks (not independently confirmed), unverified-user live API `403`, and concurrent login-audit deduplication (recommended, not independently verified).

---

## 6. Antigravity Agent Prompts & Implementation Reports — Day 4 (December 7–8, 2026)

### Session Task 13 — Day 4 Security Review & Share API Hardening
- **User Prompt Summary:**
  - Perform a read-only deployment and security inspection, prepare Storage `SELECT`/`INSERT`/`UPDATE`/`DELETE` SQL tests, inspect `DELETE /api/documents/[id]` and `/api/documents/[id]/share`, and fix the pre-ownership lookup order in `app/api/documents/[id]/share/route.ts`.
- **Agent Implementation Report:**
  - Updated `app/api/documents/[id]/share/route.ts` so both `PATCH` and `DELETE` verify `public.documents` ownership (`owner_id = user.id`) **before** looking up shares or calling `find_verified_user_by_email`, returning consistent `403` responses to non-owners and preventing recipient-email probing.
  - **Validation:** `npm run lint` and `npm run build` both passed (`exit code 0`) after the code change.

### Day 4 Live Security Verification & Remaining Pending Checks
- **Direct Storage RLS Checks (Supabase SQL Editor):**
  - Confirmed `documents` bucket is private (`public = false`).
  - Confirmed `authenticated` `SELECT` on `storage.objects` for `bucket_id = 'documents'` returned `0` rows.
  - Confirmed `authenticated` `INSERT` into `storage.objects` for `bucket_id = 'documents'` was denied by RLS (`42501: new row violates row-level security policy for table "objects"`).
  - *Note:* Storage `UPDATE` and `DELETE` were **not** independently confirmed through the SQL Editor.
- **Cross-User Owner-Only Authorization — G4 (December 8, 2026 Live Tests Passed):**
  All four tests were performed while authenticated as **Account B** against a document owned by **Account A** (shared with Account B in Shared With Me), confirming Account B could not manage Account A's document or its shares:
  1. **Cross-user document deletion** (`DELETE /api/documents/{documentId}`): HTTP `403 Forbidden` — `"Document not found or you do not have permission to delete it."`
  2. **Cross-user share creation** (`POST /api/documents/{documentId}/share`): HTTP `403 Forbidden` — `"Document not found or you do not have permission to share it."`
  3. **Cross-user permission modification** (`PATCH /api/documents/{documentId}/share`): HTTP `403 Forbidden` — `"Document not found or you do not have permission to modify shares."`
  4. **Cross-user share revocation** (`DELETE /api/documents/{documentId}/share?recipientEmail=...`): HTTP `403 Forbidden` — `"Document not found or you do not have permission to revoke shares."`
- **Pending Live Checks:**
  - Direct Storage `UPDATE` and `DELETE` SQL Editor tests were not independently confirmed.
  - Unverified-account API rejection (`403`) and concurrent login-audit deduplication (recommended) remain pending.

---

## 7. Antigravity Agent Prompts & Implementation Reports — Day 5 (December 8, 2026)

### Session Task 14 — Production Deployment Readiness & Vercel Deployment
- **User Prompt Summary:**
  - Perform a read-only production deployment readiness inspection for Vercel (Next.js config, `package.json`, Supabase clients, auth callbacks, `proxy.ts`, API routes, environment variable names, and Supabase URL configuration), then document the confirmed live production deployment.
- **Confirmed Production Deployment:**
  - **Production URL:** `https://trustvault-eosin.vercel.app`
  - **Environment Variables Configured in Vercel:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and server-only `SUPABASE_SERVICE_ROLE_KEY`.
- **Confirmed Day 5 Production Live Tests:**
  - Production homepage loads (`https://trustvault-eosin.vercel.app`).
  - Login page works in production.
  - Document upload works in production.
  - Account A can share a document with verified Account B.
  - Account B can view the shared document.
  - Account A can revoke access.
  - Account B loses access after revocation.
