-- ============================================================================
-- TrustVault — Database Schema, RLS, Atomic Transactions & Tamper-Evident Audit
-- Snovasys Freshers Hiring Challenge 2026 – Recruitment II
--
-- FINAL SECURITY DESIGN:
-- - Supabase auth.users is the sole identity source (no passwords stored).
-- - Authenticated browser clients have SELECT-only access (via RLS) on
--   profiles, documents, document_shares, and audit_logs.
-- - All mutations (upload metadata, share, permission update, revoke, delete,
--   and audit logging) execute via atomic PostgreSQL functions restricted
--   exclusively to service_role (called by trusted Next.js server handlers).
-- - audit_logs stores immutable identity/document snapshots (no ON DELETE SET
--   NULL mutations), orders entries deterministically via identity `seq`,
--   hashes all security-relevant fields into a SHA-256 chain, and blocks all
--   UPDATE and DELETE operations unconditionally.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. TABLES
-- ============================================================================

-- 1.1 public.profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 1.2 public.documents
CREATE TABLE IF NOT EXISTS public.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) > 0 AND char_length(title) <= 255),
  storage_path text NOT NULL UNIQUE,
  mime_type text NOT NULL CHECK (char_length(trim(mime_type)) > 0),
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 1.3 public.document_shares
CREATE TABLE IF NOT EXISTS public.document_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  permission text NOT NULL CHECK (permission IN ('view', 'download')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT document_shares_unique_recipient UNIQUE (document_id, recipient_id),
  CONSTRAINT document_shares_no_self_share CHECK (owner_id <> recipient_id)
);

