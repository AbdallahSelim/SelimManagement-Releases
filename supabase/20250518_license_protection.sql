-- Migration: License Protection System
-- Creates tables for app licensing, device binding, and remote kill switch

-- جدول التراخيص
CREATE TABLE IF NOT EXISTS licenses (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  license_key TEXT UNIQUE NOT NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT,
  max_devices INTEGER NOT NULL DEFAULT 1,
  expiry_date TIMESTAMPTZ,
  is_active BOOLEAN DEFAULT true,
  is_revoked BOOLEAN DEFAULT false,
  feature_flags JSONB DEFAULT '{}',
  db_config JSONB DEFAULT NULL,
  service_role_key TEXT DEFAULT NULL,
  notes TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- جدول الأجهزة المرخصة
CREATE TABLE IF NOT EXISTS licensed_devices (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  license_id UUID REFERENCES licenses(id) ON DELETE CASCADE,
  device_fingerprint TEXT NOT NULL,
  device_name TEXT,
  platform TEXT,
  last_ip TEXT,
  app_version TEXT,
  is_revoked BOOLEAN DEFAULT false,
  activated_at TIMESTAMPTZ DEFAULT now(),
  last_seen_at TIMESTAMPTZ DEFAULT now()
);

-- جدول الإعدادات العامة (مثل kill switch)
CREATE TABLE IF NOT EXISTS global_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- سجل محاولات التفعيل
CREATE TABLE IF NOT EXISTS activation_logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  license_key TEXT,
  device_fingerprint TEXT,
  ip_address TEXT,
  status TEXT NOT NULL CHECK (status IN ('success', 'failed', 'blocked')),
  fail_reason TEXT,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Ensure db_config and service_role_key columns exist (for existing tables)
ALTER TABLE licenses ADD COLUMN IF NOT EXISTS db_config JSONB DEFAULT NULL;
ALTER TABLE licenses ADD COLUMN IF NOT EXISTS service_role_key TEXT DEFAULT NULL;

-- Index for fast device lookup
CREATE INDEX IF NOT EXISTS idx_licensed_devices_fingerprint ON licensed_devices(device_fingerprint);
CREATE INDEX IF NOT EXISTS idx_licensed_devices_license ON licensed_devices(license_id);
CREATE INDEX IF NOT EXISTS idx_activation_logs_license ON activation_logs(license_key);
CREATE INDEX IF NOT EXISTS idx_activation_logs_created ON activation_logs(created_at DESC);

-- Function: activate_device
CREATE OR REPLACE FUNCTION activate_device(
  p_license_key TEXT,
  p_device_fingerprint TEXT,
  p_device_name TEXT DEFAULT NULL,
  p_platform TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_license licenses%ROWTYPE;
  v_device_count INTEGER;
  v_existing_device licensed_devices%ROWTYPE;
  v_new_device licensed_devices%ROWTYPE;
BEGIN
  -- Find license
  SELECT * INTO v_license FROM licenses WHERE license_key = p_license_key;
  
  IF NOT FOUND THEN
    INSERT INTO activation_logs (license_key, device_fingerprint, status, fail_reason)
    VALUES (p_license_key, p_device_fingerprint, 'failed', 'License key not found');
    RETURN jsonb_build_object('success', false, 'error', 'License key not found');
  END IF;

  IF NOT v_license.is_active THEN
    INSERT INTO activation_logs (license_key, device_fingerprint, status, fail_reason)
    VALUES (p_license_key, p_device_fingerprint, 'failed', 'License is inactive');
    RETURN jsonb_build_object('success', false, 'error', 'License is inactive');
  END IF;

  IF v_license.is_revoked THEN
    INSERT INTO activation_logs (license_key, device_fingerprint, status, fail_reason)
    VALUES (p_license_key, p_device_fingerprint, 'blocked', 'License has been revoked');
    RETURN jsonb_build_object('success', false, 'error', 'License has been revoked');
  END IF;

  IF v_license.expiry_date IS NOT NULL AND v_license.expiry_date < now() THEN
    INSERT INTO activation_logs (license_key, device_fingerprint, status, fail_reason)
    VALUES (p_license_key, p_device_fingerprint, 'failed', 'License has expired');
    RETURN jsonb_build_object('success', false, 'error', 'License has expired');
  END IF;

  -- Check if this device is already registered
  SELECT * INTO v_existing_device 
  FROM licensed_devices 
  WHERE device_fingerprint = p_device_fingerprint 
    AND license_id = v_license.id;
  
  IF FOUND THEN
    -- Device already registered, just update last_seen
    UPDATE licensed_devices 
    SET last_seen_at = now(), device_name = COALESCE(p_device_name, device_name), platform = COALESCE(p_platform, platform)
    WHERE id = v_existing_device.id;
    
    INSERT INTO activation_logs (license_key, device_fingerprint, status)
    VALUES (p_license_key, p_device_fingerprint, 'success');
    
    RETURN jsonb_build_object(
      'success', true, 
      'message', 'Device already registered',
      'device_id', v_existing_device.id,
      'db_config', v_license.db_config
    );
  END IF;

  -- Check device limit
  SELECT COUNT(*) INTO v_device_count FROM licensed_devices WHERE license_id = v_license.id AND is_revoked = false;
  
  IF v_device_count >= v_license.max_devices THEN
    INSERT INTO activation_logs (license_key, device_fingerprint, status, fail_reason)
    VALUES (p_license_key, p_device_fingerprint, 'blocked', 'Maximum devices reached');
    RETURN jsonb_build_object(
      'success', false, 
      'error', 'Maximum devices reached',
      'max_devices', v_license.max_devices,
      'current_devices', v_device_count
    );
  END IF;

  -- Register new device
  INSERT INTO licensed_devices (license_id, device_fingerprint, device_name, platform)
  VALUES (v_license.id, p_device_fingerprint, p_device_name, p_platform)
  RETURNING id INTO v_new_device.id;

  INSERT INTO activation_logs (license_key, device_fingerprint, status)
  VALUES (p_license_key, p_device_fingerprint, 'success');

  RETURN jsonb_build_object(
    'success', true,
    'message', 'Device activated successfully',
    'device_id', v_new_device.id,
    'device_number', v_device_count + 1,
    'max_devices', v_license.max_devices,
    'customer_name', v_license.customer_name,
    'expiry_date', v_license.expiry_date,
    'feature_flags', v_license.feature_flags,
    'db_config', v_license.db_config
  );
END;
$$;

-- Function: check_license_status
CREATE OR REPLACE FUNCTION check_license_status(
  p_license_key TEXT,
  p_device_fingerprint TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_license licenses%ROWTYPE;
  v_device licensed_devices%ROWTYPE;
  v_kill_switch JSONB;
BEGIN
  -- Check global kill switch
  SELECT value INTO v_kill_switch FROM global_settings WHERE key = 'kill_switch';
  IF v_kill_switch IS NOT NULL AND v_kill_switch->>'active' = 'true' THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'system_blocked', 'message', 'System has been blocked by administrator');
  END IF;

  -- Find license
  SELECT * INTO v_license FROM licenses WHERE license_key = p_license_key;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'not_found');
  END IF;

  -- Check if license has been revoked (regardless of device)
  IF v_license.is_revoked THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'revoked', 'message', 'Your license has been revoked. Please contact support.');
  END IF;

  -- Check if license is active
  IF NOT v_license.is_active THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'inactive');
  END IF;

  -- Check expiry
  IF v_license.expiry_date IS NOT NULL AND v_license.expiry_date < now() THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'expired', 'expiry_date', v_license.expiry_date);
  END IF;

  -- Check device
  SELECT * INTO v_device FROM licensed_devices 
  WHERE device_fingerprint = p_device_fingerprint AND license_id = v_license.id;
  
  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'device_not_registered', 'message', 'This device is not registered under this license');
  END IF;

  -- Check if this specific device is revoked
  IF v_device.is_revoked THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'device_revoked', 'message', 'This device has been remotely deactivated');
  END IF;

  -- Update last seen
  UPDATE licensed_devices SET last_seen_at = now() WHERE id = v_device.id;

  RETURN jsonb_build_object(
    'valid', true,
    'license_key', p_license_key,
    'customer_name', v_license.customer_name,
    'expiry_date', v_license.expiry_date,
    'feature_flags', v_license.feature_flags,
    'db_config', v_license.db_config
  );
