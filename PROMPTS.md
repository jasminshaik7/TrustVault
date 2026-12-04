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
