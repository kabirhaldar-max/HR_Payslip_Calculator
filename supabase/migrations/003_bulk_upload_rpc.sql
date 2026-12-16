-- 003_bulk_upload_rpc.sql
-- Transactional RPCs for Resumable Bulk Upload (Staging -> Atomic Production Insert)

-- 1. Cancel Upload Session & Clean Up Staging Data
CREATE OR REPLACE FUNCTION public.cancel_bulk_upload_session(p_session_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.upload_sessions%ROWTYPE;
BEGIN
  SELECT * INTO v_session
  FROM public.upload_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Upload session not found';
  END IF;

  IF v_session.uploaded_by <> auth.uid() AND NOT public.has_any_role(ARRAY['super_admin', 'hr_admin']) THEN
    RAISE EXCEPTION 'Not authorized to cancel this upload session';
  END IF;

  IF v_session.status = 'completed' THEN
    RAISE EXCEPTION 'Cannot cancel an already finalized upload session';
  END IF;

  -- Remove temporary staging records and chunks; keep upload_errors/session metadata for audit
  DELETE FROM public.upload_staging_records WHERE session_id = p_session_id;
  DELETE FROM public.upload_chunks WHERE session_id = p_session_id;

  UPDATE public.upload_sessions
  SET status = 'cancelled',
      final_insertion_status = 'cancelled',
      cancelled_at = NOW(),
      updated_at = NOW()
  WHERE id = p_session_id;

  INSERT INTO public.activity_logs (actor_id, action, entity_type, entity_id, details)
  VALUES (
    auth.uid(),
    'bulk_upload_cancelled',
    'upload_session',
    p_session_id::TEXT,
    jsonb_build_object('file_name', v_session.file_name)
  );

  RETURN jsonb_build_object('success', TRUE, 'status', 'cancelled');
END;
$$;

-- 2. Atomic Finalization RPC
-- Verifies session ownership, all chunks present, server-side validation,
-- and inserts all valid staging records into production employees in ONE transaction.
CREATE OR REPLACE FUNCTION public.finalize_bulk_upload_session(p_session_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.upload_sessions%ROWTYPE;
  v_chunk_count INT;
  v_valid_count INT;
  v_conflict_code TEXT;
  v_inserted_count INT := 0;
BEGIN
  -- Lock the session row to prevent concurrent finalization
  SELECT * INTO v_session
  FROM public.upload_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Upload session not found';
  END IF;

  IF v_session.uploaded_by <> auth.uid() AND NOT public.has_any_role(ARRAY['super_admin', 'hr_admin']) THEN
    RAISE EXCEPTION 'Not authorized to finalize this upload session';
  END IF;

  -- Idempotency: if already completed, return safely
  IF v_session.status = 'completed' AND v_session.final_insertion_status = 'inserted' THEN
    RETURN jsonb_build_object(
      'success', TRUE,
      'already_finalized', TRUE,
      'inserted_count', v_session.valid_rows
    );
  END IF;

  IF v_session.status = 'cancelled' THEN
    RAISE EXCEPTION 'Upload session was cancelled';
  END IF;

  -- Verify all expected chunks are present
  SELECT COUNT(*) INTO v_chunk_count
  FROM public.upload_chunks
  WHERE session_id = p_session_id AND status IN ('uploaded', 'verified');

  IF v_chunk_count < v_session.total_chunks THEN
    RAISE EXCEPTION 'Incomplete upload: % of % chunks received', v_chunk_count, v_session.total_chunks;
  END IF;

  -- Mark finalizing
  UPDATE public.upload_sessions
  SET status = 'finalizing',
      updated_at = NOW()
  WHERE id = p_session_id;

  -- Count valid staging rows
  SELECT COUNT(*) INTO v_valid_count
  FROM public.upload_staging_records
  WHERE session_id = p_session_id AND is_valid = TRUE;

  IF v_valid_count = 0 THEN
    RAISE EXCEPTION 'No valid employee records found to insert';
  END IF;

  -- Server-side check: ensure no duplicate employee_code against production employees
  SELECT s.employee_code INTO v_conflict_code
  FROM public.upload_staging_records s
  INNER JOIN public.employees e ON LOWER(e.employee_code) = LOWER(s.employee_code)
  WHERE s.session_id = p_session_id AND s.is_valid = TRUE
  LIMIT 1;

  IF v_conflict_code IS NOT NULL THEN
    RAISE EXCEPTION 'Employee ID "%" already exists in production database', v_conflict_code;
  END IF;

  -- Auto-create missing departments referenced in valid staging rows
  INSERT INTO public.departments (name, code)
  SELECT DISTINCT
    TRIM(s.department_name),
    UPPER(REGEXP_REPLACE(LEFT(TRIM(s.department_name), 12), '[^A-Za-z0-9]', '', 'g')) || '_' || SUBSTR(MD5(TRIM(s.department_name)), 1, 4)
  FROM public.upload_staging_records s
  WHERE s.session_id = p_session_id
    AND s.is_valid = TRUE
    AND TRIM(COALESCE(s.department_name, '')) <> ''
    AND NOT EXISTS (
      SELECT 1 FROM public.departments d WHERE LOWER(d.name) = LOWER(TRIM(s.department_name))
    )
  ON CONFLICT (name) DO NOTHING;

  -- Auto-create missing designations referenced in valid staging rows
  INSERT INTO public.designations (department_id, title)
  SELECT DISTINCT
    d.id,
    TRIM(s.designation_title)
  FROM public.upload_staging_records s
  LEFT JOIN public.departments d ON LOWER(d.name) = LOWER(TRIM(s.department_name))
  WHERE s.session_id = p_session_id
    AND s.is_valid = TRUE
    AND TRIM(COALESCE(s.designation_title, '')) <> ''
    AND NOT EXISTS (
      SELECT 1 FROM public.designations dg
      WHERE dg.department_id IS NOT DISTINCT FROM d.id
        AND LOWER(dg.title) = LOWER(TRIM(s.designation_title))
    )
  ON CONFLICT (department_id, title) DO NOTHING;

  -- Atomic bulk insert into production employees table
  WITH inserted AS (
    INSERT INTO public.employees (
      employee_code,
      full_name,
      email,
      phone,
      department_id,
      designation_id,
      date_of_joining,
      employment_status,
      monthly_ctc_paise,
      bank_name,
      bank_account_number,
      bank_ifsc,
      created_by
    )
    SELECT
      TRIM(s.employee_code),
      TRIM(s.full_name),
      NULLIF(TRIM(s.email), ''),
      TRIM(COALESCE(s.phone, '')),
      d.id,
      dg.id,
      COALESCE(s.date_of_joining, CURRENT_DATE),
      COALESCE(NULLIF(TRIM(s.employment_status), ''), 'active'),
      s.monthly_ctc_paise,
      TRIM(COALESCE(s.bank_name, '')),
      TRIM(COALESCE(s.bank_account_number, '')),
      TRIM(COALESCE(s.bank_ifsc, '')),
      v_session.uploaded_by
    FROM public.upload_staging_records s
    LEFT JOIN public.departments d ON LOWER(d.name) = LOWER(TRIM(s.department_name))
    LEFT JOIN public.designations dg ON dg.department_id IS NOT DISTINCT FROM d.id
      AND LOWER(dg.title) = LOWER(TRIM(s.designation_title))
    WHERE s.session_id = p_session_id
      AND s.is_valid = TRUE
    RETURNING id
  )
  SELECT COUNT(*) INTO v_inserted_count FROM inserted;

  -- Clean up staging records after successful commit
  DELETE FROM public.upload_staging_records WHERE session_id = p_session_id;

  -- Mark session completed
  UPDATE public.upload_sessions
  SET status = 'completed',
      final_insertion_status = 'inserted',
      completed_at = NOW(),
      updated_at = NOW()
  WHERE id = p_session_id;

  INSERT INTO public.activity_logs (actor_id, action, entity_type, entity_id, details)
  VALUES (
    auth.uid(),
    'bulk_upload_finalized',
    'upload_session',
    p_session_id::TEXT,
    jsonb_build_object('file_name', v_session.file_name, 'inserted_count', v_inserted_count)
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'inserted_count', v_inserted_count
  );
END;
$$;