END;
$$;

-- Admin RPC: revoke license
CREATE OR REPLACE FUNCTION revoke_license(p_license_key TEXT) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE licenses SET is_revoked = true, updated_at = now() WHERE license_key = p_license_key;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'License not found');
  END IF;
  RETURN jsonb_build_object('success', true, 'message', 'License revoked successfully');
END;
$$;

-- Admin RPC: unrevoke license
CREATE OR REPLACE FUNCTION unrevoke_license(p_license_key TEXT) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE licenses SET is_revoked = false, updated_at = now() WHERE license_key = p_license_key;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'License not found');
  END IF;
  RETURN jsonb_build_object('success', true, 'message', 'License restored successfully');
END;
$$;

-- Admin RPC: revoke device
CREATE OR REPLACE FUNCTION revoke_device(p_device_id UUID, p_revoke BOOLEAN DEFAULT true) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE licensed_devices SET is_revoked = p_revoke WHERE id = p_device_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Device not found');
  END IF;
  RETURN jsonb_build_object('success', true, 'message', CASE WHEN p_revoke THEN 'Device revoked' ELSE 'Device restored' END);
END;
$$;

-- Admin RPC: list all licenses
CREATE OR REPLACE FUNCTION admin_list_licenses()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN jsonb_build_object(
    'success', true,
    'data', (SELECT jsonb_agg(to_jsonb(l.*) ORDER BY l.created_at DESC) FROM public.licenses l)
  );
