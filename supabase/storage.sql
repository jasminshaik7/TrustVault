-- ============================================================================
-- TrustVault — Private Storage Bucket & Server-Only Storage Access Model
-- Snovasys Freshers Hiring Challenge 2026 – Recruitment II
--
-- FINAL SECURITY DESIGN:
-- 1. The 'documents' bucket is strictly PRIVATE (public = false).
-- 2. A restrictive RLS policy (storage_documents_deny_all_clients) blocks
--    direct anon and authenticated access to bucket_id = 'documents' for
--    SELECT, INSERT, UPDATE, and DELETE—even if another permissive policy
--    exists on storage.objects.
-- 3. Existing Storage policies are NOT automatically removed by this script;
--    they are preserved and reported via informational RAISE NOTICE messages.
-- 4. All 'documents' bucket operations (upload, view/stream, download/stream,
--    delete) MUST go through trusted Next.js server-side endpoints using the
--    server-only SUPABASE_SERVICE_ROLE_KEY.
-- 5. Privileged database roles, including service_role, bypass RLS—so
--    SUPABASE_SERVICE_ROLE_KEY must never be exposed to browser/client code.
-- ============================================================================

-- ============================================================================
-- 0. INSPECTION QUERY (Run before/after to verify storage.objects policies)
-- ============================================================================
-- SELECT policyname, cmd, roles, qual, with_check
-- FROM pg_policies
-- WHERE schemaname = 'storage'
--   AND tablename = 'objects';

-- ============================================================================
-- 1. CREATE PRIVATE BUCKET
-- ============================================================================

INSERT INTO storage.buckets (id, name, public)
VALUES ('documents', 'documents', false)
ON CONFLICT (id) DO UPDATE
  SET public = false;

-- ============================================================================
-- 2. FAIL-CLOSED RESTRICTIVE POLICY & INFORMATIONAL POLICY AUDIT
-- ============================================================================
-- Authoritative security boundary:
-- Blocks ALL anon and authenticated SELECT, INSERT, UPDATE, and DELETE access
-- to bucket_id = 'documents', regardless of any permissive policies on
-- storage.objects. Unrelated buckets evaluate to TRUE and are unaffected.
--
-- All 'documents' bucket operations (upload, view/stream, download/stream,
-- delete) MUST go through trusted Next.js server-side endpoints using the
-- server-only SUPABASE_SERVICE_ROLE_KEY (which has BYPASSRLS).

DROP POLICY IF EXISTS "storage_documents_deny_all_clients" ON storage.objects;
CREATE POLICY "storage_documents_deny_all_clients"
  ON storage.objects
  AS RESTRICTIVE
  FOR ALL
  TO anon, authenticated
  USING (bucket_id IS DISTINCT FROM 'documents')
  WITH CHECK (bucket_id IS DISTINCT FROM 'documents');

-- Informational audit notice of any existing PERMISSIVE policies on
-- storage.objects (does not drop or modify any policies).
DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT policyname, cmd, roles
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND permissive = 'PERMISSIVE'
  LOOP
    RAISE NOTICE 'Existing PERMISSIVE storage.objects policy preserved (% for % on %); documents bucket remains blocked by storage_documents_deny_all_clients.',
      pol.policyname, pol.cmd, pol.roles;
  END LOOP;
END;
$$;
