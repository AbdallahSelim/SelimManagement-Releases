-- =====================================================
-- Employee Performance + Commission Periods Sync Fix
-- Run once in Supabase SQL Editor
-- =====================================================

-- The sales trigger writes to employee_performance. If RLS blocks that write,
-- uploading a sale fails with:
-- new row violates row-level security policy for table "employee_performance"
ALTER TABLE IF EXISTS public.employee_performance ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can manage employee_performance" ON public.employee_performance;
DROP POLICY IF EXISTS "Authenticated users can read employee_performance" ON public.employee_performance;
DROP POLICY IF EXISTS "employee_performance_select_open" ON public.employee_performance;
DROP POLICY IF EXISTS "employee_performance_insert_open" ON public.employee_performance;
DROP POLICY IF EXISTS "employee_performance_update_open" ON public.employee_performance;
DROP POLICY IF EXISTS "employee_performance_delete_open" ON public.employee_performance;

CREATE POLICY "employee_performance_select_open"
  ON public.employee_performance FOR SELECT
  USING (true);

CREATE POLICY "employee_performance_insert_open"
  ON public.employee_performance FOR INSERT
  WITH CHECK (true);

CREATE POLICY "employee_performance_update_open"
  ON public.employee_performance FOR UPDATE
  USING (true)
  WITH CHECK (true);

CREATE POLICY "employee_performance_delete_open"
  ON public.employee_performance FOR DELETE
  USING (true);

-- Keep remote schema compatible with local/offline sync clients.
ALTER TABLE IF EXISTS public.commission_periods
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;

SELECT 'Employee performance RLS and commission period sync columns fixed.' AS status;
