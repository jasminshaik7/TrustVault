# TrustVault — Security Threat Model (`THREATS.md`)

**Project:** TrustVault — The Private Archive  
**Challenge:** Snovasys Freshers Hiring Challenge 2026 – Recruitment II  
**Last Updated:** December 5, 2026  
**Status:** Authentication Implemented; Database & Storage SQL Reviewed (Not Yet Executed)

---

## 1. Protected Assets

1. **User Identities & Sessions:** Supabase Auth accounts, email verification state (`email_confirmed_at`), and HTTP session cookies.
2. **Confidential Documents:** User-uploaded files stored in a private Supabase Storage bucket and metadata in `public.documents`.
3. **Access Control & Sharing Permissions:** Owner-granted `view` and `download` permissions in `public.document_shares`.
4. **Audit Trail:** Security and access activity logs in `public.audit_logs` (including `login`, `upload`, `view`, `download`, `share`, `revoke`, `delete`, `permission_updated`).
5. **Application Secrets:** `.env.local` credentials, database passwords, and server-only `SUPABASE_SERVICE_ROLE_KEY` (when added for server-side file streaming and recipient lookup).

---

## 2. Threat Matrix & Mitigation Status

| ID | Threat | Impact | Current / Planned Mitigation | Status |
|---|---|---|---|---|
| **T-01** | **Unverified Email Access** — An unconfirmed user attempts to access protected pages, APIs, or database rows (`/dashboard`, `/documents`, `/shared`, `/api/documents/*`, `/api/audit/*`). | High | Server-side checks in `proxy.ts`, `requireVerifiedUser()`, and `requireVerifiedApiUser()` (`lib/auth.ts`) verify `user.email_confirmed_at` via `supabase.auth.getUser()` (returning `401`/`403` for APIs). At the database layer, `public.is_verified_user()` checks `auth.users.email_confirmed_at IS NOT NULL` and is enforced on all `SELECT` RLS policies and `is_document_owner()`. | **Implemented + SQL Prepared** (SQL Not Yet Executed) |
| **T-02** | **Client-Only Auth Bypass** — Relying solely on React state or client redirects to protect routes. | High | `proxy.ts` and Server Components (`app/dashboard/page.tsx`) enforce session and verification checks on the server before rendering protected content. | **Implemented** (for `/dashboard`, `/documents`, `/shared` routes) |
| **T-03** | **Open Redirect on Auth Callback** — Attacker crafts `/auth/callback?next=https://evil.com` to phish users after email confirmation. | Medium | `getSafeNextPath()` in `app/auth/callback/route.ts` rejects any `next` parameter that does not start with `/` or starts with `//`. | **Implemented** |
| **T-04** | **Secret & Credential Leakage** — Committing `.env.local`, service-role keys, or database passwords to Git or client bundles. | Critical | `.gitignore` excludes `.env*` and `*.pem`. Client/SSR code uses only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Any future `SUPABASE_SERVICE_ROLE_KEY` must remain strictly server-only (`route.ts` / server helpers, never `NEXT_PUBLIC_`). | **Implemented** (for current files) |
| **T-05** | **View-Only & Direct Storage API Bypass** — A recipient downloads a `'view'`-only file or an owner uploads/deletes directly in Storage to bypass audit logging. | Critical | `supabase/storage.sql` keeps `documents` private (`public = false`) and removes **all** `anon`/`authenticated` `storage.objects` policies (`INSERT`, `SELECT`, `UPDATE`, `DELETE`). All uploads, views, downloads, and deletes go exclusively through Next.js server handlers. *(Browser limitation: once pixels/content are rendered for viewing, client-side screenshots or devtools inspection cannot be prevented by server controls.)* | **SQL Prepared** (Handlers Pending) |
| **T-06** | **Signed URL Window After Revocation** — A revoked recipient continues downloading until a signed URL expires. | High | Do not hand signed URLs to recipients. The Next.js server endpoint checks PostgreSQL permissions on every request and streams bytes directly with `Cache-Control: no-store, private`. Revocation takes effect immediately on the very next request. | **Designed** (Endpoint Pending) |
| **T-07** | **Cross-User ID Manipulation / Broken Authorization (IDOR)** — User B attempts to share, view, update, or delete User A's document by guessing `document_id` or spoofing `owner_id`. | Critical | `authenticated` and `anon` have **no `INSERT`, `UPDATE`, or `DELETE` privileges** on `documents` or `document_shares` (read-only `SELECT` via RLS). All mutations go through trusted Next.js server handlers that verify `auth.uid()` ownership before writing. | **SQL Prepared** (Handlers Pending) |
| **T-08** | **User Email Enumeration** — Authenticated user dumps `profiles` or calls RPC to discover all registered users. | Medium | `profiles` `SELECT` is restricted to `auth.uid() = id` or active share counterparties. `find_verified_user_by_email()` `EXECUTE` is revoked from `PUBLIC`, `anon`, and `authenticated` and granted only to `service_role`. | **SQL Prepared** (Not Yet Executed) |
| **T-09** | **Audit History Loss on Account or Document Deletion** — Deleting a user or document cascades and erases historical audit records. | High | `audit_logs` stores `actor_id`, `actor_email`, `document_id`, `document_owner_id`, `document_title`, `target_user_id`, and `target_email` as **immutable snapshots** (no `ON DELETE CASCADE` or `ON DELETE SET NULL` mutations). | **SQL Prepared** (Not Yet Executed) |
| **T-10** | **Audit Log Tampering, Deletion, or Chain Rewriting** — User, server bug, or privileged DBA attempts to alter, delete, or rewrite `audit_logs`. | High | `INSERT`, `UPDATE`, and `DELETE` are revoked from `anon` and `authenticated`; `compute_audit_log_hash()` acquires `pg_advisory_xact_lock` **before** allocating monotonic `seq` and computing the SHA-256 `entry_hash` from an unambiguous JSON-array payload (`jsonb_build_array`); `trg_audit_logs_prevent_tampering` blocks all `UPDATE`/`DELETE` even from `service_role`; `verify_audit_log_chain()` verifies the full chain. **DBA Limitation:** A privileged `postgres` superuser could disable triggers and rewrite the entire chain—detecting that requires external checkpointing of `(seq, entry_hash)` outside the database. | **SQL Prepared** (Not Yet Executed) |
| **T-11** | **Missing or Misleading Audit Events (`login`, `view`, `download`)** — Auth events occur outside `public`, or `view`-only users try to log/trigger `download`. | Medium | `tx_log_login_audit()` records server-verified `'login'` events; `tx_authorize_and_log_document_access()` atomically verifies ownership or share permission before logging `'view'`/`'download'` and blocks `'view'`-only users from `'download'`. **Limitation:** `'view'`/`'download'` logs record an authorized stream initiation, not cryptographic proof that the client received 100% of bytes. | **SQL Prepared** (Handlers Pending) |
| **T-12** | **Client-Side Audit-Log Forgery & Mutation Bypass** — Authenticated user mutates `documents`/`document_shares`/`audit_logs` directly from the browser to bypass audit logging or forge events. | High | Direct `INSERT`, `UPDATE`, and `DELETE` privileges on `documents`, `document_shares`, and `audit_logs` are revoked from `authenticated` and `anon`. All mutations and audit entries are executed exclusively by trusted Next.js server handlers using `SUPABASE_SERVICE_ROLE_KEY`. | **SQL Prepared** (Handlers Pending) |
| **T-13** | **Non-Owner Audit History Leakage** — A revoked recipient reads `audit_logs` rows where they were `actor_id` to see document titles or activity after revocation. | Medium | `audit_logs_select_owner_or_own_login` restricts document audit events (`action <> 'login'`) strictly to the document owner (`document_owner_id` or `is_document_owner(document_id)`). Users may only read their own account `'login'` events (`action = 'login' AND auth.uid() = actor_id`). | **SQL Prepared** (Not Yet Executed) |

---

## 3. Pending Implementation Checklist

1. Execute reviewed [supabase/schema.sql](file:///c:/Users/JASMIN%20SHAIK/trustvault/supabase/schema.sql) and [supabase/storage.sql](file:///c:/Users/JASMIN%20SHAIK/trustvault/supabase/storage.sql) in Supabase SQL Editor.
2. Add server-only `SUPABASE_SERVICE_ROLE_KEY` to `.env.local` (never prefixed with `NEXT_PUBLIC_`) for server-side recipient lookup and authorized file streaming.
3. Implement `'login'` audit logging on successful authentication.
4. Implement server-side document upload, streaming (`view` vs. `download`), sharing, immediate revocation, and deletion endpoints.
5. Run the security test plan against the live Supabase project.