-- 1.4 public.audit_logs
-- Strictly append-only, tamper-evident log.
-- Identity and document references (actor_id, document_id, document_owner_id,
-- target_user_id) are stored as immutable UUID snapshots (not mutable FK
-- ON DELETE SET NULL columns) so every field covered by entry_hash remains
-- permanently unchanged even if an account or document is later deleted.
CREATE TABLE IF NOT EXISTS public.audit_logs (
  seq bigint NOT NULL UNIQUE,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL,
  actor_email text NOT NULL,
  document_id uuid,
  document_owner_id uuid,
  document_title text,
  target_user_id uuid,
  target_email text,
  action text NOT NULL CHECK (
    action IN (
      'login',
      'upload',
      'view',
      'download',
      'share',
      'revoke',
      'delete',
      'permission_updated'
    )
  ),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  prev_hash text NOT NULL,
  entry_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 2. INDEXES
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_documents_owner_id
  ON public.documents(owner_id);

CREATE INDEX IF NOT EXISTS idx_document_shares_document_id
  ON public.document_shares(document_id);

CREATE INDEX IF NOT EXISTS idx_document_shares_recipient_id
  ON public.document_shares(recipient_id);

CREATE INDEX IF NOT EXISTS idx_document_shares_owner_id
  ON public.document_shares(owner_id);

CREATE INDEX IF NOT EXISTS idx_audit_logs_document_id
  ON public.audit_logs(document_id);

CREATE INDEX IF NOT EXISTS idx_audit_logs_document_owner_id
  ON public.audit_logs(document_owner_id);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_id
  ON public.audit_logs(actor_id);

CREATE INDEX IF NOT EXISTS idx_audit_logs_action
  ON public.audit_logs(action);

CREATE INDEX IF NOT EXISTS idx_audit_logs_seq_desc
  ON public.audit_logs(seq DESC);

-- ============================================================================
-- 3. UPDATED_AT TRIGGER HELPER
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_documents_updated_at ON public.documents;
CREATE TRIGGER trg_documents_updated_at
  BEFORE UPDATE ON public.documents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_document_shares_updated_at ON public.document_shares;
CREATE TRIGGER trg_document_shares_updated_at
  BEFORE UPDATE ON public.document_shares
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 3B. TAMPER-EVIDENT AUDIT LOG HASH CHAIN, IMMUTABILITY & VERIFICATION
-- ============================================================================

-- Helper to build an unambiguous canonical JSON-array payload for audit_logs.
-- Covers EVERY security-relevant immutable field, preserves NULLs as JSON null,
-- and formats created_at deterministically in UTC.
CREATE OR REPLACE FUNCTION public.audit_log_canonical_payload(
  p_seq bigint,
  p_prev_hash text,
  p_id uuid,
  p_actor_id uuid,
  p_actor_email text,
  p_document_id uuid,
  p_document_owner_id uuid,
  p_document_title text,
  p_target_user_id uuid,
  p_target_email text,
  p_action text,
  p_metadata jsonb,
  p_created_at timestamptz
)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  SELECT jsonb_build_array(
    p_seq,
    p_prev_hash,
    p_id,
    p_actor_id,
    p_actor_email,
    p_document_id,
    p_document_owner_id,
    p_document_title,
    p_target_user_id,
    p_target_email,
    p_action,
    p_metadata,
    to_char(p_created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
  )::text;
$$;

REVOKE ALL ON FUNCTION public.audit_log_canonical_payload(
  bigint, text, uuid, uuid, text, uuid, uuid, text, uuid, text, text, jsonb, timestamptz
) FROM PUBLIC, anon, authenticated;

-- Computes deterministic seq and SHA-256 hash chain on INSERT.
-- Acquires transaction-scoped advisory lock BEFORE allocating seq and reading
-- the latest entry_hash, so concurrent transactions are strictly serialized
-- and seq order always matches prev_hash chain order.
CREATE OR REPLACE FUNCTION public.compute_audit_log_hash()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions
AS $$
DECLARE
  latest_seq bigint;
  latest_hash text;
  payload text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('public.audit_logs_chain'));

  SELECT seq, entry_hash
  INTO latest_seq, latest_hash
  FROM public.audit_logs
  ORDER BY seq DESC
  LIMIT 1;

  NEW.seq := COALESCE(latest_seq, 0) + 1;
  NEW.prev_hash := COALESCE(latest_hash, 'GENESIS');

  payload := public.audit_log_canonical_payload(
    NEW.seq,
    NEW.prev_hash,
    NEW.id,
    NEW.actor_id,
    NEW.actor_email,
    NEW.document_id,
    NEW.document_owner_id,
    NEW.document_title,
    NEW.target_user_id,
    NEW.target_email,
    NEW.action,
    NEW.metadata,
    NEW.created_at
  );

  NEW.entry_hash := encode(digest(payload, 'sha256'), 'hex');
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.compute_audit_log_hash() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_audit_logs_hash_chain ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_hash_chain
  BEFORE INSERT ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.compute_audit_log_hash();

-- Unconditionally blocks ALL UPDATE and DELETE operations on public.audit_logs
-- (including from service_role).
CREATE OR REPLACE FUNCTION public.prevent_audit_log_tampering()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs are strictly append-only and immutable (% blocked)', TG_OP;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_audit_log_tampering() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_audit_logs_prevent_tampering ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_prevent_tampering
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_tampering();

-- Verifies the entire audit_logs SHA-256 hash chain in deterministic seq order.
-- Restricted to service_role for server-side / admin verification.
CREATE OR REPLACE FUNCTION public.verify_audit_log_chain()
RETURNS TABLE (
  is_valid boolean,
  total_rows bigint,
  broken_seq bigint,
  reason text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions
AS $$
DECLARE
  rec record;
  expected_prev text := 'GENESIS';
  expected_hash text;
  row_count bigint := 0;
BEGIN
  FOR rec IN
    SELECT *
    FROM public.audit_logs
    ORDER BY seq ASC
  LOOP
    row_count := row_count + 1;

    IF rec.prev_hash IS DISTINCT FROM expected_prev THEN
      RETURN QUERY SELECT false, row_count, rec.seq,
        format('prev_hash mismatch at seq %s', rec.seq);
      RETURN;
    END IF;

    expected_hash := encode(
      digest(
        public.audit_log_canonical_payload(
          rec.seq,
          rec.prev_hash,
          rec.id,
          rec.actor_id,
          rec.actor_email,
          rec.document_id,
          rec.document_owner_id,
          rec.document_title,
          rec.target_user_id,
          rec.target_email,
          rec.action,
          rec.metadata,
          rec.created_at
        ),
        'sha256'
      ),
      'hex'
    );

    IF rec.entry_hash IS DISTINCT FROM expected_hash THEN
      RETURN QUERY SELECT false, row_count, rec.seq,
        format('entry_hash mismatch at seq %s', rec.seq);
      RETURN;
    END IF;

    expected_prev := rec.entry_hash;
  END LOOP;

  RETURN QUERY SELECT true, row_count, NULL::bigint, 'All audit_logs entries verified'::text;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_audit_log_chain() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_audit_log_chain() TO service_role;

-- ============================================================================
-- 4. PROFILE SYNCHRONIZATION (NEW REGISTRATIONS + EXISTING USERS BACKFILL)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_auth_user_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.email IS NOT NULL THEN
    INSERT INTO public.profiles (id, email)
    VALUES (NEW.id, lower(NEW.email))
    ON CONFLICT (id) DO UPDATE
      SET email = EXCLUDED.email,
          updated_at = now();
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_auth_user_sync() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created_or_updated ON auth.users;
CREATE TRIGGER on_auth_user_created_or_updated
  AFTER INSERT OR UPDATE OF email ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_auth_user_sync();

INSERT INTO public.profiles (id, email)
SELECT id, lower(email)
FROM auth.users
WHERE email IS NOT NULL
ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email,
      updated_at = now();

-- ============================================================================
-- 5. SECURITY DEFINER HELPERS & ATOMIC TRANSACTIONAL MUTATIONS (SERVER-ONLY)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_verified_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM auth.users u
      WHERE u.id = auth.uid()
        AND u.email_confirmed_at IS NOT NULL
    );
$$;

REVOKE ALL ON FUNCTION public.is_verified_user() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_verified_user() TO authenticated;

CREATE OR REPLACE FUNCTION public.is_document_owner(doc_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT public.is_verified_user()
    AND doc_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.documents d
      WHERE d.id = doc_id
        AND d.owner_id = auth.uid()
    );
$$;

REVOKE ALL ON FUNCTION public.is_document_owner(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_document_owner(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.find_verified_user_by_email(target_email text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
  SELECT u.id
  FROM auth.users u
  WHERE target_email IS NOT NULL
    AND lower(u.email) = lower(trim(target_email))
    AND u.email_confirmed_at IS NOT NULL
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.find_verified_user_by_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.find_verified_user_by_email(text) TO service_role;

-- 5.1 Atomic Document Metadata Creation + Upload Audit
CREATE OR REPLACE FUNCTION public.tx_create_document_with_audit(
  p_doc_id uuid,
  p_owner_id uuid,
  p_owner_email text,
  p_title text,
  p_storage_path text,
  p_mime_type text,
  p_size_bytes bigint
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  INSERT INTO public.documents (id, owner_id, title, storage_path, mime_type, size_bytes)
  VALUES (p_doc_id, p_owner_id, p_title, p_storage_path, p_mime_type, p_size_bytes);

  INSERT INTO public.audit_logs (
    actor_id, actor_email, document_id, document_owner_id, document_title, action, metadata
  )
  VALUES (
    p_owner_id,
    lower(p_owner_email),
    p_doc_id,
    p_owner_id,
    p_title,
    'upload',
    jsonb_build_object('mime_type', p_mime_type, 'size_bytes', p_size_bytes)
  );

  RETURN p_doc_id;
END;
$$;

REVOKE ALL ON FUNCTION public.tx_create_document_with_audit(uuid, uuid, text, text, text, text, bigint)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tx_create_document_with_audit(uuid, uuid, text, text, text, text, bigint)
  TO service_role;

-- 5.2 Atomic Document Deletion + Delete Audit (returns storage_path for cleanup)
CREATE OR REPLACE FUNCTION public.tx_delete_document_with_audit(
  p_doc_id uuid,
  p_actor_id uuid,
  p_actor_email text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_title text;
  v_storage_path text;
BEGIN
  SELECT title, storage_path
  INTO v_title, v_storage_path
  FROM public.documents
  WHERE id = p_doc_id
    AND owner_id = p_actor_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Document not found or caller is not the owner';
  END IF;

  DELETE FROM public.documents
  WHERE id = p_doc_id
    AND owner_id = p_actor_id;

  INSERT INTO public.audit_logs (
    actor_id, actor_email, document_id, document_owner_id, document_title, action, metadata
  )
  VALUES (
    p_actor_id,
    lower(p_actor_email),
    p_doc_id,
    p_actor_id,
    v_title,
    'delete',
    jsonb_build_object('storage_path', v_storage_path)
  );

  RETURN v_storage_path;
END;
$$;

REVOKE ALL ON FUNCTION public.tx_delete_document_with_audit(uuid, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tx_delete_document_with_audit(uuid, uuid, text)
  TO service_role;

-- 5.3 Atomic Share Creation / Permission Update + Audit
CREATE OR REPLACE FUNCTION public.tx_upsert_share_with_audit(
  p_doc_id uuid,
  p_owner_id uuid,
  p_owner_email text,
  p_recipient_id uuid,
  p_recipient_email text,
  p_permission text
)
RETURNS TABLE (share_id uuid, audit_action text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_title text;
  v_existing_id uuid;
  v_existing_perm text;
  v_share_id uuid;
  v_action text;
BEGIN
  IF p_permission NOT IN ('view', 'download') THEN
    RAISE EXCEPTION 'Invalid permission: %', p_permission;
  END IF;

  IF p_owner_id = p_recipient_id THEN
    RAISE EXCEPTION 'Owner cannot share a document with themselves';
  END IF;

  SELECT title
  INTO v_title
  FROM public.documents
  WHERE id = p_doc_id
    AND owner_id = p_owner_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Document not found or caller is not the owner';
  END IF;

  SELECT id, permission
  INTO v_existing_id, v_existing_perm
  FROM public.document_shares
  WHERE document_id = p_doc_id
    AND recipient_id = p_recipient_id
  FOR UPDATE;

  IF FOUND THEN
    UPDATE public.document_shares
    SET permission = p_permission
    WHERE id = v_existing_id;
    v_share_id := v_existing_id;
    v_action := 'permission_updated';
  ELSE
    INSERT INTO public.document_shares (document_id, owner_id, recipient_id, permission)
    VALUES (p_doc_id, p_owner_id, p_recipient_id, p_permission)
    RETURNING id INTO v_share_id;
    v_action := 'share';
  END IF;

  INSERT INTO public.audit_logs (
    actor_id, actor_email, document_id, document_owner_id, document_title,
    target_user_id, target_email, action, metadata
  )
  VALUES (
    p_owner_id,
    lower(p_owner_email),
    p_doc_id,
    p_owner_id,
    v_title,
    p_recipient_id,
    lower(p_recipient_email),
    v_action,
    jsonb_build_object(
      'permission', p_permission,
      'previous_permission', v_existing_perm
    )
  );

  RETURN QUERY SELECT v_share_id, v_action;
END;
$$;

REVOKE ALL ON FUNCTION public.tx_upsert_share_with_audit(uuid, uuid, text, uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tx_upsert_share_with_audit(uuid, uuid, text, uuid, text, text)
  TO service_role;

-- 5.4 Atomic Share Revocation + Revoke Audit
CREATE OR REPLACE FUNCTION public.tx_revoke_share_with_audit(
  p_doc_id uuid,
  p_owner_id uuid,
  p_owner_email text,
  p_recipient_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_title text;
  v_recipient_email text;
  v_deleted_perm text;
BEGIN
  SELECT d.title
  INTO v_title
  FROM public.documents d
  WHERE d.id = p_doc_id
    AND d.owner_id = p_owner_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Document not found or caller is not the owner';
  END IF;

  DELETE FROM public.document_shares
  WHERE document_id = p_doc_id
    AND owner_id = p_owner_id
    AND recipient_id = p_recipient_id
  RETURNING permission INTO v_deleted_perm;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  SELECT email INTO v_recipient_email
  FROM public.profiles
  WHERE id = p_recipient_id;

  INSERT INTO public.audit_logs (
    actor_id, actor_email, document_id, document_owner_id, document_title,
    target_user_id, target_email, action, metadata
  )
  VALUES (
    p_owner_id,
    lower(p_owner_email),
    p_doc_id,
    p_owner_id,
    v_title,
    p_recipient_id,
    v_recipient_email,
    'revoke',
    jsonb_build_object('revoked_permission', v_deleted_perm)
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.tx_revoke_share_with_audit(uuid, uuid, text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tx_revoke_share_with_audit(uuid, uuid, text, uuid)
  TO service_role;

-- 5.5 Server-Verified Login Audit Event (Race-Safe Deduplication)
-- Acquires a per-actor transaction-scoped advisory lock BEFORE checking and
-- inserting, eliminating check-then-insert races under concurrent requests.
-- Limitation: If p_metadata->>'last_sign_in_at' is missing/empty, timestamp-based
-- deduplication cannot be guaranteed; the event is still recorded with
-- metadata.deduplication_skipped = true so genuine logins are not lost.
CREATE OR REPLACE FUNCTION public.tx_log_login_audit(
  p_actor_id uuid,
  p_actor_email text,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_audit_id uuid;
  v_sign_in_at text;
  v_final_metadata jsonb;
BEGIN
  IF p_actor_id IS NULL OR p_actor_email IS NULL OR char_length(trim(p_actor_email)) = 0 THEN
    RAISE EXCEPTION 'Authenticated actor_id and actor_email are required';
  END IF;

  -- Serialize concurrent login-audit attempts for the same actor.
  PERFORM pg_advisory_xact_lock(hashtext('public.tx_log_login_audit:' || p_actor_id::text));

  v_final_metadata := COALESCE(p_metadata, '{}'::jsonb);
  v_sign_in_at := NULLIF(trim(COALESCE(v_final_metadata ->> 'last_sign_in_at', '')), '');

  IF v_sign_in_at IS NOT NULL THEN
    SELECT al.id
    INTO v_audit_id
    FROM public.audit_logs al
    WHERE al.actor_id = p_actor_id
      AND al.action = 'login'
      AND al.metadata ->> 'last_sign_in_at' = v_sign_in_at
    LIMIT 1;

    IF FOUND THEN
      RETURN v_audit_id;
    END IF;
  ELSE
    v_final_metadata := v_final_metadata || jsonb_build_object(
      'deduplication_skipped', true,
      'deduplication_reason', 'missing_last_sign_in_at'
    );
  END IF;

  INSERT INTO public.audit_logs (
    actor_id, actor_email, action, metadata
  )
  VALUES (
    p_actor_id,
    lower(p_actor_email),
    'login',
    v_final_metadata
  )
  RETURNING id INTO v_audit_id;

  RETURN v_audit_id;
END;
$$;

REVOKE ALL ON FUNCTION public.tx_log_login_audit(uuid, text, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tx_log_login_audit(uuid, text, jsonb)
  TO service_role;

-- 5.6 Atomic Permission Check + View/Download Audit Event
-- Verifies current ownership or share permission before recording 'view' or
-- 'download'. A 'view'-only recipient can NEVER record or perform a 'download'.
-- Note: 'view'/'download' audit rows record an authorized stream initiation
-- (not cryptographic proof that the client received 100% of bytes).
CREATE OR REPLACE FUNCTION public.tx_authorize_and_log_document_access(
  p_doc_id uuid,
  p_actor_id uuid,
  p_actor_email text,
  p_intent text
)
RETURNS TABLE (
  storage_path text,
  mime_type text,
  title text,
  size_bytes bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_doc record;
  v_share_perm text;
BEGIN
  IF p_intent NOT IN ('view', 'download') THEN
    RAISE EXCEPTION 'Invalid access intent: %', p_intent;
  END IF;

  SELECT d.id, d.owner_id, d.title, d.storage_path, d.mime_type, d.size_bytes
  INTO v_doc
  FROM public.documents d
  WHERE d.id = p_doc_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Document not found';
  END IF;

  IF v_doc.owner_id = p_actor_id THEN
    v_share_perm := 'owner';
  ELSE
    SELECT ds.permission
    INTO v_share_perm
    FROM public.document_shares ds
    WHERE ds.document_id = p_doc_id
      AND ds.recipient_id = p_actor_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Access denied: no active share for this document';
    END IF;

    IF p_intent = 'download' AND v_share_perm <> 'download' THEN
      RAISE EXCEPTION 'Access denied: view-only recipients cannot download';
    END IF;
  END IF;

  INSERT INTO public.audit_logs (
    actor_id, actor_email, document_id, document_owner_id, document_title,
    action, metadata
  )
  VALUES (
    p_actor_id,
    lower(p_actor_email),
    v_doc.id,
    v_doc.owner_id,
    v_doc.title,
    p_intent,
    jsonb_build_object(
      'authorized_role', v_share_perm,
      'event_scope', 'authorized_stream_initiated'
    )
  );

  RETURN QUERY SELECT v_doc.storage_path, v_doc.mime_type, v_doc.title, v_doc.size_bytes;
END;
$$;

REVOKE ALL ON FUNCTION public.tx_authorize_and_log_document_access(uuid, uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tx_authorize_and_log_document_access(uuid, uuid, text, text)
  TO service_role;

-- ============================================================================
-- 6. PRIVILEGE LOCKDOWN & ROW LEVEL SECURITY (RLS)
-- ============================================================================

REVOKE ALL ON public.profiles FROM anon, authenticated;
REVOKE ALL ON public.documents FROM anon, authenticated;
REVOKE ALL ON public.document_shares FROM anon, authenticated;
REVOKE ALL ON public.audit_logs FROM anon, authenticated;

-- Strictly read-only (SELECT) for authenticated browser clients.
-- All mutations and audit inserts execute through trusted Next.js server
-- handlers using service_role and the transactional functions above.
GRANT SELECT ON public.profiles TO authenticated;
GRANT SELECT ON public.documents TO authenticated;
GRANT SELECT ON public.document_shares TO authenticated;
GRANT SELECT ON public.audit_logs TO authenticated;

-- Direct read-only (SELECT) access for server-side createAdminClient() queries
-- (document listing, share lookups, and profile email resolution).
-- First revoke all default privileges (including TRUNCATE/REFERENCES/TRIGGER),
-- then grant SELECT only where directly queried. All mutations execute via
-- SECURITY DEFINER tx_* functions, and audit_logs is queried via the
-- user-scoped authenticated client (RLS enforced).
REVOKE ALL ON public.profiles FROM service_role;
REVOKE ALL ON public.documents FROM service_role;
REVOKE ALL ON public.document_shares FROM service_role;
REVOKE ALL ON public.audit_logs FROM service_role;

GRANT SELECT ON public.profiles TO service_role;
GRANT SELECT ON public.documents TO service_role;
GRANT SELECT ON public.document_shares TO service_role;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- 6.1 profiles RLS (SELECT only, verified users)
DROP POLICY IF EXISTS "profiles_select_own_or_shared_counterparty" ON public.profiles;
CREATE POLICY "profiles_select_own_or_shared_counterparty"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    public.is_verified_user()
    AND (
      auth.uid() = id
      OR EXISTS (
        SELECT 1
        FROM public.document_shares ds
        WHERE (ds.owner_id = auth.uid() AND ds.recipient_id = profiles.id)
           OR (ds.recipient_id = auth.uid() AND ds.owner_id = profiles.id)
      )
    )
  );

-- 6.2 documents RLS (SELECT only for clients, verified users)
DROP POLICY IF EXISTS "documents_select_owner_or_recipient" ON public.documents;
CREATE POLICY "documents_select_owner_or_recipient"
  ON public.documents
  FOR SELECT
  TO authenticated
  USING (
    public.is_verified_user()
    AND (
      auth.uid() = owner_id
      OR EXISTS (
        SELECT 1
        FROM public.document_shares ds
        WHERE ds.document_id = documents.id
          AND ds.recipient_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "documents_insert_owner_only" ON public.documents;
DROP POLICY IF EXISTS "documents_update_owner_only" ON public.documents;
DROP POLICY IF EXISTS "documents_delete_owner_only" ON public.documents;

-- 6.3 document_shares RLS (SELECT only for clients, verified users)
DROP POLICY IF EXISTS "document_shares_select_owner_or_recipient" ON public.document_shares;
CREATE POLICY "document_shares_select_owner_or_recipient"
  ON public.document_shares
  FOR SELECT
  TO authenticated
  USING (
    public.is_verified_user()
    AND (
      auth.uid() = owner_id
      OR auth.uid() = recipient_id
    )
  );

DROP POLICY IF EXISTS "document_shares_insert_owner_only" ON public.document_shares;
DROP POLICY IF EXISTS "document_shares_update_owner_only" ON public.document_shares;
DROP POLICY IF EXISTS "document_shares_delete_owner_only" ON public.document_shares;

-- 6.4 audit_logs RLS (SELECT only for clients, verified users)
-- Document events (action <> 'login') are visible ONLY to the document owner.
-- Account login events (action = 'login') are visible ONLY to the actor.
DROP POLICY IF EXISTS "audit_logs_select_owner_or_actor" ON public.audit_logs;
DROP POLICY IF EXISTS "audit_logs_select_owner_or_own_login" ON public.audit_logs;
CREATE POLICY "audit_logs_select_owner_or_own_login"
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING (
    public.is_verified_user()
    AND (
      (action = 'login' AND auth.uid() = actor_id)
      OR (
        action <> 'login'
        AND (
          auth.uid() = document_owner_id
          OR (document_id IS NOT NULL AND public.is_document_owner(document_id))
        )
      )
    )
  );

DROP POLICY IF EXISTS "audit_logs_insert_actor_only" ON public.audit_logs;
