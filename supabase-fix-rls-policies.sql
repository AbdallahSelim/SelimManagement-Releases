-- =============================================
-- Fix RLS Policies for user_roles table
-- Run this SQL in Supabase SQL Editor
-- =============================================

-- First drop all existing policies on user_roles
DROP POLICY IF EXISTS "user_roles viewable by admins or self" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles insertable by admins" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles updatable by admins" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles deletable by admins" ON public.user_roles;

-- Drop and recreate is_admin function to avoid recursion
DROP FUNCTION IF EXISTS public.is_admin();

-- Use SECURITY DEFINER to bypass RLS when checking admin status
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
DECLARE
  v_role VARCHAR;
  v_result BOOLEAN := false;
BEGIN
  SELECT role INTO v_role 
  FROM public.user_roles 
  WHERE user_id = auth.uid() 
  AND is_active = true
  LIMIT 1;
  
  IF v_role = 'admin' THEN
    v_result := true;
  END IF;
  
  RETURN v_result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Create simpler RLS policies that don't cause recursion
-- For SELECT: allow all authenticated users (filter in app)
CREATE POLICY "allow_select_user_roles" ON public.user_roles 
FOR SELECT TO authenticated 
USING (true);

-- For INSERT: only admins can insert
CREATE POLICY "allow_insert_user_roles" ON public.user_roles 
FOR INSERT TO authenticated 
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_roles 
    WHERE user_id = auth.uid() 
    AND role = 'admin' 
    AND is_active = true
  )
);

-- For UPDATE: only admins can update
CREATE POLICY "allow_update_user_roles" ON public.user_roles 
FOR UPDATE TO authenticated 
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles 
    WHERE user_id = auth.uid() 
    AND role = 'admin' 
    AND is_active = true
  )
);

-- For DELETE: only admins can delete
CREATE POLICY "allow_delete_user_roles" ON public.user_roles 
FOR DELETE TO authenticated 
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles 
    WHERE user_id = auth.uid() 
    AND role = 'admin' 
    AND is_active = true
  )
);

-- Grant proper permissions
GRANT ALL ON public.user_roles TO authenticated;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

SELECT 'RLS policies fixed successfully! Run this in Supabase SQL Editor.' as status;
