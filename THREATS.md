# TrustVault — Security Threat Model (`THREATS.md`)

**Project:** TrustVault — The Private Archive  
**Challenge:** Snovasys Freshers Hiring Challenge 2026 – Recruitment II  
**Last Updated:** December 4, 2026  
**Status:** Initial Threat Model (Authentication Phase Complete; Document & Storage Controls Pending)

---

## 1. Protected Assets

1. **User Identities & Sessions:** Supabase Auth accounts, verification state (`email_confirmed_at`), and HTTP session cookies.
2. **Confidential Documents:** User-uploaded files and document metadata (pending implementation).
3. **Access Control & Sharing Permissions:** Owner-granted `view` and `download` permissions per recipient (pending implementation).
4. **Audit Trail:** Security and access activity logs (pending implementation).
5. **Application Secrets:** `.env.local` credentials, database passwords, and future server-only keys.

---

## 2. Threat Matrix & Mitigation Status

| ID | Threat | Impact | Current / Planned Mitigation | Status |
|---|---|---|---|---|
| **T-01** | **Unverified Email Access** — An unconfirmed user attempts to access protected pages (`/dashboard`, `/documents`, `/shared`). | High | Server-side checks in `proxy.ts` and `requireVerifiedUser()` (`lib/auth.ts`) verify `user.email_confirmed_at` via `supabase.auth.getUser()` and redirect unverified users to `/login?verification_required=1`. | **Implemented** (requires live testing) |
| **T-02** | **Client-Only Auth Bypass** — Relying solely on React state or client redirects to protect routes. | High | `proxy.ts` and Server Components (`app/dashboard/page.tsx`) enforce session and verification checks on the server before rendering protected content. | **Implemented** (for `/dashboard`, `/documents`, `/shared` routes) |
| **T-03** | **Open Redirect on Auth Callback** — Attacker crafts `/auth/callback?next=https://evil.com` to phish users after email confirmation. | Medium | `getSafeNextPath()` in `app/auth/callback/route.ts` rejects any `next` parameter that does not start with `/` or starts with `//`. | **Implemented** |
| **T-04** | **Secret & Credential Leakage** — Committing `.env.local`, service-role keys, or database passwords to Git or client bundles. | Critical | `.gitignore` excludes `.env*` and `*.pem`. Only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are used in client/SSR code. No service-role key is present in the codebase. | **Implemented** |
| **T-05** | **Broken Object-Level Authorization (IDOR)** — Authenticated user requests, downloads, shares, or deletes another user's document by guessing its ID. | Critical | Server-side ownership and share-permission checks on every document API/action, backed by PostgreSQL Row Level Security (RLS) policies. | **Pending** (Document schema & endpoints not yet built) |
| **T-06** | **Public Storage / Permanent Link Exposure** — Documents stored in public buckets or exposed via non-expiring URLs. | Critical | Private Supabase Storage bucket with RLS and short-lived, server-generated signed URLs issued only after authorization checks. | **Pending** (Storage bucket not yet configured) |
| **T-07** | **Privilege Escalation (View vs. Download)** — A recipient with `view`-only permission attempts to download or re-share a document. | High | Server-side enforcement distinguishing `view` vs. `download` permissions, and owner-only checks for sharing, revoking, and deleting. | **Pending** |
| **T-08** | **Delayed or Bypassed Revocation** — Revoked recipient retains access via cached URLs or stale client state. | High | Immediate deletion/invalidation of share records in PostgreSQL, server-side re-verification on every request, and short-lived signed URLs. | **Pending** |
| **T-09** | **Audit Log Tampering or Deletion** — User or attacker alters or deletes audit records to hide unauthorized access. | High | Append-only audit table with RLS policies allowing `INSERT` (server/authorized triggers only) and owner `SELECT`, while denying `UPDATE` and `DELETE` from application roles. | **Pending** |
| **T-10** | **Brute-Force / Credential Stuffing** — Repeated login or verification resend attempts. | Medium | Relies on Supabase Auth built-in rate limiting; additional application-level rate limiting may be added if required. | **Partially Mitigated** (Supabase defaults) |

---

## 3. Next Security Priorities (Before Document Features)

1. Design PostgreSQL schema (`documents`, `document_shares`, `audit_logs`) with **Row Level Security (RLS)** enabled on every table.
2. Create a **private** Supabase Storage bucket with strict storage RLS policies.
3. Implement server-side Route Handlers / Server Actions for upload, view, download, share, revoke, and delete with explicit authorization and audit logging.