END;
$$;

-- Admin RPC: create a new license
DROP FUNCTION IF EXISTS admin_create_license CASCADE;
CREATE OR REPLACE FUNCTION admin_create_license(
  p_customer_name TEXT,
  p_customer_email TEXT DEFAULT NULL,
  p_max_devices INTEGER DEFAULT 1,
  p_expiry_days INTEGER DEFAULT 365,
  p_db_config JSONB DEFAULT NULL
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
  v_license_key := '';
  FOR v_i IN 1..4 LOOP
    v_segment := '';
    FOR v_j IN 1..6 LOOP
      v_segment := v_segment || substr(v_chars, floor(random() * length(v_chars) + 1)::integer, 1);
    END LOOP;
    v_license_key := v_license_key || CASE WHEN v_i > 1 THEN '-' ELSE '' END || v_segment;
  END LOOP;
  v_expiry_date := now() + (p_expiry_days || ' days')::INTERVAL;
  INSERT INTO public.licenses (license_key, customer_name, customer_email, max_devices, expiry_date, db_config)
  VALUES (v_license_key, p_customer_name, p_customer_email, p_max_devices, v_expiry_date, p_db_config)
  RETURNING id INTO v_license_id;
  RETURN jsonb_build_object('success', true, 'license_key', v_license_key, 'license_id', v_license_id);
END;
$$;

-- Admin RPC: update license db_config
CREATE OR REPLACE FUNCTION admin_update_license(
  p_license_id UUID,
  p_db_config JSONB DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE licenses SET db_config = p_db_config, updated_at = now() WHERE id = p_license_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'License not found');
  END IF;
  RETURN jsonb_build_object('success', true, 'message', 'License db_config updated');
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

-- Default settings
INSERT INTO global_settings (key, value) VALUES ('system_name', '"ERP System"') ON CONFLICT (key) DO NOTHING;
INSERT INTO global_settings (key, value) VALUES ('kill_switch', '{"active": false}') ON CONFLICT (key) DO NOTHING;

-- RLS: block direct table access (all operations go through RPC functions)
ALTER TABLE licenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE licensed_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE activation_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE global_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "block_direct_licenses" ON licenses;
CREATE POLICY "block_direct_licenses" ON licenses FOR ALL USING (false);
DROP POLICY IF EXISTS "block_direct_licensed_devices" ON licensed_devices;
CREATE POLICY "block_direct_licensed_devices" ON licensed_devices FOR ALL USING (false);
DROP POLICY IF EXISTS "block_direct_activation_logs" ON activation_logs;
CREATE POLICY "block_direct_activation_logs" ON activation_logs FOR ALL USING (false);
DROP POLICY IF EXISTS "block_direct_global_settings" ON global_settings;
CREATE POLICY "block_direct_global_settings" ON global_settings FOR ALL USING (false);

-- Grant RPC execution to anon role (calls come via anon key from the app)
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT EXECUTE ON FUNCTION activate_device TO anon;
GRANT EXECUTE ON FUNCTION check_license_status TO anon;
GRANT EXECUTE ON FUNCTION admin_list_licenses TO anon;
GRANT EXECUTE ON FUNCTION admin_create_license TO anon;
GRANT EXECUTE ON FUNCTION admin_list_devices TO anon;
GRANT EXECUTE ON FUNCTION revoke_license TO anon;
GRANT EXECUTE ON FUNCTION unrevoke_license TO anon;
GRANT EXECUTE ON FUNCTION revoke_device TO anon;
GRANT EXECUTE ON FUNCTION admin_update_license TO anon;
