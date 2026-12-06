# TrustVault — Security Threat Model (`THREATS.md`)

**Project:** TrustVault — The Private Archive  
**Challenge:** Snovasys Freshers Hiring Challenge 2026 – Recruitment II  
**Last Updated:** December 6, 2026  
**Status:** Authentication, Database/Storage Foundation, and Core Document APIs & UI Implemented; Live Functional & Audit Tests Partially Verified

---

## 1. Protected Assets

1. **User Identities & Sessions:** Supabase Auth accounts, email verification state (`email_confirmed_at`), and HTTP session cookies.
2. **Confidential Documents:** User-uploaded files stored in the private `documents` Storage bucket and metadata in `public.documents`.
3. **Access Control & Sharing Permissions:** Owner-granted `view` and `download` permissions in `public.document_shares`.
4. **Audit Trail:** Tamper-evident activity logs in `public.audit_logs` (`login`, `upload`, `view`, `download`, `share`, `revoke`, `delete`, `permission_updated`).
5. **Application Secrets:** `.env.local` credentials, database passwords, and server-only `SUPABASE_SERVICE_ROLE_KEY`.

---

## 2. Threat Matrix & Mitigation Status

| ID | Threat | Impact | Current Mitigation & Verification Status | Status |
|---|---|---|---|---|
| **T-01** | **Unverified Email Access** — An unconfirmed user attempts to access protected pages, APIs, or database rows (`/dashboard`, `/documents`, `/shared`, `/api/documents/*`, `/api/audit/*`). | High | `proxy.ts`, `requireVerifiedUser()`, and `requireVerifiedApiUser()` (`lib/auth.ts`) check `user.email_confirmed_at` via `supabase.auth.getUser()` (`401`/`403` for APIs). In SQL, `public.is_verified_user()` checks `auth.users.email_confirmed_at IS NOT NULL` on all `SELECT` RLS policies and `is_document_owner()`. **Live Tested:** Unverified account blocked from normal sign-in until email verification; logged-out `/documents` redirected to `/login`; logged-out `GET /api/documents` returned `401` (`"Authentication required"`). | **Partially Live Tested** (unverified API `403` live test still pending) |
| **T-02** | **Client-Only Auth Bypass** — Relying solely on React state or client redirects to protect routes. | High | `proxy.ts`, Server Components (`/dashboard`, `/documents`, `/shared`), and all `/api/*` handlers enforce session and verification checks on the server. | **Implemented** |
| **T-03** | **Open Redirect on Auth Callback** — Attacker crafts `/auth/callback?next=https://evil.com`. | Medium | `getSafeNextPath()` in `app/auth/callback/route.ts` rejects any `next` parameter that does not start with `/` or starts with `//`. | **Implemented** |
| **T-04** | **Secret & Credential Leakage** — Committing `.env.local`, service-role keys, or database passwords to Git or client bundles. | Critical | `.gitignore` excludes `.env*` and `*.pem`. `lib/supabase/admin.ts` uses `import "server-only"` + `typeof window !== "undefined"` guard; `SUPABASE_SERVICE_ROLE_KEY` is never prefixed with `NEXT_PUBLIC_`. | **Implemented** |
| **T-05** | **View-Only & Direct Storage API Bypass** — A recipient downloads a `'view'`-only file or an owner uploads/deletes directly in Storage to bypass audit logging. | Critical | `supabase/storage.sql` keeps `documents` private (`public = false`) and applies `storage_documents_deny_all_clients` (`AS RESTRICTIVE` blocking `anon`/`authenticated`). Server streaming (`GET /api/documents/[id]/access`) enforces `tx_authorize_and_log_document_access` and sets `Content-Disposition: inline` (PDF/TXT/PNG/JPEG) vs. `attachment`. **Live Tested:** Account B with `view` permission could view the document, and calling `GET /api/documents/{id}/access?intent=download` returned HTTP `403 Forbidden` (`"You do not have permission to access this document."`). *(Browser limitation: once rendered for viewing, client-side screenshots or devtools inspection cannot be prevented.)* | **Partially Live Tested** (`view`-only download restriction `403` verified; direct Storage API rejection test pending) |
| **T-06** | **Signed URL Window After Revocation** — A revoked recipient continues downloading until a signed URL expires. | High | No signed URLs or public URLs are issued. `GET /api/documents/[id]/access` checks `document_shares` in PostgreSQL on every request and streams bytes with `Cache-Control: private, no-store`. | **Implemented & Live Tested** (immediate revocation verified) |
| **T-07** | **Cross-User ID Manipulation / Broken Authorization (IDOR)** — User B attempts to share, view, update, or delete User A's document. | Critical | `authenticated` and `anon` have zero `INSERT`/`UPDATE`/`DELETE` privileges on `documents` or `document_shares`. All mutations go through `tx_*` server functions verifying `owner_id = user.id` from `requireVerifiedApiUser()`. | **Implemented & Partially Live Tested** (owner sharing, permission updates, and owner delete tested; cross-user delete/share bypass test pending) |
| **T-08** | **User Email Enumeration** — Authenticated user dumps `profiles` or calls RPC to discover all registered users. | Medium | `profiles` `SELECT` is restricted to `auth.uid() = id` or active share counterparties. `find_verified_user_by_email()` `EXECUTE` is granted only to `service_role`. | **Implemented** |
| **T-09** | **Audit History Loss on Account or Document Deletion** — Deleting a user or document erases historical audit records. | High | `audit_logs` stores `actor_id`, `actor_email`, `document_id`, `document_owner_id`, `document_title`, `target_user_id`, and `target_email` as immutable snapshots without cascading deletes. | **Implemented & Live Tested** (`delete` audit log preserved) |
| **T-10** | **Audit Log Tampering, Deletion, or Chain Rewriting** — User, server bug, or privileged DBA attempts to alter, delete, or truncate `audit_logs`. | High | `REVOKE ALL` removes `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE` from `anon`, `authenticated`, and `service_role`; `compute_audit_log_hash()` serializes `seq` + `entry_hash` under `pg_advisory_xact_lock`; `trg_audit_logs_prevent_tampering` blocks `UPDATE`/`DELETE`; `verify_audit_log_chain()` verified 19 records (`is_valid = true`). **Remaining Limitations:** (1) No external `(seq, entry_hash)` checkpoint exists to detect deletion of trailing audit records; (2) Privileged database superusers (`postgres`) can disable triggers or rewrite the chain. | **Live Tested** (`42501` on `UPDATE`/`DELETE`/`TRUNCATE`; `verify_audit_log_chain()` passed) |
| **T-11** | **Login Audit Duplication & Missing Events** — Supabase Auth handles logins outside `public`, or concurrent requests log duplicate `'login'` rows. | Medium | `tx_log_login_audit` uses a per-actor `pg_advisory_xact_lock` and deduplicates by `last_sign_in_at` (recording `deduplication_skipped: true` if `last_sign_in_at` is absent). | **Implemented** (recommended; concurrent deduplication not independently verified) |
| **T-12** | **Client-Side Audit-Log Forgery & Mutation Bypass** — Authenticated user mutates `documents`/`document_shares`/`audit_logs` directly from the browser. | High | Direct `INSERT`, `UPDATE`, `DELETE`, and `TRUNCATE` privileges are revoked from `anon`, `authenticated`, and `service_role`; all mutations execute via `SECURITY DEFINER` `tx_*` functions. | **Implemented & Live Tested** |
| **T-13** | **Non-Owner Audit History Leakage** — A revoked recipient reads `audit_logs` rows where they were `actor_id`. | Medium | `audit_logs_select_owner_or_own_login` restricts document events (`action <> 'login'`) to the document owner and `'login'` events to the actor. **Live Tested:** Account B's `GET /api/audit?documentId=...` for Account A's document returned `200` with `{ logs: [] }`. | **Live Tested** |

---

## 3. Remaining Limitations & Outstanding Verification

1. **No External Audit Checkpoint:** `verify_audit_log_chain()` confirms internal consistency of existing rows, but cannot detect deletion of trailing rows at the end of `audit_logs` without an external `(seq, entry_hash)` checkpoint.
2. **Privileged Database Administrator Risk:** A `postgres` superuser can bypass RLS, triggers, and table privileges directly in PostgreSQL.
3. **Outstanding Live Security Tests:** Direct browser Storage API rejection (`storage_documents_deny_all_clients`), cross-user owner-only delete/share bypass protection (`DELETE` / `POST /share` as Account B), unverified-account API rejection (`403`), and concurrent `'login'` audit deduplication (recommended, not independently verified) still require live verification.
