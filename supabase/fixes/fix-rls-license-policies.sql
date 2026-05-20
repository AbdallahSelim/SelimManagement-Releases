-- Fix RLS policies for license system
-- This ensures Super Admins can manage licenses via the UI

-- Function to check if current user is super_admin
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles 
    WHERE user_id = auth.uid() 
      AND role = 'super_admin'
      AND is_active = true
  );
$$;

-- Add super admin check to existing RPC functions
CREATE OR REPLACE FUNCTION revoke_license(p_license_key TEXT) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized');
  END IF;
  UPDATE licenses SET is_revoked = true, updated_at = now() WHERE license_key = p_license_key;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'License not found');
  END IF;
  RETURN jsonb_build_object('success', true, 'message', 'License revoked successfully');
END;
$$;

CREATE OR REPLACE FUNCTION unrevoke_license(p_license_key TEXT) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized');
  END IF;
  UPDATE licenses SET is_revoked = false, updated_at = now() WHERE license_key = p_license_key;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'License not found');
  END IF;
  RETURN jsonb_build_object('success', true, 'message', 'License restored successfully');
END;
$$;

CREATE OR REPLACE FUNCTION revoke_device(p_device_id UUID, p_revoke BOOLEAN DEFAULT true) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized');
  END IF;
  UPDATE licensed_devices SET is_revoked = p_revoke WHERE id = p_device_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Device not found');
  END IF;
  RETURN jsonb_build_object('success', true, 'message', CASE WHEN p_revoke THEN 'Device revoked' ELSE 'Device restored' END);
END;
$$;

-- Admin RPC: list all licenses (super admin only)
CREATE OR REPLACE FUNCTION admin_list_licenses()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized');
  END IF;
  RETURN jsonb_build_object(
    'success', true,
    'data', (SELECT jsonb_agg(to_jsonb(l.*) ORDER BY l.created_at DESC) FROM public.licenses l)
  );
END;
$$;

-- Admin RPC: create a new license
CREATE OR REPLACE FUNCTION admin_create_license(
  p_customer_name TEXT,
  p_customer_email TEXT DEFAULT NULL,
  p_max_devices INTEGER DEFAULT 1,
  p_expiry_days INTEGER DEFAULT 365
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_license_key TEXT;
  v_expiry_date TIMESTAMPTZ;
  v_license_id UUID;
  v_chars TEXT := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  v_segment TEXT;
  v_i INTEGER;
  v_j INTEGER;
BEGIN
  IF NOT public.is_super_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized');
  END IF;
  v_license_key := '';
  FOR v_i IN 1..4 LOOP
    v_segment := '';
    FOR v_j IN 1..6 LOOP
      v_segment := v_segment || substr(v_chars, floor(random() * length(v_chars) + 1)::integer, 1);
    END LOOP;
    v_license_key := v_license_key || CASE WHEN v_i > 1 THEN '-' ELSE '' END || v_segment;
  END LOOP;
  v_expiry_date := now() + (p_expiry_days || ' days')::INTERVAL;
  INSERT INTO public.licenses (license_key, customer_name, customer_email, max_devices, expiry_date, created_by)
  VALUES (v_license_key, p_customer_name, p_customer_email, p_max_devices, v_expiry_date, auth.uid())
  RETURNING id INTO v_license_id;
  RETURN jsonb_build_object('success', true, 'license_key', v_license_key, 'license_id', v_license_id);
END;
$$;

-- Admin RPC: list devices for a license
CREATE OR REPLACE FUNCTION admin_list_devices(p_license_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized');
  END IF;
  RETURN jsonb_build_object(
    'success', true,
    'data', (
      SELECT jsonb_agg(to_jsonb(d.*) ORDER BY d.activated_at DESC)
      FROM public.licensed_devices d
      WHERE d.license_id = p_license_id
    )
  );
END;
$$;

-- Replace RLS policies with function-based checks
DROP POLICY IF EXISTS "super_admin_read_licenses" ON public.licenses;
DROP POLICY IF EXISTS "super_admin_read_activation_logs" ON public.activation_logs;

CREATE POLICY "super_admin_licenses" ON public.licenses
  FOR ALL USING (public.is_super_admin());

CREATE POLICY "super_admin_activation_logs" ON public.activation_logs
  FOR SELECT USING (public.is_super_admin());

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.is_super_admin TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_licenses TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_license TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_devices TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_license TO authenticated;
GRANT EXECUTE ON FUNCTION public.unrevoke_license TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_device TO authenticated;
