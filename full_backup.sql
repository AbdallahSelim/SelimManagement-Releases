


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE OR REPLACE FUNCTION "public"."activate_device"("p_license_key" "text", "p_device_fingerprint" "text", "p_device_name" "text" DEFAULT NULL::"text", "p_platform" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
      'device_id', v_existing_device.id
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
    'feature_flags', v_license.feature_flags
  );
END;
$$;


ALTER FUNCTION "public"."activate_device"("p_license_key" "text", "p_device_fingerprint" "text", "p_device_name" "text", "p_platform" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_create_license"("p_customer_name" "text", "p_customer_email" "text" DEFAULT NULL::"text", "p_max_devices" integer DEFAULT 1, "p_expiry_days" integer DEFAULT 365) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


ALTER FUNCTION "public"."admin_create_license"("p_customer_name" "text", "p_customer_email" "text", "p_max_devices" integer, "p_expiry_days" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_list_devices"("p_license_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


ALTER FUNCTION "public"."admin_list_devices"("p_license_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_list_licenses"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


ALTER FUNCTION "public"."admin_list_licenses"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."apply_sql_fix"("p_fix_name" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
    v_result JSONB;
    v_success BOOLEAN := false;
    v_message TEXT := '';
    v_parts TEXT[];
    v_pid UUID;
    v_amt NUMERIC;
    v_json JSONB;
    v_calc_id UUID;
BEGIN
    IF p_fix_name = 'fix_stores_invoice_columns' THEN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stores' AND column_name = 'cash_invoice_prefix') THEN
            ALTER TABLE stores ADD COLUMN cash_invoice_prefix VARCHAR(5) DEFAULT 'C';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stores' AND column_name = 'laybuy_invoice_prefix') THEN
            ALTER TABLE stores ADD COLUMN laybuy_invoice_prefix VARCHAR(5) DEFAULT 'N';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stores' AND column_name = 'cash_daily_counter') THEN
            ALTER TABLE stores ADD COLUMN cash_daily_counter INTEGER DEFAULT 1;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stores' AND column_name = 'laybuy_counter') THEN
            ALTER TABLE stores ADD COLUMN laybuy_counter INTEGER DEFAULT 1;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stores' AND column_name = 'last_cash_date') THEN
            ALTER TABLE stores ADD COLUMN last_cash_date DATE;
        END IF;
        UPDATE stores SET
            cash_invoice_prefix = COALESCE(cash_invoice_prefix, 'C'),
            laybuy_invoice_prefix = COALESCE(laybuy_invoice_prefix, 'N'),
            cash_daily_counter = COALESCE(cash_daily_counter, 1),
            laybuy_counter = COALESCE(laybuy_counter, 1)
        WHERE cash_invoice_prefix IS NULL OR laybuy_invoice_prefix IS NULL;
        v_success := true;
        v_message := 'Stores invoice columns added!';

    ELSIF p_fix_name = 'fix_products_bulk_columns' THEN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'bulk_price') THEN
            ALTER TABLE products ADD COLUMN bulk_price DECIMAL(10,2) DEFAULT 0;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'min_qty_for_discount') THEN
            ALTER TABLE products ADD COLUMN min_qty_for_discount INTEGER DEFAULT 1;
        END IF;
        v_success := true;
        v_message := 'Products bulk pricing columns added!';

    ELSIF p_fix_name = 'fix_all_sales_issues' THEN
        ALTER TABLE sales ADD COLUMN IF NOT EXISTS down_payment DECIMAL(12,2) DEFAULT 0;
        ALTER TABLE sales ADD COLUMN IF NOT EXISTS payment_method VARCHAR(50);
        v_success := true;
        v_message := 'Sales issues fixed!';

    ELSIF p_fix_name LIKE 'set_commission_target:%' THEN
        v_parts := string_to_array(p_fix_name, ':');
        IF array_length(v_parts, 1) >= 3 THEN
            BEGIN
                v_pid := v_parts[2]::uuid;
                v_amt := v_parts[3]::numeric;
                UPDATE public.commission_periods
                SET target_amount = v_amt
                WHERE id = v_pid;
                IF FOUND THEN
                    v_success := true;
                    v_message := 'Commission target set to ' || v_amt;
                ELSE
                    v_message := 'Period not found: ' || v_parts[2];
                END IF;
            EXCEPTION WHEN OTHERS THEN
                v_message := 'Invalid parameters: ' || SQLERRM;
            END;
        ELSE
            v_message := 'Invalid format. Expected: set_commission_target:<uuid>:<amount>';
        END IF;

    ELSIF p_fix_name LIKE 'upsert_commission_calc:%' THEN
        BEGIN
            v_json := substring(p_fix_name FROM 'upsert_commission_calc:(.*)')::jsonb;
            INSERT INTO public.commission_calculations (
                employee_id, period_id, employee_sales, total_store_sales, team_target,
                employee_target_share, team_achievement_pct, commission_rate, gross_commission,
                weight, total_weights, split_pct, split_commission, net_commission,
                total_payable, status, calculated_by
            ) VALUES (
                (v_json->>'employee_id')::uuid,
                (v_json->>'period_id')::uuid,
                COALESCE((v_json->>'employee_sales')::numeric, 0),
                COALESCE((v_json->>'total_store_sales')::numeric, 0),
                COALESCE((v_json->>'team_target')::numeric, 0),
                COALESCE((v_json->>'employee_target_share')::numeric, 0),
                COALESCE((v_json->>'team_achievement_pct')::numeric, 0),
                COALESCE((v_json->>'commission_rate')::numeric, 0),
                COALESCE((v_json->>'gross_commission')::numeric, 0),
                COALESCE((v_json->>'weight')::integer, 3),
                COALESCE((v_json->>'total_weights')::integer, 0),
                COALESCE((v_json->>'split_pct')::numeric, 0),
                COALESCE((v_json->>'split_commission')::numeric, 0),
                COALESCE((v_json->>'net_commission')::numeric, 0),
                COALESCE((v_json->>'total_payable')::numeric, 0),
                COALESCE((v_json->>'status')::varchar, 'draft'),
                (v_json->>'calculated_by')::uuid
            )
            ON CONFLICT (employee_id, period_id)
            DO UPDATE SET
                employee_sales = EXCLUDED.employee_sales,
                total_store_sales = EXCLUDED.total_store_sales,
                team_target = EXCLUDED.team_target,
                employee_target_share = EXCLUDED.employee_target_share,
                team_achievement_pct = EXCLUDED.team_achievement_pct,
                commission_rate = EXCLUDED.commission_rate,
                gross_commission = EXCLUDED.gross_commission,
                weight = EXCLUDED.weight,
                total_weights = EXCLUDED.total_weights,
                split_pct = EXCLUDED.split_pct,
                split_commission = EXCLUDED.split_commission,
                net_commission = EXCLUDED.net_commission,
                total_payable = EXCLUDED.total_payable,
                status = EXCLUDED.status,
                calculated_by = EXCLUDED.calculated_by,
                updated_at = now()
            RETURNING id INTO v_calc_id;
            v_success := true;
            v_message := 'Commission calculation upserted: ' || v_calc_id;
        EXCEPTION WHEN OTHERS THEN
            v_message := 'Invalid commission calc payload: ' || SQLERRM;
        END;

    ELSE
        v_message := 'Unknown fix: ' || p_fix_name;
    END IF;

    v_result := jsonb_build_object(
        'success', v_success,
        'message', v_message,
        'fix_name', p_fix_name
    );

    RETURN v_result;
EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object(
        'success', false,
        'message', 'Error: ' || SQLERRM,
        'fix_name', p_fix_name
    );
END;
$$;


ALTER FUNCTION "public"."apply_sql_fix"("p_fix_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."approve_reconciliation"("p_reconciliation_id" "uuid", "p_approver_id" "uuid", "p_approval_level" character varying, "p_notes" "text" DEFAULT NULL::"text", "p_rejection_reason" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_current_status VARCHAR;
BEGIN
    -- Get current status
    SELECT status INTO v_current_status
    FROM reconciliation_records
    WHERE id = p_reconciliation_id;
    
    IF p_approval_level = 'verify' THEN
        UPDATE reconciliation_records SET
            verified_by = p_approver_id,
            verified_at = NOW(),
            status = CASE 
                WHEN v_current_status = 'discrepancy' THEN 'pending_review'
                ELSE 'reconciled'
            END,
            notes = COALESCE(p_notes, notes),
            updated_at = NOW()
        WHERE id = p_reconciliation_id;
        
    ELSIF p_approval_level = 'approve' THEN
        UPDATE reconciliation_records SET
            approved_by = p_approver_id,
            approved_at = NOW(),
            status = 'approved',
            notes = COALESCE(p_notes, notes),
            updated_at = NOW()
        WHERE id = p_reconciliation_id;
        
    ELSIF p_approval_level = 'reject' THEN
        UPDATE reconciliation_records SET
            verified_by = p_approver_id,
            verified_at = NOW(),
            status = 'pending',
            rejection_reason = p_rejection_reason,
            updated_at = NOW()
        WHERE id = p_reconciliation_id;
    END IF;
END;
$$;


ALTER FUNCTION "public"."approve_reconciliation"("p_reconciliation_id" "uuid", "p_approver_id" "uuid", "p_approval_level" character varying, "p_notes" "text", "p_rejection_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."approve_stock_count"("p_session_id" "uuid", "p_approved_by" "uuid" DEFAULT NULL::"uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_entry RECORD;
    v_current_qty INTEGER;
BEGIN
    -- Update session status
    UPDATE stock_count_sessions
    SET status = 'approved',
        reviewed_by = p_approved_by,
        reviewed_at = NOW(),
        updated_at = NOW()
    WHERE id = p_session_id;
    
    -- Apply variance adjustments to stock
    FOR v_entry IN 
        SELECT sce.product_id, sce.session_id, sce.variance, scs.store_id
        FROM stock_count_entries sce
        JOIN stock_count_sessions scs ON scs.id = sce.session_id
        WHERE sce.session_id = p_session_id 
        AND sce.variance IS NOT NULL
        AND sce.counted_quantity IS NOT NULL
    LOOP
        -- Get current stock
        SELECT stock_quantity INTO v_current_qty
        FROM product_stock 
        WHERE product_id = v_entry.product_id AND store_id = v_entry.store_id;
        
        IF v_current_qty IS NULL THEN
            v_current_qty := 0;
        END IF;
        
        -- Update stock
        UPDATE product_stock
        SET stock_quantity = v_current_qty + v_entry.variance,
            updated_at = NOW()
        WHERE product_id = v_entry.product_id AND store_id = v_entry.store_id;
        
        -- If no record exists, insert
        IF NOT FOUND THEN
            INSERT INTO product_stock (product_id, store_id, stock_quantity)
            VALUES (v_entry.product_id, v_entry.store_id, v_entry.variance);
        END IF;
        
        -- Record transaction
        INSERT INTO stock_transactions (
            product_id, store_id, transaction_type, quantity,
            previous_quantity, new_quantity, notes
        ) VALUES (
            v_entry.product_id, v_entry.store_id, 'adjustment',
            v_entry.variance,
            v_current_qty, v_current_qty + v_entry.variance,
            CONCAT('Stock count adjustment - Session: ', 
                (SELECT session_number FROM stock_count_sessions WHERE id = p_session_id))
        );
    END LOOP;
    
    -- Mark session as completed
    UPDATE stock_count_sessions
    SET status = 'completed',
        updated_at = NOW()
    WHERE id = p_session_id;
END;
$$;


ALTER FUNCTION "public"."approve_stock_count"("p_session_id" "uuid", "p_approved_by" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."calculate_commission_for_period"("p_period_id" "uuid", "p_calculated_by" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("employee_id" "uuid", "full_name" character varying, "position" character varying, "total_sales" numeric, "target_amount" numeric, "target_percentage" numeric, "commission_rate" numeric, "gross_commission" numeric, "weight" integer, "total_weights" integer, "split_percentage" numeric, "split_commission" numeric, "net_commission" numeric)
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_period_start date;
    v_period_end date;
    v_total_weight integer;
    v_manager_count integer;
    v_associate_count integer;
BEGIN
    -- Get period dates
    SELECT start_date, end_date INTO v_period_start, v_period_end
    FROM public.commission_periods WHERE id = p_period_id;

    -- Calculate total weights for split
    SELECT 
        COUNT(*) FILTER (WHERE e.position = 'manager'),
        COUNT(*) FILTER (WHERE e.position = 'sales_associate')
    INTO v_manager_count, v_associate_count
    FROM public.employees e
    WHERE e.is_active = true;

    v_total_weight := (v_manager_count * 4) + (v_associate_count * 3);

    -- Return calculated values for each employee
    RETURN QUERY
    WITH employee_sales AS (
        SELECT
            e.id AS emp_id,
            e.full_name,
            e.position,
            COALESCE(SUM(s.total_amount), 0) AS total_sales
        FROM public.employees e
        LEFT JOIN public.sales s ON s.employee_id = e.id
            AND s.created_at >= v_period_start::timestamptz
            AND s.created_at < (v_period_end + 1)::timestamptz
            AND s.status = 'completed'
            AND s.paid_amount >= s.total_amount
        WHERE e.is_active = true
        GROUP BY e.id, e.full_name, e.position
    ),
    employee_targets AS (
        SELECT
            es.emp_id,
            es.full_name,
            es.position,
            es.total_sales,
            COALESCE(st.target_amount, 0) AS target_amount
        FROM employee_sales es
        LEFT JOIN public.sales_targets st ON st.employee_id = es.emp_id AND st.period_id = p_period_id
    )
    SELECT
        et.emp_id,
        et.full_name,
        et.position,
        et.total_sales,
        et.target_amount,
        CASE 
            WHEN et.target_amount > 0 THEN ROUND((et.total_sales / et.target_amount) * 100, 2)
            ELSE 0
        END AS target_percentage,
        CASE
            WHEN et.target_amount = 0 THEN 0
            WHEN et.total_sales < et.target_amount * 0.8 THEN 0
            WHEN et.total_sales <= et.target_amount THEN 3
            ELSE 5
        END AS commission_rate,
        CASE
            WHEN et.target_amount = 0 THEN 0
            WHEN et.total_sales < et.target_amount * 0.8 THEN 0
            WHEN et.total_sales <= et.target_amount THEN ROUND(et.total_sales * 0.03, 2)
            ELSE ROUND(et.total_sales * 0.05, 2)
        END AS gross_commission,
        CASE WHEN et.position = 'manager' THEN 4 ELSE 3 END AS weight,
        v_total_weight AS total_weights,
        CASE 
            WHEN v_total_weight > 0 THEN ROUND(
                (CASE WHEN et.position = 'manager' THEN 4 ELSE 3 END::numeric / v_total_weight) * 100, 2
            )
            ELSE 0
        END AS split_percentage,
        CASE
            WHEN v_total_weight > 0 AND et.target_amount > 0 AND et.total_sales >= et.target_amount * 0.8 THEN
                ROUND(
                    (CASE WHEN et.position = 'manager' THEN 4 ELSE 3 END::numeric / v_total_weight) *
                    CASE
                        WHEN et.total_sales <= et.target_amount THEN ROUND(et.total_sales * 0.03, 2)
                        ELSE ROUND(et.total_sales * 0.05, 2)
                    END
                , 2)
            ELSE 0
        END AS split_commission,
        CASE
            WHEN v_total_weight > 0 AND et.target_amount > 0 AND et.total_sales >= et.target_amount * 0.8 THEN
                ROUND(
                    (CASE WHEN et.position = 'manager' THEN 4 ELSE 3 END::numeric / v_total_weight) *
                    CASE
                        WHEN et.total_sales <= et.target_amount THEN ROUND(et.total_sales * 0.03, 2)
                        ELSE ROUND(et.total_sales * 0.05, 2)
                    END
                , 2)
            ELSE 0
        END AS net_commission
    FROM employee_targets et;
END;
$$;


ALTER FUNCTION "public"."calculate_commission_for_period"("p_period_id" "uuid", "p_calculated_by" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."calculate_daily_collections"("p_branch_id" "uuid", "p_collection_date" "date", "p_user_id" "uuid" DEFAULT NULL::"uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_record RECORD;
BEGIN
    -- For each payment method
    FOR v_record IN 
        SELECT 
            s.store_id as branch_id,
            s.created_by as user_id,
            s.payment_method,
            SUM(s.paid_amount) as total_collected,
            COUNT(*) as transaction_count
        FROM sales s
        WHERE s.store_id = p_branch_id
        AND DATE(s.created_at) = p_collection_date
        AND s.status != 'cancelled'
        GROUP BY s.store_id, s.created_by, s.payment_method
    LOOP
        INSERT INTO daily_collections (
            collection_date, branch_id, user_id, payment_method_id,
            total_collected, total_transactions, total_sales
        ) VALUES (
            p_collection_date, v_record.branch_id, v_record.user_id,
            (SELECT id FROM payment_methods WHERE code = v_record.payment_method),
            v_record.total_collected, v_record.transaction_count, v_record.total_collected
        )
        ON CONFLICT (branch_id, user_id, payment_method_id, collection_date) DO UPDATE SET
            total_collected = EXCLUDED.total_collected,
            total_transactions = EXCLUDED.total_transactions,
            total_sales = EXCLUDED.total_sales,
            updated_at = NOW();
    END LOOP;
END;
$$;


ALTER FUNCTION "public"."calculate_daily_collections"("p_branch_id" "uuid", "p_collection_date" "date", "p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."calculate_daily_reconciliation"("p_date" "date", "p_store_id" "uuid" DEFAULT NULL::"uuid", "p_employee_id" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("employee_id" "uuid", "employee_name" character varying, "store_id" "uuid", "store_name" character varying, "cash_sales" numeric, "card_sales" numeric, "transfer_sales" numeric, "installment_sales" numeric, "total_sales" numeric, "cash_collections" numeric, "card_collections" numeric, "transfer_collections" numeric, "total_collections" numeric, "total_expenses" numeric, "expected_deposit" numeric)
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    RETURN QUERY
    WITH sales_data AS (
        SELECT 
            s.created_by as emp_id,
            COALESCE(s.employee_name, u.email) as emp_name,
            s.store_id as str_id,
            st.name_en as str_name,
            SUM(CASE WHEN s.payment_method = 'cash' THEN s.total_amount ELSE 0 END) as cash_sales,
            SUM(CASE WHEN s.payment_method = 'card' THEN s.total_amount ELSE 0 END) as card_sales,
            SUM(CASE WHEN s.payment_method = 'transfer' THEN s.total_amount ELSE 0 END) as transfer_sales,
            SUM(CASE WHEN s.sale_type = 'installment' THEN s.total_amount ELSE 0 END) as installment_sales,
            SUM(s.total_amount) as total_sales
        FROM sales s
        LEFT JOIN auth.users u ON u.id = s.created_by
        LEFT JOIN stores st ON st.id = s.store_id
        WHERE DATE(s.created_at) = p_date
            AND (p_store_id IS NULL OR s.store_id = p_store_id)
            AND (p_employee_id IS NULL OR s.created_by = p_employee_id)
            AND s.created_by IS NOT NULL
        GROUP BY s.created_by, COALESCE(s.employee_name, u.email), s.store_id, st.name_en
    ),
    collections_data AS (
        SELECT 
            ip.received_by as emp_id,
            SUM(CASE WHEN ip.payment_method = 'cash' THEN ip.amount ELSE 0 END) as cash_collections,
            SUM(CASE WHEN ip.payment_method = 'card' THEN ip.amount ELSE 0 END) as card_collections,
            SUM(CASE WHEN ip.payment_method = 'transfer' THEN ip.amount ELSE 0 END) as transfer_collections,
            SUM(ip.amount) as total_collections
        FROM installment_payments ip
        WHERE ip.payment_date = p_date
            AND (p_employee_id IS NULL OR ip.received_by = p_employee_id)
            AND ip.received_by IS NOT NULL
        GROUP BY ip.received_by
    ),
    expenses_data AS (
        SELECT 
            e.created_by as emp_id,
            SUM(e.amount) as total_expenses
        FROM expenses e
        WHERE e.expense_date = p_date
            AND (p_store_id IS NULL OR e.store_id = p_store_id)
            AND (p_employee_id IS NULL OR e.created_by = p_employee_id)
            AND e.created_by IS NOT NULL
        GROUP BY e.created_by
    )
    SELECT 
        sd.emp_id,
        sd.emp_name,
        sd.str_id,
        sd.str_name,
        COALESCE(sd.cash_sales, 0),
        COALESCE(sd.card_sales, 0),
        COALESCE(sd.transfer_sales, 0),
        COALESCE(sd.installment_sales, 0),
        COALESCE(sd.total_sales, 0),
        COALESCE(cd.cash_collections, 0),
        COALESCE(cd.card_collections, 0),
        COALESCE(cd.transfer_collections, 0),
        COALESCE(cd.total_collections, 0),
        COALESCE(ed.total_expenses, 0),
        COALESCE(sd.cash_sales, 0) + COALESCE(cd.cash_collections, 0) - COALESCE(ed.total_expenses, 0)
    FROM sales_data sd
    LEFT JOIN collections_data cd ON cd.emp_id = sd.emp_id
    LEFT JOIN expenses_data ed ON ed.emp_id = sd.emp_id;
END;
$$;


ALTER FUNCTION "public"."calculate_daily_reconciliation"("p_date" "date", "p_store_id" "uuid", "p_employee_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."calculate_employee_daily_summary"("p_employee_id" "uuid", "p_store_id" "uuid", "p_work_date" "date") RETURNS "void"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_cash_sales DECIMAL(15,2) := 0;
    v_card_sales DECIMAL(15,2) := 0;
    v_transfer_sales DECIMAL(15,2) := 0;
    v_installment_sales DECIMAL(15,2) := 0;
    v_total_sales DECIMAL(15,2) := 0;
    v_sales_count INTEGER := 0;
    
    v_cash_collections DECIMAL(15,2) := 0;
    v_card_collections DECIMAL(15,2) := 0;
    v_transfer_collections DECIMAL(15,2) := 0;
    v_total_collections DECIMAL(15,2) := 0;
    v_collections_count INTEGER := 0;
    
    v_total_expenses DECIMAL(15,2) := 0;
    v_expenses_count INTEGER := 0;
    
    v_expected_deposit DECIMAL(15,2) := 0;
    v_actual_deposit DECIMAL(15,2) := 0;
BEGIN
    -- Get Sales by Payment Method
    SELECT 
        COALESCE(SUM(CASE WHEN payment_method = 'cash' THEN total_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN payment_method = 'card' THEN total_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN payment_method = 'transfer' THEN total_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN sale_type = 'installment' THEN total_amount ELSE 0 END), 0),
        COALESCE(SUM(total_amount), 0),
        COUNT(*)
    INTO v_cash_sales, v_card_sales, v_transfer_sales, v_installment_sales, v_total_sales, v_sales_count
    FROM sales
    WHERE created_by = p_employee_id
    AND store_id = p_store_id
    AND DATE(created_at) = p_work_date
    AND status != 'cancelled';
    
    -- Get Installment Collections (Payments)
    SELECT 
        COALESCE(SUM(CASE WHEN ip.payment_method = 'cash' THEN ip.amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN ip.payment_method = 'card' THEN ip.amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN ip.payment_method = 'transfer' THEN ip.amount ELSE 0 END), 0),
        COALESCE(SUM(ip.amount), 0),
        COUNT(*)
    INTO v_cash_collections, v_card_collections, v_transfer_collections, v_total_collections, v_collections_count
    FROM installment_payments ip
    JOIN installments i ON i.id = ip.installment_id
    JOIN sales s ON s.id = i.sale_id
    WHERE ip.received_by = p_employee_id
    AND s.store_id = p_store_id
    AND DATE(ip.payment_date) = p_work_date;
    
    -- Get Expenses
    SELECT 
        COALESCE(SUM(amount), 0),
        COUNT(*)
    INTO v_total_expenses, v_expenses_count
    FROM expenses
    WHERE created_by = p_employee_id
    AND store_id = p_store_id
    AND expense_date = p_work_date
    AND status = 'approved';
    
    -- Get Actual Deposits
    SELECT COALESCE(SUM(deposit_amount), 0)
    INTO v_actual_deposit
    FROM deposit_records
    WHERE employee_id = p_employee_id
    AND store_id = p_store_id
    AND deposit_date = p_work_date
    AND status = 'verified';
    
    -- Calculate Expected Deposit
    -- Expected = (Cash Sales + Cash Collections) - Cash Expenses
    v_expected_deposit := (v_cash_sales + v_cash_collections) - v_total_expenses;
    
    -- Upsert the daily summary
    INSERT INTO employee_daily_summary (
        employee_id, store_id, work_date,
        cash_sales, card_sales, transfer_sales, installment_sales, total_sales, sales_count,
        cash_collections, card_collections, transfer_collections, total_collections, collections_count,
        total_expenses, expenses_count,
        expected_deposit, actual_deposit, deposit_difference,
        status
    ) VALUES (
        p_employee_id, p_store_id, p_work_date,
        v_cash_sales, v_card_sales, v_transfer_sales, v_installment_sales, v_total_sales, v_sales_count,
        v_cash_collections, v_card_collections, v_transfer_collections, v_total_collections, v_collections_count,
        v_total_expenses, v_expenses_count,
        v_expected_deposit, v_actual_deposit, v_actual_deposit - v_expected_deposit,
        CASE 
            WHEN (v_actual_deposit - v_expected_deposit) = 0 THEN 'reconciled'
            WHEN ABS(v_actual_deposit - v_expected_deposit) <= 1.00 THEN 'reconciled'
            ELSE 'discrepancy'
        END
    )
    ON CONFLICT (employee_id, store_id, work_date) DO UPDATE SET
        cash_sales = EXCLUDED.cash_sales,
        card_sales = EXCLUDED.card_sales,
        transfer_sales = EXCLUDED.transfer_sales,
        installment_sales = EXCLUDED.installment_sales,
        total_sales = EXCLUDED.total_sales,
        sales_count = EXCLUDED.sales_count,
        cash_collections = EXCLUDED.cash_collections,
        card_collections = EXCLUDED.card_collections,
        transfer_collections = EXCLUDED.transfer_collections,
        total_collections = EXCLUDED.total_collections,
        collections_count = EXCLUDED.collections_count,
        total_expenses = EXCLUDED.total_expenses,
        expenses_count = EXCLUDED.expenses_count,
        expected_deposit = EXCLUDED.expected_deposit,
        actual_deposit = EXCLUDED.actual_deposit,
        deposit_difference = EXCLUDED.deposit_difference,
        status = EXCLUDED.status,
        updated_at = NOW();
END;
$$;


ALTER FUNCTION "public"."calculate_employee_daily_summary"("p_employee_id" "uuid", "p_store_id" "uuid", "p_work_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."calculate_employee_payroll"("p_employee_id" "uuid", "p_period_start" "date", "p_period_end" "date") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
    v_employee RECORD;
    v_base_salary DECIMAL(12,2);
    v_commission DECIMAL(12,2) := 0;
    v_bonuses DECIMAL(12,2) := 0;
    v_deductions DECIMAL(12,2) := 0;
    v_gross DECIMAL(12,2);
    v_net DECIMAL(12,2);
    v_payroll_id UUID;
BEGIN
    SELECT * INTO v_employee FROM employees WHERE id = p_employee_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Employee not found'; END IF;

    v_base_salary := v_employee.base_salary;

    SELECT COALESCE(SUM(amount), 0) INTO v_bonuses
    FROM employee_bonuses
    WHERE employee_id = p_employee_id
        AND approval_status = 'approved'
        AND bonus_date BETWEEN p_period_start AND p_period_end;

    SELECT COALESCE(SUM(amount), 0) INTO v_deductions
    FROM employee_deductions
    WHERE employee_id = p_employee_id
        AND approval_status = 'approved'
        AND deduction_date BETWEEN p_period_start AND p_period_end;

    SELECT COALESCE(SUM(net_commission), 0) INTO v_commission
    FROM commission_calculations
    WHERE employee_id = p_employee_id
        AND status IN ('approved', 'paid');

    v_gross := v_base_salary + v_commission + v_bonuses;
    v_net := GREATEST(v_gross - v_deductions, 0);

    INSERT INTO payroll (employee_id, period_start, period_end, base_salary, commission_amount, bonus_amount, gross_pay, deduction_total, net_pay, status)
    VALUES (p_employee_id, p_period_start, p_period_end, v_base_salary, v_commission, v_bonuses, v_gross, v_deductions, v_net, 'calculated')
    ON CONFLICT (employee_id, period_start, period_end)
    DO UPDATE SET base_salary = EXCLUDED.base_salary, commission_amount = EXCLUDED.commission_amount, bonus_amount = EXCLUDED.bonus_amount, gross_pay = EXCLUDED.gross_pay, deduction_total = EXCLUDED.deduction_total, net_pay = EXCLUDED.net_pay, status = 'calculated', updated_at = NOW()
    RETURNING id INTO v_payroll_id;

    RETURN v_payroll_id;
END;
$$;


ALTER FUNCTION "public"."calculate_employee_payroll"("p_employee_id" "uuid", "p_period_start" "date", "p_period_end" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."calculate_financial_data"("p_store_id" "uuid", "p_date_from" "date", "p_date_to" "date") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
    v_result JSONB;
    
    -- Historical (before date_from)
    v_hist_sales DECIMAL(15,2) := 0;
    v_hist_inst_down DECIMAL(15,2) := 0;
    v_hist_collections DECIMAL(15,2) := 0;
    v_hist_expenses DECIMAL(15,2) := 0;
    v_hist_returns DECIMAL(15,2) := 0;
    v_hist_handovers DECIMAL(15,2) := 0;
    v_opening_balance DECIMAL(15,2) := 0;

    -- Current Period
    v_drawer_sales DECIMAL(15,2) := 0;
    v_bank_sales DECIMAL(15,2) := 0;
    
    v_inst_down_drawer DECIMAL(15,2) := 0;
    v_inst_down_bank DECIMAL(15,2) := 0;
    
    v_drawer_collections DECIMAL(15,2) := 0;
    v_bank_collections DECIMAL(15,2) := 0;
    
    v_expenses DECIMAL(15,2) := 0;
    v_returns DECIMAL(15,2) := 0;
    v_handovers DECIMAL(15,2) := 0;
BEGIN
    ---------------------------------------------------------
    -- 1. HISTORICAL DATA (Opening Balance calculation)
    -- All drawer (cash-like) transactions BEFORE p_date_from
    ---------------------------------------------------------

    -- 1.1 Historical Sales (cash-like, not installment)
    SELECT COALESCE(SUM(s.total_amount), 0) INTO v_hist_sales
    FROM sales s
    LEFT JOIN payment_methods pm ON LOWER(COALESCE(s.payment_method, 'cash')) = LOWER(pm.name)
    WHERE s.store_id = p_store_id 
      AND s.status = 'completed' 
      AND s.sale_type != 'installment'
      AND s.created_at < p_date_from::timestamp
      AND (pm.type = 'cash_like' OR (pm.type IS NULL AND LOWER(COALESCE(s.payment_method, 'cash')) IN ('cash', 'card', 'credit', 'debit', 'visa', 'mastercard', 'amex')));

    -- 1.2 Historical Installment Down Payments (cash-like)
    SELECT COALESCE(SUM(s.down_payment), 0) INTO v_hist_inst_down
    FROM sales s
    LEFT JOIN payment_methods pm ON LOWER(COALESCE(s.payment_method, 'cash')) = LOWER(pm.name)
    WHERE s.store_id = p_store_id 
      AND s.sale_type = 'installment'
      AND s.created_at < p_date_from::timestamp
      AND (pm.type = 'cash_like' OR (pm.type IS NULL AND LOWER(COALESCE(s.payment_method, 'cash')) IN ('cash', 'card', 'credit', 'debit', 'visa', 'mastercard', 'amex')));

    -- 1.3 Historical Collections (cash-like)
    SELECT COALESCE(SUM(ip.amount), 0) INTO v_hist_collections
    FROM installment_payments ip
    LEFT JOIN installments i ON ip.installment_id = i.id
    LEFT JOIN payment_methods pm ON LOWER(COALESCE(ip.payment_method, 'cash')) = LOWER(pm.name)
    WHERE COALESCE(ip.store_id, i.store_id) = p_store_id
      AND ip.payment_date < p_date_from::timestamp
      AND (pm.type = 'cash_like' OR (pm.type IS NULL AND LOWER(COALESCE(ip.payment_method, 'cash')) IN ('cash', 'card', 'credit', 'debit', 'visa', 'mastercard', 'amex')));

    -- 1.4 Historical Expenses (all approved)
    SELECT COALESCE(SUM(e.amount), 0) INTO v_hist_expenses
    FROM expenses e
    WHERE e.store_id = p_store_id
      AND e.expense_date < p_date_from::timestamp
      AND e.status = 'approved';

    -- 1.5 Historical Returns
    SELECT COALESCE(SUM(sr.total_amount), 0) INTO v_hist_returns
    FROM sales_returns sr
    WHERE sr.store_id = p_store_id
      AND sr.created_at < p_date_from::timestamp;

    -- 1.6 Historical Handovers (accepted)
    SELECT COALESCE(SUM(h.amount), 0) INTO v_hist_handovers
    FROM cash_handovers h
    WHERE h.store_id = p_store_id
      AND h.handover_date < p_date_from::timestamp
      AND h.status = 'accepted';

    -- Calculate Opening Balance
    v_opening_balance := v_hist_sales + v_hist_inst_down + v_hist_collections - v_hist_expenses - v_hist_returns - v_hist_handovers;


    ---------------------------------------------------------
    -- 2. CURRENT PERIOD DATA
    -- Transactions BETWEEN p_date_from AND p_date_to
    ---------------------------------------------------------

    -- 2.1 Sales (cash-like vs bank)
    SELECT 
        COALESCE(SUM(CASE WHEN pm.type = 'cash_like' OR (pm.type IS NULL AND LOWER(COALESCE(s.payment_method, 'cash')) IN ('cash', 'card', 'credit', 'debit', 'visa', 'mastercard', 'amex')) THEN s.total_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN pm.type = 'bank' OR (pm.type IS NULL AND LOWER(COALESCE(s.payment_method, 'cash')) NOT IN ('cash', 'card', 'credit', 'debit', 'visa', 'mastercard', 'amex')) THEN s.total_amount ELSE 0 END), 0)
    INTO v_drawer_sales, v_bank_sales
    FROM sales s
    LEFT JOIN payment_methods pm ON LOWER(COALESCE(s.payment_method, 'cash')) = LOWER(pm.name)
    WHERE s.store_id = p_store_id 
      AND s.status = 'completed' 
      AND s.sale_type != 'installment'
      AND s.created_at >= p_date_from::timestamp 
      AND s.created_at < (p_date_to + interval '1 day')::timestamp;

    -- 2.2 Installment Down Payments (cash-like vs bank)
    SELECT 
        COALESCE(SUM(CASE WHEN pm.type = 'cash_like' OR (pm.type IS NULL AND LOWER(COALESCE(s.payment_method, 'cash')) IN ('cash', 'card', 'credit', 'debit', 'visa', 'mastercard', 'amex')) THEN s.down_payment ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN pm.type = 'bank' OR (pm.type IS NULL AND LOWER(COALESCE(s.payment_method, 'cash')) NOT IN ('cash', 'card', 'credit', 'debit', 'visa', 'mastercard', 'amex')) THEN s.down_payment ELSE 0 END), 0)
    INTO v_inst_down_drawer, v_inst_down_bank
    FROM sales s
    LEFT JOIN payment_methods pm ON LOWER(COALESCE(s.payment_method, 'cash')) = LOWER(pm.name)
    WHERE s.store_id = p_store_id 
      AND s.sale_type = 'installment'
      AND s.created_at >= p_date_from::timestamp 
      AND s.created_at < (p_date_to + interval '1 day')::timestamp;

    -- 2.3 Collections (cash-like vs bank)
    SELECT 
        COALESCE(SUM(CASE WHEN pm.type = 'cash_like' OR (pm.type IS NULL AND LOWER(COALESCE(ip.payment_method, 'cash')) IN ('cash', 'card', 'credit', 'debit', 'visa', 'mastercard', 'amex')) THEN ip.amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN pm.type = 'bank' OR (pm.type IS NULL AND LOWER(COALESCE(ip.payment_method, 'cash')) NOT IN ('cash', 'card', 'credit', 'debit', 'visa', 'mastercard', 'amex')) THEN ip.amount ELSE 0 END), 0)
    INTO v_drawer_collections, v_bank_collections
    FROM installment_payments ip
    LEFT JOIN installments i ON ip.installment_id = i.id
    LEFT JOIN payment_methods pm ON LOWER(COALESCE(ip.payment_method, 'cash')) = LOWER(pm.name)
    WHERE COALESCE(ip.store_id, i.store_id) = p_store_id
      AND ip.payment_date >= p_date_from::timestamp AND ip.payment_date < (p_date_to + interval '1 day')::timestamp;

    -- 2.4 Expenses (all approved)
    SELECT COALESCE(SUM(e.amount), 0) INTO v_expenses
    FROM expenses e
    WHERE e.store_id = p_store_id
      AND e.expense_date >= p_date_from::timestamp AND e.expense_date < (p_date_to + interval '1 day')::timestamp
      AND e.status = 'approved';

    -- 2.5 Returns
    SELECT COALESCE(SUM(sr.total_amount), 0) INTO v_returns
    FROM sales_returns sr
    WHERE sr.store_id = p_store_id
      AND sr.created_at >= p_date_from::timestamp AND sr.created_at < (p_date_to + interval '1 day')::timestamp;

    -- 2.6 Handovers (accepted)
    SELECT COALESCE(SUM(h.amount), 0) INTO v_handovers
    FROM cash_handovers h
    WHERE h.store_id = p_store_id
      AND h.handover_date >= p_date_from::timestamp AND h.handover_date < (p_date_to + interval '1 day')::timestamp
      AND h.status = 'accepted';

    ---------------------------------------------------------
    -- 3. RETURN DATA AS JSON
    ---------------------------------------------------------
    v_result := jsonb_build_object(
        'total_cash_sales', v_drawer_sales,
        'total_transfer_sales', v_bank_sales,
        'total_card_sales', 0,
        'total_installdown_payments', v_inst_down_drawer + v_inst_down_bank,
        'total_collections', v_drawer_collections + v_bank_collections,
        'total_expenses', v_expenses,
        'total_returns', v_returns,
        'total_handed_over', v_handovers,
        'opening_balance', v_opening_balance,
        'drawer_total', v_drawer_sales + v_inst_down_drawer + v_drawer_collections,
        'bank_total', v_bank_sales + v_inst_down_bank + v_bank_collections,
        'drawer_collections', v_drawer_collections,
        'bank_collections', v_bank_collections,
        'inst_down_drawer', v_inst_down_drawer,
        'inst_down_bank', v_inst_down_bank
    );

    RETURN v_result;
END;
$$;


ALTER FUNCTION "public"."calculate_financial_data"("p_store_id" "uuid", "p_date_from" "date", "p_date_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."check_license_status"("p_license_key" "text", "p_device_fingerprint" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
    'feature_flags', v_license.feature_flags
  );
END;
$$;


ALTER FUNCTION "public"."check_license_status"("p_license_key" "text", "p_device_fingerprint" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."check_low_stock"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_product RECORD;
    v_notification_exists BOOLEAN;
    v_threshold INTEGER;
BEGIN
    -- Get the threshold from product
    SELECT min_stock_alert INTO v_threshold FROM products WHERE id = NEW.product_id;
    IF v_threshold IS NULL THEN
        v_threshold := 5;
    END IF;

    -- Check if notification already exists for this product/store combination
    SELECT EXISTS (
        SELECT 1 FROM stock_notifications 
        WHERE product_id = NEW.product_id 
        AND store_id = NEW.store_id 
        AND notification_type = CASE 
            WHEN NEW.stock_quantity <= 0 THEN 'out_of_stock'
            ELSE 'low_stock'
        END
        AND is_resolved = false
    ) INTO v_notification_exists;

    -- Create notification if stock is low and no active notification exists
    IF NEW.stock_quantity <= v_threshold AND NOT v_notification_exists THEN
        INSERT INTO stock_notifications (
            product_id, store_id, notification_type, title, message,
            quantity_before, quantity_after, threshold_level
        )
        SELECT 
            NEW.product_id,
            NEW.store_id,
            CASE WHEN NEW.stock_quantity <= 0 THEN 'out_of_stock' ELSE 'low_stock' END,
            CASE 
                WHEN NEW.stock_quantity <= 0 THEN 'Out of Stock Alert'
                ELSE 'Low Stock Alert'
            END,
            CASE 
                WHEN NEW.stock_quantity <= 0 THEN 
                    CONCAT(p.name, ' is now OUT OF STOCK at store ', s.name_en)
                ELSE 
                    CONCAT(p.name, ' has low stock (', NEW.stock_quantity, ') at store ', s.name_en, '. Minimum threshold: ', v_threshold)
            END,
            COALESCE(OLD.stock_quantity, 0),
            NEW.stock_quantity,
            v_threshold
        FROM products p, stores s
        WHERE p.id = NEW.product_id AND s.id = NEW.store_id;
    END IF;

    RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."check_low_stock"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_database_backup"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
v_backup JSONB := '{}'::jsonb;
v_table_names TEXT[];
v_table_name TEXT;
v_data JSONB;
BEGIN
SELECT array_agg(table_name::TEXT)
INTO v_table_names
FROM information_schema.tables
WHERE table_schema = 'public'
AND table_type = 'BASE TABLE';

FOREACH v_table_name IN ARRAY v_table_names
LOOP
BEGIN
EXECUTE format('SELECT COALESCE(jsonb_agg(row_to_json(t)), ''[]''::jsonb) FROM %I t', v_table_name)
INTO v_data;
v_backup := jsonb_insert(v_backup, ARRAY[v_table_name], COALESCE(v_data, '[]'::jsonb));
EXCEPTION WHEN OTHERS THEN
RAISE NOTICE 'Skipping table %: %', v_table_name, SQLERRM;
END;
END LOOP;

RETURN jsonb_build_object(
'success', true,
'backup_data', v_backup,
'created_at', NOW()::text,
'version', '1.0'
);
EXCEPTION WHEN OTHERS THEN
RETURN jsonb_build_object(
'success', false,
'error', SQLERRM
);
END;
$$;


ALTER FUNCTION "public"."create_database_backup"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_journal_entry"("p_entry_date" "date", "p_description" "text", "p_reference_number" character varying, "p_branch_id" "uuid", "p_created_by" "uuid", "p_items" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_journal_entry_id UUID;
    v_total_debit DECIMAL(15,2) := 0;
    v_total_credit DECIMAL(15,2) := 0;
    v_fiscal_year_id UUID;
    v_period_id UUID;
    v_entry_number VARCHAR(50);
    v_item JSONB;
BEGIN
    -- Get active fiscal year
    SELECT id INTO v_fiscal_year_id 
    FROM fiscal_years 
    WHERE p_entry_date BETWEEN start_date AND end_date 
    AND is_active = true 
    LIMIT 1;
    
    IF v_fiscal_year_id IS NULL THEN
        -- Create fiscal year if not exists
        INSERT INTO fiscal_years (year, start_date, end_date, is_active)
        VALUES (EXTRACT(YEAR FROM p_entry_date), 
                DATE_TRUNC('year', p_entry_date),
                DATE_TRUNC('year', p_entry_date) + INTERVAL '1 year' - INTERVAL '1 day',
                true)
        RETURNING id INTO v_fiscal_year_id;
        
        -- Create default periods
        FOR i IN 1..12 LOOP
            INSERT INTO accounting_periods (fiscal_year_id, period_name, period_number, start_date, end_date)
            VALUES (v_fiscal_year_id, 
                    TO_CHAR(DATE_TRUNC('month', p_entry_date) + (i-1) * INTERVAL '1 month', 'Month'),
                    i,
                    DATE_TRUNC('month', p_entry_date) + (i-1) * INTERVAL '1 month',
                    DATE_TRUNC('month', p_entry_date) + i * INTERVAL '1 month' - INTERVAL '1 day'
            );
        END LOOP;
    END IF;
    
    -- Get period
    SELECT id INTO v_period_id 
    FROM accounting_periods 
    WHERE fiscal_year_id = v_fiscal_year_id 
    AND p_entry_date BETWEEN start_date AND end_date 
    LIMIT 1;
    
    -- Generate entry number
    v_entry_number := generate_journal_entry_number(p_branch_id);
    
    -- Create journal entry
    INSERT INTO journal_entries (
        entry_number, entry_date, description, reference_number,
        fiscal_year_id, period_id, branch_id, created_by, status,
        total_debit, total_credit
    ) VALUES (
        v_entry_number, p_entry_date, p_description, p_reference_number,
        v_fiscal_year_id, v_period_id, p_branch_id, p_created_by, 'posted',
        0, 0
    ) RETURNING id INTO v_journal_entry_id;
    
    -- Process line items
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
        v_total_debit := v_total_debit + COALESCE((v_item->>'debit_amount')::decimal, 0);
        v_total_credit := v_total_credit + COALESCE((v_item->>'credit_amount')::decimal, 0);
        
        INSERT INTO journal_entry_lines (
            journal_entry_id, account_id, debit_amount, credit_amount,
            description, reference_id, reference_type, line_number
        ) VALUES (
            v_journal_entry_id,
            (v_item->>'account_id')::uuid,
            COALESCE((v_item->>'debit_amount')::decimal, 0),
            COALESCE((v_item->>'credit_amount')::decimal, 0),
            v_item->>'description',
            (v_item->>'reference_id')::uuid,
            v_item->>'reference_type',
            (v_item->>'line_number')::integer
        );
    END LOOP;
    
    -- Validate debit = credit
    IF v_total_debit != v_total_credit THEN
        RAISE EXCEPTION 'Debit (%) must equal Credit (%)', v_total_debit, v_total_credit;
    END IF;
    
    -- Update totals
    UPDATE journal_entries 
    SET total_debit = v_total_debit, total_credit = v_total_credit
    WHERE id = v_journal_entry_id;
    
    -- Update account balances
    PERFORM update_account_balances(v_journal_entry_id);
    
    -- Log to audit
    PERFORM log_audit(
        'journal_entries', v_journal_entry_id, 'create',
        NULL, to_jsonb(ROW(v_entry_number, p_description, v_total_debit, v_total_credit)),
        p_created_by, 'Journal entry created'
    );
    
    RETURN v_journal_entry_id;
END;
$$;


ALTER FUNCTION "public"."create_journal_entry"("p_entry_date" "date", "p_description" "text", "p_reference_number" character varying, "p_branch_id" "uuid", "p_created_by" "uuid", "p_items" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_purchase_notification"("p_type" character varying, "p_title" character varying, "p_message" "text", "p_reference_id" character varying, "p_reference_type" character varying, "p_store_id" character varying) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
BEGIN
    INSERT INTO purchase_notifications (
        notification_type, title, message, reference_id, reference_type, recipient_store_id
    ) VALUES (
        p_type, p_title, p_message, p_reference_id, p_reference_type, p_store_id
    );
END;
$$;


ALTER FUNCTION "public"."create_purchase_notification"("p_type" character varying, "p_title" character varying, "p_message" "text", "p_reference_id" character varying, "p_reference_type" character varying, "p_store_id" character varying) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_reconciliation"("p_branch_id" "uuid", "p_reconciliation_date" "date", "p_cashier_id" "uuid", "p_system_cash_sales" numeric, "p_system_card_sales" numeric, "p_system_transfer_sales" numeric, "p_system_wallet_sales" numeric, "p_actual_cash_remitted" numeric, "p_actual_card_remitted" numeric, "p_actual_transfer_remitted" numeric, "p_actual_wallet_remitted" numeric, "p_notes" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_record_id UUID;
    v_system_total DECIMAL;
    v_actual_total DECIMAL;
    v_total_difference DECIMAL;
    v_difference_percentage DECIMAL;
    v_status VARCHAR;
BEGIN
    -- Calculate totals
    v_system_total := COALESCE(p_system_cash_sales, 0) + 
                      COALESCE(p_system_card_sales, 0) + 
                      COALESCE(p_system_transfer_sales, 0) + 
                      COALESCE(p_system_wallet_sales, 0);
    
    v_actual_total := COALESCE(p_actual_cash_remitted, 0) + 
                      COALESCE(p_actual_card_remitted, 0) + 
                      COALESCE(p_actual_transfer_remitted, 0) + 
                      COALESCE(p_actual_wallet_remitted, 0);
    
    v_total_difference := v_actual_total - v_system_total;
    
    -- Calculate percentage
    IF v_system_total > 0 THEN
        v_difference_percentage := (v_total_difference / v_system_total) * 100;
    ELSE
        v_difference_percentage := 0;
    END IF;
    
    -- Determine status
    IF v_total_difference = 0 THEN
        v_status := 'reconciled';
    ELSIF ABS(v_difference_percentage) <= 0.01 THEN
        v_status := 'reconciled';
    ELSE
        v_status := 'discrepancy';
    END IF;
    
    -- Insert record
    INSERT INTO reconciliation_records (
        branch_id,
        reconciliation_date,
        cashier_id,
        prepared_by,
        prepared_at,
        
        system_cash_sales,
        system_card_sales,
        system_transfer_sales,
        system_wallet_sales,
        system_total_collected,
        
        actual_cash_remitted,
        actual_card_remitted,
        actual_transfer_remitted,
        actual_wallet_remitted,
        actual_total_remitted,
        
        cash_difference,
        card_difference,
        transfer_difference,
        wallet_difference,
        total_difference,
        difference_percentage,
        
        status,
        notes
    ) VALUES (
        p_branch_id,
        p_reconciliation_date,
        p_cashier_id,
        p_cashier_id,
        NOW(),
        
        p_system_cash_sales,
        p_system_card_sales,
        p_system_transfer_sales,
        p_system_wallet_sales,
        v_system_total,
        
        p_actual_cash_remitted,
        p_actual_card_remitted,
        p_actual_transfer_remitted,
        p_actual_wallet_remitted,
        v_actual_total,
        
        COALESCE(p_actual_cash_remitted, 0) - COALESCE(p_system_cash_sales, 0),
        COALESCE(p_actual_card_remitted, 0) - COALESCE(p_system_card_sales, 0),
        COALESCE(p_actual_transfer_remitted, 0) - COALESCE(p_system_transfer_sales, 0),
        COALESCE(p_actual_wallet_remitted, 0) - COALESCE(p_system_wallet_sales, 0),
        v_total_difference,
        v_difference_percentage,
        
        v_status,
        p_notes
    )
    ON CONFLICT (branch_id, reconciliation_date) 
    DO UPDATE SET
        system_cash_sales = EXCLUDED.system_cash_sales,
        system_card_sales = EXCLUDED.system_card_sales,
        system_transfer_sales = EXCLUDED.system_transfer_sales,
        system_wallet_sales = EXCLUDED.system_wallet_sales,
        system_total_collected = EXCLUDED.system_total_collected,
        actual_cash_remitted = EXCLUDED.actual_cash_remitted,
        actual_card_remitted = EXCLUDED.actual_card_remitted,
        actual_transfer_remitted = EXCLUDED.actual_transfer_remitted,
        actual_wallet_remitted = EXCLUDED.actual_wallet_remitted,
        actual_total_remitted = EXCLUDED.actual_total_remitted,
        cash_difference = EXCLUDED.cash_difference,
        card_difference = EXCLUDED.card_difference,
        transfer_difference = EXCLUDED.transfer_difference,
        wallet_difference = EXCLUDED.wallet_difference,
        total_difference = EXCLUDED.total_difference,
        difference_percentage = EXCLUDED.difference_percentage,
        status = EXCLUDED.status,
        notes = EXCLUDED.notes,
        updated_at = NOW()
    RETURNING id INTO v_record_id;
    
    RETURN v_record_id;
END;
$$;


ALTER FUNCTION "public"."create_reconciliation"("p_branch_id" "uuid", "p_reconciliation_date" "date", "p_cashier_id" "uuid", "p_system_cash_sales" numeric, "p_system_card_sales" numeric, "p_system_transfer_sales" numeric, "p_system_wallet_sales" numeric, "p_actual_cash_remitted" numeric, "p_actual_card_remitted" numeric, "p_actual_transfer_remitted" numeric, "p_actual_wallet_remitted" numeric, "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_sale"("p_sale_type" "text", "p_total_amount" numeric, "p_down_payment" numeric DEFAULT 0, "p_customer_id" "uuid" DEFAULT NULL::"uuid", "p_customer_name" "text" DEFAULT NULL::"text", "p_months" integer DEFAULT 1, "p_store_id" "uuid" DEFAULT NULL::"uuid", "p_items" "jsonb" DEFAULT '[]'::"jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
    v_sale_id UUID;
    v_item JSONB;
    v_product_id UUID;
    v_qty INTEGER;
    v_price NUMERIC;
    v_subtotal NUMERIC;
    v_product_name TEXT;
    v_remaining NUMERIC;
    v_monthly_payment NUMERIC;
    v_next_date DATE;
BEGIN
    -- Insert sale record
    INSERT INTO sales (customer_id, customer_name, sale_type, total_amount, down_payment, store_id, paid_amount, remaining_amount)
    VALUES (p_customer_id, p_customer_name, p_sale_type, p_total_amount, p_down_payment, p_store_id, p_down_payment, p_total_amount - p_down_payment)
    RETURNING id INTO v_sale_id;

    -- Insert sales items and update stock
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_product_id := (v_item->>'product_id')::UUID;
        v_qty := (v_item->>'qty')::INTEGER;
        v_price := (v_item->>'price')::NUMERIC;
        v_subtotal := (v_item->>'subtotal')::NUMERIC;
        v_product_name := v_item->>'product_name';

        -- Insert sales item
        INSERT INTO sales_items (sale_id, product_id, product_name, quantity, unit_price, total_price, store_id)
        VALUES (v_sale_id, v_product_id, v_product_name, v_qty, v_price, v_subtotal, p_store_id);

        -- Deduct stock from product_stores if store_id provided
        IF p_store_id IS NOT NULL THEN
            UPDATE product_stock
            SET stock_quantity = stock_quantity - v_qty
            WHERE product_id = v_product_id
              AND store_id = p_store_id
              AND stock_quantity >= v_qty;
        ELSE
            -- Fallback to products table
            UPDATE products 
            SET stock_quantity = stock_quantity - v_qty
            WHERE id = v_product_id;
        END IF;
    END LOOP;

    -- If installment, create installment record WITH end_date
    IF p_sale_type = 'installment' AND p_months > 0 THEN
        v_remaining := p_total_amount - p_down_payment;
        v_monthly_payment := v_remaining / p_months;
        v_next_date := CURRENT_DATE + INTERVAL '1 month';

        INSERT INTO installments (sale_id, customer_id, customer_name, months, monthly_payment, total_amount, remaining_amount, next_payment_date, end_date)
        VALUES (v_sale_id, p_customer_id, p_customer_name, p_months, v_monthly_payment, p_total_amount, v_remaining, v_next_date, v_next_date + ((p_months - 1) * INTERVAL '1 month'));
    END IF;

    RETURN v_sale_id;
END;
$$;


ALTER FUNCTION "public"."create_sale"("p_sale_type" "text", "p_total_amount" numeric, "p_down_payment" numeric, "p_customer_id" "uuid", "p_customer_name" "text", "p_months" integer, "p_store_id" "uuid", "p_items" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_stock_count_session"("p_store_id" "uuid", "p_notes" "text" DEFAULT NULL::"text", "p_counted_by" "uuid" DEFAULT NULL::"uuid") RETURNS "uuid"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_session_id UUID;
    v_session_number VARCHAR(50);
BEGIN
    -- Generate session number
    v_session_number := 'SC-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || LPAD(FLOOR(RANDOM() * 10000)::TEXT, 4, '0');
    
    -- Create session
    INSERT INTO stock_count_sessions (session_number, store_id, notes, counted_by, status)
    VALUES (v_session_number, p_store_id, p_notes, p_counted_by, 'draft')
    RETURNING id INTO v_session_id;
    
    -- Auto-populate with current system stock
    INSERT INTO stock_count_entries (session_id, product_id, system_quantity, counted_quantity, is_counted)
    SELECT 
        v_session_id,
        ps.product_id,
        ps.stock_quantity,
        NULL,  -- Leave blank for physical counting
        FALSE
    FROM product_stock ps
    WHERE ps.store_id = p_store_id;
    
    RETURN v_session_id;
END;
$$;


ALTER FUNCTION "public"."create_stock_count_session"("p_store_id" "uuid", "p_notes" "text", "p_counted_by" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."decrement_stock"("p_product_id" "uuid", "p_store_id" "uuid", "p_quantity" integer) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
BEGIN
    UPDATE products
    SET stock_quantity = stock_quantity - p_quantity
    WHERE id = p_product_id AND stock_quantity >= p_quantity;
END;
$$;


ALTER FUNCTION "public"."decrement_stock"("p_product_id" "uuid", "p_store_id" "uuid", "p_quantity" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."execute_stock_adjustment"("p_product_id" "uuid", "p_store_id" "uuid", "p_adjustment_type" character varying, "p_quantity" integer, "p_reason" "text", "p_reference" character varying, "p_created_by" "uuid" DEFAULT NULL::"uuid") RETURNS "uuid"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_current_stock INTEGER;
    v_new_stock INTEGER;
    v_adjustment_id UUID;
    v_adjustment_number VARCHAR(50);
BEGIN
    -- Get current stock
    SELECT stock_quantity INTO v_current_stock 
    FROM product_stock 
    WHERE product_id = p_product_id AND store_id = p_store_id;

    IF v_current_stock IS NULL THEN
        v_current_stock := 0;
    END IF;

    -- Calculate new stock based on adjustment type
    CASE p_adjustment_type
        WHEN 'increase' THEN
            v_new_stock := v_current_stock + p_quantity;
        WHEN 'decrease' THEN
            v_new_stock := v_current_stock - p_quantity;
            IF v_new_stock < 0 THEN
                RAISE EXCEPTION 'Cannot decrease stock below 0. Current: %, Requested decrease: %', 
                    v_current_stock, p_quantity;
            END IF;
        WHEN 'set' THEN
            v_new_stock := p_quantity;
        ELSE
            RAISE EXCEPTION 'Invalid adjustment type: %', p_adjustment_type;
    END CASE;

    -- Generate adjustment number
    v_adjustment_number := generate_adjustment_number();

    -- Update stock
    UPDATE product_stock 
    SET stock_quantity = v_new_stock, updated_at = NOW()
    WHERE product_id = p_product_id AND store_id = p_store_id;

    -- If no record exists, insert
    IF NOT FOUND THEN
        INSERT INTO product_stock (product_id, store_id, stock_quantity)
        VALUES (p_product_id, p_store_id, v_new_stock);
    END IF;

    -- Record adjustment
    INSERT INTO stock_adjustments (
        adjustment_number, product_id, store_id, adjustment_type,
        quantity_before, quantity_after, adjustment_quantity,
        reason, reference_number, created_by
    ) VALUES (
        v_adjustment_number, p_product_id, p_store_id, p_adjustment_type,
        v_current_stock, v_new_stock, 
        CASE p_adjustment_type WHEN 'set' THEN (v_new_stock - v_current_stock) ELSE p_quantity END,
        p_reason, p_reference, p_created_by
    )
    RETURNING id INTO v_adjustment_id;

    -- Record transaction
    INSERT INTO stock_transactions (
        product_id, store_id, transaction_type, quantity,
        previous_quantity, new_quantity, notes
    ) VALUES (
        p_product_id, p_store_id, 'adjustment', 
        CASE p_adjustment_type WHEN 'set' THEN (v_new_stock - v_current_stock) ELSE p_quantity END,
        v_current_stock, v_new_stock,
        CONCAT('Manual adjustment - ', p_adjustment_type, '. Reason: ', COALESCE(p_reason, 'N/A'))
    );

    -- Create notification for the adjustment
    INSERT INTO stock_notifications (
        product_id, store_id, notification_type, title, message,
        quantity_before, quantity_after
    ) VALUES (
        p_product_id, p_store_id, 'manual_adjustment',
        CONCAT('Stock Adjusted - ', UPPER(p_adjustment_type)),
        CONCAT('Stock adjusted from ', v_current_stock, ' to ', v_new_stock, '. Reason: ', COALESCE(p_reason, 'N/A')),
        v_current_stock, v_new_stock
    );

    RETURN v_adjustment_id;
END;
$$;


ALTER FUNCTION "public"."execute_stock_adjustment"("p_product_id" "uuid", "p_store_id" "uuid", "p_adjustment_type" character varying, "p_quantity" integer, "p_reason" "text", "p_reference" character varying, "p_created_by" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."execute_stock_transfer"("p_transfer_id" "uuid", "p_completed_by" "uuid" DEFAULT NULL::"uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_transfer RECORD;
    v_item RECORD;
    v_from_stock INTEGER;
    v_to_stock INTEGER;
    v_from_quantity_before INTEGER;
    v_to_quantity_before INTEGER;
BEGIN
    -- Get transfer details
    SELECT * INTO v_transfer FROM stock_transfers WHERE id = p_transfer_id;
    
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Transfer not found';
    END IF;

    IF v_transfer.status != 'pending' AND v_transfer.status != 'in_transit' THEN
        RAISE EXCEPTION 'Transfer cannot be completed. Current status: %', v_transfer.status;
    END IF;

    -- Process each item
    FOR v_item IN SELECT * FROM stock_transfer_items WHERE transfer_id = p_transfer_id LOOP
        -- Get current stock from source store
        SELECT stock_quantity INTO v_from_quantity_before 
        FROM product_stock 
        WHERE product_id = v_item.product_id AND store_id = v_transfer.from_store_id;
        
        IF v_from_quantity_before IS NULL OR v_from_quantity_before < v_item.quantity THEN
            RAISE EXCEPTION 'Insufficient stock for product %. Available: %, Required: %', 
                v_item.product_id, COALESCE(v_from_quantity_before, 0), v_item.quantity;
        END IF;

        -- Get current stock at destination store
        SELECT stock_quantity INTO v_to_quantity_before 
        FROM product_stock 
        WHERE product_id = v_item.product_id AND store_id = v_transfer.to_store_id;

        -- Deduct from source store
        UPDATE product_stock 
        SET stock_quantity = stock_quantity - v_item.quantity, updated_at = NOW()
        WHERE product_id = v_item.product_id AND store_id = v_transfer.from_store_id;

        -- Add to destination store
        UPDATE product_stock 
        SET stock_quantity = COALESCE(stock_quantity, 0) + v_item.quantity, updated_at = NOW()
        WHERE product_id = v_item.product_id AND store_id = v_transfer.to_store_id;

        -- Record transactions for both stores
        -- Outgoing from source
        INSERT INTO stock_transactions (
            product_id, store_id, transaction_type, quantity,
            previous_quantity, new_quantity, notes
        ) VALUES (
            v_item.product_id, v_transfer.from_store_id, 'transfer_out', v_item.quantity,
            v_from_quantity_before, v_from_quantity_before - v_item.quantity,
            CONCAT('Transfer #', v_transfer.transfer_number, ' to ', 
                (SELECT name_en FROM stores WHERE id = v_transfer.to_store_id))
        );

        -- Incoming to destination
        INSERT INTO stock_transactions (
            product_id, store_id, transaction_type, quantity,
            previous_quantity, new_quantity, notes
        ) VALUES (
            v_item.product_id, v_transfer.to_store_id, 'transfer_in', v_item.quantity,
            COALESCE(v_to_quantity_before, 0), COALESCE(v_to_quantity_before, 0) + v_item.quantity,
            CONCAT('Transfer #', v_transfer.transfer_number, ' from ', 
                (SELECT name_en FROM stores WHERE id = v_transfer.from_store_id))
        );

        -- Create notification
        INSERT INTO stock_notifications (
            product_id, store_id, notification_type, title, message,
            quantity_before, quantity_after
        ) VALUES (
            v_item.product_id, v_transfer.to_store_id, 'stock_transfer',
            'Stock Received via Transfer',
            CONCAT('Received ', v_item.quantity, ' units from ', 
                (SELECT name_en FROM stores WHERE id = v_transfer.from_store_id),
                ' via Transfer #', v_transfer.transfer_number),
            COALESCE(v_to_quantity_before, 0),
            COALESCE(v_to_quantity_before, 0) + v_item.quantity
        );
    END LOOP;

    -- Update transfer status
    UPDATE stock_transfers 
    SET status = 'completed', completed_at = NOW()
    WHERE id = p_transfer_id;
END;
$$;


ALTER FUNCTION "public"."execute_stock_transfer"("p_transfer_id" "uuid", "p_completed_by" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."export_table_data"("p_table_name" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
v_result JSONB;
BEGIN
EXECUTE format('SELECT jsonb_agg(row_to_json(t)) FROM %I t', p_table_name)
INTO v_result;
RETURN jsonb_build_object(
'success', true,
'table_name', p_table_name,
'data', COALESCE(v_result, '[]'::jsonb),
'exported_at', NOW()::text
);
EXCEPTION WHEN OTHERS THEN
RETURN jsonb_build_object(
'success', false,
'error', SQLERRM,
'table_name', p_table_name
);
END;
$$;


ALTER FUNCTION "public"."export_table_data"("p_table_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."generate_adjustment_number"() RETURNS character varying
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    new_number VARCHAR;
    seq_num INTEGER;
BEGIN
    seq_num := nextval('stock_adjustments_seq');
    new_number := 'ADJ-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || LPAD(seq_num::TEXT, 4, '0');
    RETURN new_number;
END;
$$;


ALTER FUNCTION "public"."generate_adjustment_number"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."generate_invoice_from_sequence"("p_store_id" "uuid" DEFAULT NULL::"uuid", "p_sale_type" "text" DEFAULT 'cash'::"text") RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $_$
DECLARE
    v_seq_name TEXT;
    v_next_val BIGINT;
    v_prefix TEXT;
BEGIN
    IF p_sale_type = 'cash' THEN
        v_seq_name := 'store_cash_invoice_seq';
        v_prefix := COALESCE(
            (SELECT cash_prefix FROM stores WHERE id = p_store_id),
            'C'
        ) || TO_CHAR(CURRENT_DATE, 'DDMMYYYY');
    ELSE
        v_seq_name := 'store_laybuy_invoice_seq';
        v_prefix := COALESCE(
            (SELECT laypay_prefix FROM stores WHERE id = p_store_id),
            'N'
        );
    END IF;

    -- Get next value from sequence
    EXECUTE 'SELECT nextval($1)' INTO v_next_val USING v_seq_name;

    IF p_sale_type = 'cash' THEN
        RETURN v_prefix || LPAD(v_next_val::TEXT, 4, '0');
    ELSE
        RETURN v_prefix || LPAD(v_next_val::TEXT, 5, '0');
    END IF;
END;
$_$;


ALTER FUNCTION "public"."generate_invoice_from_sequence"("p_store_id" "uuid", "p_sale_type" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."generate_journal_entry_number"("p_branch_id" "uuid") RETURNS character varying
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    new_number VARCHAR;
    seq_num INTEGER;
    branch_prefix VARCHAR(10);
BEGIN
    -- Get branch prefix from store
    SELECT UPPER(LEFT(name_en, 3)) INTO branch_prefix 
    FROM stores WHERE id = p_branch_id LIMIT 1;
    
    IF branch_prefix IS NULL OR branch_prefix = '' THEN
        branch_prefix := 'GEN';
    END IF;
    
    -- Get next sequence number
    seq_num := nextval('journal_entries_seq');
    
    -- Format: BR-YYYYMMDD-XXXX
    new_number := branch_prefix || '-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || LPAD(seq_num::TEXT, 4, '0');
    RETURN new_number;
END;
$$;


ALTER FUNCTION "public"."generate_journal_entry_number"("p_branch_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."generate_product_id"() RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $_$
DECLARE
    v_next_num INTEGER;
    v_max_num TEXT;
BEGIN
    SELECT MAX(id::integer) INTO v_max_num FROM products WHERE id ~ '^[0-9]+$';
    v_next_num := COALESCE(v_max_num::integer, 0) + 1;
    RETURN v_next_num::TEXT;
EXCEPTION WHEN OTHERS THEN
    RETURN 'P' || EXTRACT(MILLISECONDS FROM NOW())::TEXT;
END;
$_$;


ALTER FUNCTION "public"."generate_product_id"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."generate_sale_invoice_number"() RETURNS character varying
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    new_number VARCHAR;
    seq_num INTEGER;
BEGIN
    seq_num := nextval('sales_seq');
    new_number := 'INV-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || LPAD(seq_num::TEXT, 4, '0');
    RETURN new_number;
END;
$$;


ALTER FUNCTION "public"."generate_sale_invoice_number"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."generate_sale_invoice_number_trigger"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_cash_prefix VARCHAR;
    v_date_str VARCHAR;
    v_seq_val INTEGER;
    v_seq_name VARCHAR;
BEGIN
    SELECT COALESCE(cash_prefix, 'CSH') INTO v_cash_prefix FROM stores WHERE id = NEW.store_id;
    v_cash_prefix := COALESCE(v_cash_prefix, 'CSH');
    v_date_str := TO_CHAR(NOW() AT TIME ZONE 'Africa/Windhoek', 'DDMMYYYY');

    IF NEW.sale_type = 'installment' THEN
        v_seq_name := 'seq_' || REPLACE(COALESCE(NEW.store_id::text, 'default'), '-', '_') || '_installment';
        EXECUTE format('CREATE SEQUENCE IF NOT EXISTS %I', v_seq_name);
        EXECUTE format('SELECT nextval(%L)', v_seq_name) INTO v_seq_val;
        NEW.invoice_number := v_cash_prefix || LPAD(v_seq_val::TEXT, 5, '0');
    ELSE
        v_seq_name := 'seq_' || REPLACE(COALESCE(NEW.store_id::text, 'default'), '-', '_') || '_cash_' || v_date_str;
        EXECUTE format('DROP SEQUENCE IF EXISTS %I', v_seq_name);
        EXECUTE format('CREATE SEQUENCE %I', v_seq_name);
        EXECUTE format('SELECT nextval(%L)', v_seq_name) INTO v_seq_val;
        NEW.invoice_number := v_cash_prefix || v_date_str || LPAD(v_seq_val::TEXT, 4, '0');
    END IF;
    RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."generate_sale_invoice_number_trigger"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."generate_stock_count_number"() RETURNS character varying
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    new_number VARCHAR;
    seq_num INTEGER;
BEGIN
    seq_num := nextval('stock_transfers_seq');
    new_number := 'SC-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || LPAD(seq_num::TEXT, 4, '0');
    RETURN new_number;
END;
$$;


ALTER FUNCTION "public"."generate_stock_count_number"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."generate_store_invoice_number"("p_store_id" "uuid", "p_sale_type" "text") RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
    v_prefix TEXT;
    v_counter INTEGER;
    v_date_str TEXT;
    v_result TEXT;
    v_next_val BIGINT;
BEGIN
    -- Get store-specific prefix
    IF p_store_id IS NOT NULL THEN
        SELECT COALESCE(cash_prefix, 'C'), COALESCE(laypay_prefix, 'N')
        INTO v_prefix, v_date_str  -- reusing v_date_str var temporarily
        FROM stores WHERE id = p_store_id;

        -- For cash sales, use date-based counter (resets daily)
        IF p_sale_type = 'cash' THEN
            v_prefix := COALESCE(v_prefix, 'C');
            v_date_str := TO_CHAR(CURRENT_DATE, 'DDMMYYYY');

            -- Get or initialize the counter for today
            SELECT COALESCE(cash_daily_counter, 1) INTO v_counter
            FROM stores WHERE id = p_store_id;

            -- Build invoice number
            v_result := v_prefix || v_date_str || LPAD(v_counter::TEXT, 4, '0');

            -- Increment counter
            UPDATE stores SET
                cash_daily_counter = COALESCE(cash_daily_counter, 1) + 1,
                last_cash_date = CURRENT_DATE
            WHERE id = p_store_id;

        -- For installment/laybuy sales, use continuous counter
        ELSE
            v_prefix := COALESCE(v_date_str, 'N');  -- v_date_str actually holds laypay_prefix here
            v_result := v_prefix || LPAD((COALESCE(laybuy_counter, 1))::TEXT, 5, '0');

            -- Increment counter
            UPDATE stores SET laybuy_counter = COALESCE(laybuy_counter, 1) + 1
            WHERE id = p_store_id;
        END IF;
    ELSE
        -- No store specified, use defaults
        IF p_sale_type = 'cash' THEN
            v_result := 'C' || TO_CHAR(CURRENT_DATE, 'DDMMYYYY') || '0001';
        ELSE
            v_result := 'N' || '00001';
        END IF;
    END IF;

    RETURN v_result;
END;
$$;


ALTER FUNCTION "public"."generate_store_invoice_number"("p_store_id" "uuid", "p_sale_type" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."generate_transfer_number"() RETURNS character varying
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    new_number VARCHAR;
    seq_num INTEGER;
BEGIN
    seq_num := nextval('stock_transfers_seq');
    new_number := 'TRF-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || LPAD(seq_num::TEXT, 4, '0');
    RETURN new_number;
END;
$$;


ALTER FUNCTION "public"."generate_transfer_number"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_all_tables"() RETURNS TABLE("table_name" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
BEGIN
    RETURN QUERY
    SELECT t.table_name::TEXT
    FROM information_schema.tables t
    WHERE t.table_schema = 'public'
    AND t.table_type = 'BASE TABLE'
    AND t.table_name NOT LIKE 'pg_%'
    AND t.table_name NOT LIKE 'sql_%'
    ORDER BY t.table_name;
END;
$$;


ALTER FUNCTION "public"."get_all_tables"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_daily_collections"("p_store_id" "uuid", "p_date" "date", "p_employee_id" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("collection_date" "date", "cash_sales" numeric, "transfer_sales" numeric, "card_sales" numeric, "installment_down_payments" numeric, "collections" numeric, "total_collected" numeric)
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
BEGIN
    RETURN QUERY
    WITH daily_sales AS (
        SELECT 
            DATE(created_at) as d,
            SUM(CASE WHEN LOWER(COALESCE(payment_method, 'cash')) = 'cash' THEN total_amount ELSE 0 END) as cash_amt,
            SUM(CASE WHEN LOWER(COALESCE(payment_method, 'transfer')) = 'transfer' THEN total_amount ELSE 0 END) as transfer_amt,
            SUM(CASE WHEN LOWER(COALESCE(payment_method, 'card')) = 'card' THEN total_amount ELSE 0 END) as card_amt,
            SUM(CASE WHEN sale_type = 'installment' THEN down_payment ELSE 0 END) as inst_down
        FROM sales
        WHERE store_id = p_store_id
        AND status = 'completed'
        AND DATE(created_at) = p_date
        AND (p_employee_id IS NULL OR created_by = p_employee_id)
        GROUP BY DATE(created_at)
    ),
    daily_collections AS (
        SELECT 
            ip.payment_date as d,
            SUM(ip.amount) as coll_amt
        FROM installment_payments ip
        JOIN installments i ON i.id = ip.installment_id
        JOIN sales s ON s.id = i.sale_id
        WHERE s.store_id = p_store_id
        AND ip.payment_date = p_date
        AND (p_employee_id IS NULL OR ip.received_by = p_employee_id)
        GROUP BY ip.payment_date
    )
    SELECT 
        p_date,
        COALESCE(ds.cash_amt, 0),
        COALESCE(ds.transfer_amt, 0),
        COALESCE(ds.card_amt, 0),
        COALESCE(ds.inst_down, 0),
        COALESCE(dc.coll_amt, 0),
        COALESCE(ds.cash_amt, 0) + COALESCE(ds.transfer_amt, 0) + COALESCE(ds.card_amt, 0) + COALESCE(ds.inst_down, 0) + COALESCE(dc.coll_amt, 0)
    FROM daily_sales ds
    FULL JOIN daily_collections dc ON dc.d = ds.d
    WHERE COALESCE(ds.d, dc.d) = p_date;
END;
$$;


ALTER FUNCTION "public"."get_daily_collections"("p_store_id" "uuid", "p_date" "date", "p_employee_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_daily_reconciliation_report"("p_branch_id" "uuid" DEFAULT NULL::"uuid", "p_date_from" "date" DEFAULT CURRENT_DATE, "p_date_to" "date" DEFAULT CURRENT_DATE, "p_user_id" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("reconciliation_date" "date", "branch_name" character varying, "cashier_name" character varying, "system_amount" numeric, "actual_amount" numeric, "difference" numeric, "difference_percentage" numeric, "overall_status" character varying, "transaction_count" integer, "system_cash" numeric, "actual_cash" numeric, "cash_difference" numeric, "system_card" numeric, "actual_card" numeric, "card_difference" numeric, "system_transfer" numeric, "actual_transfer" numeric, "transfer_difference" numeric, "system_wallet" numeric, "actual_wallet" numeric, "wallet_difference" numeric, "prepared_by" character varying, "prepared_at" timestamp with time zone, "verified_by" character varying, "verified_at" timestamp with time zone, "approved_by" character varying, "approved_at" timestamp with time zone, "notes" "text")
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    RETURN QUERY
    SELECT 
        rr.reconciliation_date,
        st.name_en AS branch_name,
        up.full_name AS cashier_name,
        
        -- Executive summary
        rr.system_total_collected AS system_amount,
        rr.actual_total_remitted AS actual_amount,
        rr.total_difference,
        rr.difference_percentage,
        rr.status AS overall_status,
        COALESCE(
            (SELECT COUNT(*) FROM sales s 
             WHERE s.store_id = rr.branch_id 
             AND DATE(s.created_at) = rr.reconciliation_date
             AND s.status != 'cancelled'), 0
        ) AS transaction_count,
        
        -- Cash breakdown
        rr.system_cash_sales AS system_cash,
        rr.actual_cash_remitted AS actual_cash,
        rr.cash_difference,
        
        -- Card breakdown
        rr.system_card_sales AS system_card,
        rr.actual_card_remitted AS actual_card,
        rr.card_difference,
        
        -- Transfer breakdown
        rr.system_transfer_sales AS system_transfer,
        rr.actual_transfer_remitted AS actual_transfer,
        rr.transfer_difference,
        
        -- Wallet breakdown (use transfer if not available)
        COALESCE(rr.system_transfer_sales, 0) AS system_wallet,
        COALESCE(rr.actual_transfer_remitted, 0) AS actual_wallet,
        COALESCE(rr.transfer_difference, 0) AS wallet_difference,
        
        -- Approval info
        up1.full_name AS prepared_by,
        rr.created_at AS prepared_at,
        up2.full_name AS verified_by,
        rr.verified_at,
        up3.full_name AS approved_by,
        rr.approved_at,
        rr.notes
        
    FROM reconciliation_records rr
    LEFT JOIN stores st ON st.id = rr.branch_id
    LEFT JOIN user_profiles up ON up.id = rr.cashier_id
    LEFT JOIN user_profiles up1 ON up1.id = rr.prepared_by
    LEFT JOIN user_profiles up2 ON up2.id = rr.verified_by
    LEFT JOIN user_profiles up3 ON up3.id = rr.approved_by
    
    WHERE 
        (p_branch_id IS NULL OR rr.branch_id = p_branch_id)
        AND rr.reconciliation_date BETWEEN p_date_from AND p_date_to
        AND (p_user_id IS NULL OR rr.cashier_id = p_user_id)
    
    ORDER BY rr.reconciliation_date DESC, st.name_en;
END;
$$;


ALTER FUNCTION "public"."get_daily_reconciliation_report"("p_branch_id" "uuid", "p_date_from" "date", "p_date_to" "date", "p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_effective_price"("p_product_id" "uuid", "p_store_type" character varying DEFAULT 'retail'::character varying) RETURNS numeric
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_store_price NUMERIC(12,2);
    v_field_price NUMERIC(12,2);
    v_is_on_sale BOOLEAN;
    v_sale_price NUMERIC(12,2);
    v_price NUMERIC(12,2);
BEGIN
    -- Get product prices
    SELECT store_price, field_price, is_on_sale, sale_price
    INTO v_store_price, v_field_price, v_is_on_sale, v_sale_price
    FROM products
    WHERE id = p_product_id;
    
    -- Get base price based on store type
    IF p_store_type = 'field' THEN
        v_price := COALESCE(v_field_price, 0);
    ELSE
        v_price := COALESCE(v_store_price, 0);
    END IF;
    
    -- If product is on sale and has a valid sale price, use sale price
    IF v_is_on_sale = true AND v_sale_price IS NOT NULL AND v_sale_price > 0 THEN
        RETURN v_sale_price;
    END IF;
    
    RETURN v_price;
END;
$$;


ALTER FUNCTION "public"."get_effective_price"("p_product_id" "uuid", "p_store_type" character varying) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_employee_daily_report"("p_store_id" "uuid" DEFAULT NULL::"uuid", "p_date_from" "date" DEFAULT CURRENT_DATE, "p_date_to" "date" DEFAULT CURRENT_DATE, "p_employee_id" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("work_date" "date", "employee_id" "uuid", "employee_name" character varying, "store_name" character varying, "cash_sales" numeric, "card_sales" numeric, "transfer_sales" numeric, "installment_sales" numeric, "total_sales" numeric, "sales_count" integer, "cash_collections" numeric, "card_collections" numeric, "transfer_collections" numeric, "total_collections" numeric, "collections_count" integer, "total_expenses" numeric, "expenses_count" integer, "expected_deposit" numeric, "actual_deposit" numeric, "deposit_difference" numeric, "status" character varying, "notes" "text")
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    RETURN QUERY
    SELECT 
        eds.work_date,
        eds.employee_id,
        ur.name AS employee_name,
        s.name_en AS store_name,
        eds.cash_sales,
        eds.card_sales,
        eds.transfer_sales,
        eds.installment_sales,
        eds.total_sales,
        eds.sales_count,
        eds.cash_collections,
        eds.card_collections,
        eds.transfer_collections,
        eds.total_collections,
        eds.collections_count,
        eds.total_expenses,
        eds.expenses_count,
        eds.expected_deposit,
        eds.actual_deposit,
        eds.deposit_difference,
        eds.status,
        eds.notes
    FROM employee_daily_summary eds
    LEFT JOIN user_roles ur ON ur.id = eds.employee_id
    LEFT JOIN stores s ON s.id = eds.store_id
    WHERE 
        (p_store_id IS NULL OR eds.store_id = p_store_id)
        AND eds.work_date BETWEEN p_date_from AND p_date_to
        AND (p_employee_id IS NULL OR eds.employee_id = p_employee_id)
    ORDER BY eds.work_date DESC, ur.name;
END;
$$;


ALTER FUNCTION "public"."get_employee_daily_report"("p_store_id" "uuid", "p_date_from" "date", "p_date_to" "date", "p_employee_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_employee_performance"("p_employee_id" "uuid" DEFAULT NULL::"uuid", "p_store_id" "uuid" DEFAULT NULL::"uuid", "p_period_type" character varying DEFAULT 'monthly'::character varying, "p_start_date" "date" DEFAULT NULL::"date", "p_end_date" "date" DEFAULT NULL::"date") RETURNS TABLE("employee_id" "uuid", "full_name" character varying, "position" character varying, "store_name" character varying, "total_sales" numeric, "sales_count" bigint, "total_collections" numeric, "total_expenses" numeric, "target_amount" numeric, "target_achievement" numeric, "commission_earned" numeric, "sales_break" "text")
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_start date;
    v_end date;
BEGIN
    v_start := COALESCE(p_start_date, CURRENT_DATE - INTERVAL '30 days');
    v_end := COALESCE(p_end_date, CURRENT_DATE);

    RETURN QUERY
    SELECT
        e.id,
        e.full_name,
        e.position,
        s.name_en,
        COALESCE(SUM(sls.total_amount), 0),
        COUNT(DISTINCT sls.id),
        COALESCE(SUM(sls.paid_amount), 0),
        0::numeric,
        COALESCE(st.target_amount, 0),
        CASE 
            WHEN COALESCE(st.target_amount, 0) > 0 
            THEN ROUND((COALESCE(SUM(sls.total_amount), 0) / st.target_amount) * 100, 2)
            ELSE 0
        END,
        COALESCE(cc.net_commission, 0),
        ''
    FROM public.employees e
    LEFT JOIN public.stores s ON s.id = e.store_id
    LEFT JOIN public.sales sls ON sls.employee_id = e.id
        AND sls.created_at >= v_start::timestamptz
        AND sls.created_at < (v_end + 1)::timestamptz
        AND sls.status = 'completed'
    LEFT JOIN public.sales_targets st ON st.employee_id = e.id
    LEFT JOIN public.commission_periods cp ON cp.id = st.period_id
        AND cp.start_date <= v_end AND cp.end_date >= v_start
    LEFT JOIN public.commission_calculations cc ON cc.employee_id = e.id AND cc.period_id = cp.id
    WHERE (p_employee_id IS NULL OR e.id = p_employee_id)
        AND (p_store_id IS NULL OR e.store_id = p_store_id)
        AND e.is_active = true
    GROUP BY e.id, e.full_name, e.position, s.name_en, st.target_amount, cc.net_commission
    ORDER BY e.full_name;
END;
$$;


ALTER FUNCTION "public"."get_employee_performance"("p_employee_id" "uuid", "p_store_id" "uuid", "p_period_type" character varying, "p_start_date" "date", "p_end_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_financial_summary"("p_store_id" "uuid", "p_date_from" "date", "p_date_to" "date", "p_employee_id" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("total_cash_sales" numeric, "total_transfer_sales" numeric, "total_card_sales" numeric, "total_installdown_payments" numeric, "total_collections" numeric, "total_expenses" numeric, "total_returns" numeric, "total_handed_over" numeric, "expected_cash" numeric, "actual_cash" numeric, "missing_amount" numeric, "more_amount" numeric, "opening_balance" numeric, "closing_balance" numeric)
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
    v_cash_sales NUMERIC(15,2) := 0;
    v_transfer_sales NUMERIC(15,2) := 0;
    v_card_sales NUMERIC(15,2) := 0;
    v_inst_down NUMERIC(15,2) := 0;
    v_collections NUMERIC(15,2) := 0;
    v_expenses NUMERIC(15,2) := 0;
    v_returns NUMERIC(15,2) := 0;
    v_handed_over NUMERIC(15,2) := 0;
    v_opening_bal NUMERIC(15,2) := 0;
    v_hist_cash_sales NUMERIC(15,2) := 0;
    v_hist_inst_down NUMERIC(15,2) := 0;
    v_hist_collections NUMERIC(15,2) := 0;
    v_hist_expenses NUMERIC(15,2) := 0;
    v_hist_returns NUMERIC(15,2) := 0;
    v_hist_handovers NUMERIC(15,2) := 0;
BEGIN
    -- ===== GET OPENING BALANCE FROM PREVIOUS DAY =====
    -- Get historical cash sales before date_from
    SELECT COALESCE(SUM(total_amount), 0) INTO v_hist_cash_sales
    FROM sales
    WHERE store_id = p_store_id
    AND status = 'completed'
    AND sale_type = 'cash'
    AND created_at < p_date_from
    AND (p_employee_id IS NULL OR created_by = p_employee_id);

    -- Get historical installment down payments
    SELECT COALESCE(SUM(down_payment), 0) INTO v_hist_inst_down
    FROM sales
    WHERE store_id = p_store_id
    AND sale_type = 'installment'
    AND created_at < p_date_from
    AND (p_employee_id IS NULL OR created_by = p_employee_id);

    -- Get historical collections
    SELECT COALESCE(SUM(ip.amount), 0) INTO v_hist_collections
    FROM installment_payments ip
    JOIN installments i ON i.id = ip.installment_id
    JOIN sales s ON s.id = i.sale_id
    WHERE s.store_id = p_store_id
    AND ip.payment_date < p_date_from
    AND (p_employee_id IS NULL OR ip.received_by = p_employee_id);

    -- Get historical expenses
    SELECT COALESCE(SUM(amount), 0) INTO v_hist_expenses
    FROM expenses
    WHERE store_id = p_store_id
    AND expense_date < p_date_from
    AND status = 'approved'
    AND (p_employee_id IS NULL OR created_by = p_employee_id);

    -- Get historical returns
    SELECT COALESCE(SUM(total_amount), 0) INTO v_hist_returns
    FROM sales_returns
    WHERE store_id = p_store_id
    AND created_at < p_date_from
    AND (p_employee_id IS NULL OR returned_by = p_employee_id);

    -- Get historical handovers
    SELECT COALESCE(SUM(amount), 0) INTO v_hist_handovers
    FROM cash_handovers
    WHERE store_id = p_store_id
    AND handover_date < p_date_from
    AND status = 'accepted'
    AND (p_employee_id IS NULL OR employee_id = p_employee_id);

    v_opening_bal := v_hist_cash_sales + v_hist_inst_down + v_hist_collections - v_hist_expenses - v_hist_returns - v_hist_handovers;

    -- ===== GET CURRENT PERIOD DATA =====

    -- Cash Sales (non-installment, cash-like payments)
    SELECT COALESCE(SUM(total_amount), 0) INTO v_cash_sales
    FROM sales
    WHERE store_id = p_store_id
    AND status = 'completed'
    AND sale_type = 'cash'
    AND DATE(created_at) >= p_date_from
    AND DATE(created_at) <= p_date_to
    AND (p_employee_id IS NULL OR created_by = p_employee_id)
    AND LOWER(COALESCE(payment_method, 'cash')) IN ('cash', 'card');

    -- Transfer Sales
    SELECT COALESCE(SUM(total_amount), 0) INTO v_transfer_sales
    FROM sales
    WHERE store_id = p_store_id
    AND status = 'completed'
    AND sale_type = 'cash'
    AND DATE(created_at) >= p_date_from
    AND DATE(created_at) <= p_date_to
    AND (p_employee_id IS NULL OR created_by = p_employee_id)
    AND LOWER(COALESCE(payment_method, 'transfer')) = 'transfer';

    -- Card Sales (non-installment, card payments - technically cash-like)
    SELECT COALESCE(SUM(total_amount), 0) INTO v_card_sales
    FROM sales
    WHERE store_id = p_store_id
    AND status = 'completed'
    AND sale_type = 'cash'
    AND DATE(created_at) >= p_date_from
    AND DATE(created_at) <= p_date_to
    AND (p_employee_id IS NULL OR created_by = p_employee_id)
    AND LOWER(COALESCE(payment_method, 'card')) = 'card';

    -- Installment Down Payments
    SELECT COALESCE(SUM(down_payment), 0) INTO v_inst_down
    FROM sales
    WHERE store_id = p_store_id
    AND sale_type = 'installment'
    AND DATE(created_at) >= p_date_from
    AND DATE(created_at) <= p_date_to
    AND (p_employee_id IS NULL OR created_by = p_employee_id);

    -- Collections (installment payments)
    SELECT COALESCE(SUM(ip.amount), 0) INTO v_collections
    FROM installment_payments ip
    JOIN installments i ON i.id = ip.installment_id
    JOIN sales s ON s.id = i.sale_id
    WHERE s.store_id = p_store_id
    AND ip.payment_date >= p_date_from
    AND ip.payment_date <= p_date_to
    AND (p_employee_id IS NULL OR ip.received_by = p_employee_id);

    -- Expenses
    SELECT COALESCE(SUM(amount), 0) INTO v_expenses
    FROM expenses
    WHERE store_id = p_store_id
    AND expense_date >= p_date_from
    AND expense_date <= p_date_to
    AND status = 'approved'
    AND (p_employee_id IS NULL OR created_by = p_employee_id);

    -- Returns
    SELECT COALESCE(SUM(total_amount), 0) INTO v_returns
    FROM sales_returns
    WHERE store_id = p_store_id
    AND DATE(created_at) >= p_date_from
    AND DATE(created_at) <= p_date_to
    AND (p_employee_id IS NULL OR returned_by = p_employee_id);

    -- Handed Over
    SELECT COALESCE(SUM(amount), 0) INTO v_handed_over
    FROM cash_handovers
    WHERE store_id = p_store_id
    AND handover_date >= p_date_from
    AND handover_date <= p_date_to
    AND status = 'accepted'
    AND (p_employee_id IS NULL OR employee_id = p_employee_id);

    -- Calculate expected and actual
    RETURN QUERY
    SELECT 
        v_cash_sales,
        v_transfer_sales,
        v_card_sales,
        v_inst_down,
        v_collections,
        v_expenses,
        v_returns,
        v_handed_over,
        v_opening_bal + v_cash_sales + v_inst_down + v_collections - v_expenses - v_returns AS expected_cash,
        v_opening_bal + v_cash_sales + v_inst_down + v_collections - v_expenses - v_returns - v_handed_over AS actual_cash,
        GREATEST(0, v_handed_over - (v_opening_bal + v_cash_sales + v_inst_down + v_collections - v_expenses - v_returns)) AS missing_amount,
        GREATEST(0, (v_opening_bal + v_cash_sales + v_inst_down + v_collections - v_expenses - v_returns) - v_handed_over) AS more_amount,
        v_opening_bal,
        v_opening_bal + v_cash_sales + v_inst_down + v_collections - v_expenses - v_returns - v_handed_over AS closing_balance;
END;
$$;


ALTER FUNCTION "public"."get_financial_summary"("p_store_id" "uuid", "p_date_from" "date", "p_date_to" "date", "p_employee_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_invoice_number_preview"("p_sale_type" "text" DEFAULT 'installment'::"text", "p_store_id" "uuid" DEFAULT NULL::"uuid") RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $_$
DECLARE
    v_max_num INTEGER;
    v_next_num INTEGER;
    v_result TEXT;
    v_cash_prefix VARCHAR(10);
    v_laypay_prefix VARCHAR(10);
    v_date_str VARCHAR(8);
BEGIN
    -- Get store prefixes if store_id provided (using correct column names)
    IF p_store_id IS NOT NULL THEN
        SELECT
            COALESCE(cash_prefix, 'C'),
            COALESCE(laypay_prefix, 'N')
        INTO v_cash_prefix, v_laypay_prefix
        FROM stores WHERE id = p_store_id;
    ELSE
        v_cash_prefix := 'C';
        v_laypay_prefix := 'N';
    END IF;

    -- Get current date in DDMMYYYY format
    v_date_str := TO_CHAR(CURRENT_DATE, 'DDMMYYYY');

    IF p_sale_type = 'cash' THEN
        -- For cash: prefix + DDMMYYYY + 4-digit sequence (RESETS DAILY)
        SELECT COALESCE(MAX(
            CASE
                WHEN invoice_number ~ ('^' || v_cash_prefix || v_date_str || '[0-9]{4}$')
                THEN SUBSTRING(invoice_number FROM LENGTH(v_cash_prefix || v_date_str) + 1 FOR 4)::INTEGER
                ELSE 0
            END
        ), 0) INTO v_max_num FROM sales
        WHERE invoice_number LIKE v_cash_prefix || v_date_str || '%';

        v_next_num := v_max_num + 1;
        v_result := v_cash_prefix || v_date_str || LPAD(v_next_num::TEXT, 4, '0');
    ELSE
        -- For installment: prefix + 5-digit sequence (no date, continuous)
        SELECT COALESCE(MAX(
            CASE
                WHEN invoice_number ~ ('^' || v_laypay_prefix || '[0-9]{5}$')
                THEN SUBSTRING(invoice_number FROM LENGTH(v_laypay_prefix) + 1 FOR 5)::INTEGER
                ELSE 0
            END
        ), 0) INTO v_max_num FROM sales;

        v_next_num := v_max_num + 1;
        v_result := v_laypay_prefix || LPAD(v_next_num::TEXT, 5, '0');
    END IF;

    RETURN v_result;
END;
$_$;


ALTER FUNCTION "public"."get_invoice_number_preview"("p_sale_type" "text", "p_store_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_item_movement"("p_product_id" "uuid", "p_store_id" "uuid", "p_from_date" "date", "p_to_date" "date") RETURNS TABLE("id" "uuid", "movement_date" timestamp with time zone, "movement_type" character varying, "reference" character varying, "quantity" integer, "balance" integer, "notes" "text", "created_by" "uuid", "unit_price" numeric)
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    -- Return all movements combined and ordered by date
    RETURN QUERY
    -- Stock Transactions (Receives)
    SELECT 
        st.id,
        st.created_at AS movement_date,
        'Receive'::VARCHAR(20) AS movement_type,
        COALESCE(st.reference_number, 'REC')::VARCHAR(100) AS reference,
        st.quantity,
        0::INTEGER AS balance,
        st.notes,
        st.created_by,
        st.unit_price
    FROM stock_transactions st
    WHERE st.product_id = p_product_id
      AND st.store_id = p_store_id
      AND st.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND st.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second'
      AND st.transaction_type = 'receive'
    
    UNION ALL
    
    -- Sales
    SELECT 
        si.id,
        s.created_at AS movement_date,
        'Sale'::VARCHAR(20) AS movement_type,
        s.invoice_number::VARCHAR(100) AS reference,
        -si.quantity AS quantity,
        0::INTEGER AS balance,
        s.notes,
        s.created_by,
        si.unit_price
    FROM sale_items si
    JOIN sales s ON s.id = si.sale_id
    WHERE si.product_id = p_product_id
      AND si.store_id = p_store_id
      AND s.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND s.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second'
      AND s.status != 'cancelled'
    
    UNION ALL
    
    -- Sales Returns
    SELECT 
        sr.id,
        sr.created_at AS movement_date,
        'Sale Return'::VARCHAR(20) AS movement_type,
        COALESCE(s.invoice_number, 'RET')::VARCHAR(100) AS reference,
        COALESCE(
            (SELECT SUM((item->>'quantity')::INTEGER) 
            FROM jsonb_array_elements(sr.items) item 
            WHERE item->>'product_id' = p_product_id::TEXT),
            0
        ) AS quantity,
        0::INTEGER AS balance,
        sr.reason AS notes,
        sr.returned_by AS created_by,
        0::DECIMAL(12,2) AS unit_price
    FROM sales_returns sr
    LEFT JOIN sales s ON s.id = sr.sale_id
    WHERE sr.store_id = p_store_id
      AND sr.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND sr.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second'
    
    UNION ALL
    
    -- Transfer In
    SELECT 
        sti.id,
        st.created_at AS movement_date,
        'Transfer In'::VARCHAR(20) AS movement_type,
        st.transfer_number::VARCHAR(100) AS reference,
        sti.quantity,
        0::INTEGER AS balance,
        st.notes,
        st.created_by,
        0::DECIMAL(12,2) AS unit_price
    FROM stock_transfer_items sti
    JOIN stock_transfers st ON st.id = sti.transfer_id
    WHERE sti.product_id = p_product_id
      AND st.to_store_id = p_store_id
      AND st.status = 'completed'
      AND st.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND st.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second'
    
    UNION ALL
    
    -- Transfer Out
    SELECT 
        sti.id,
        st.created_at AS movement_date,
        'Transfer Out'::VARCHAR(20) AS movement_type,
        st.transfer_number::VARCHAR(100) AS reference,
        -sti.quantity AS quantity,
        0::INTEGER AS balance,
        st.notes,
        st.created_by,
        0::DECIMAL(12,2) AS unit_price
    FROM stock_transfer_items sti
    JOIN stock_transfers st ON st.id = sti.transfer_id
    WHERE sti.product_id = p_product_id
      AND st.from_store_id = p_store_id
      AND st.status = 'completed'
      AND st.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND st.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second'
    
    UNION ALL
    
    -- Adjustments
    SELECT 
        sa.id,
        sa.created_at AS movement_date,
        'Adjustment'::VARCHAR(20) AS movement_type,
        COALESCE(sa.adjustment_number, 'ADJ')::VARCHAR(100) AS reference,
        CASE WHEN sa.adjustment_type = 'increase' THEN sa.adjustment_quantity
             WHEN sa.adjustment_type = 'decrease' THEN -sa.adjustment_quantity
             ELSE sa.adjustment_quantity END AS quantity,
        0::INTEGER AS balance,
        sa.reason AS notes,
        sa.created_by,
        0::DECIMAL(12,2) AS unit_price
    FROM stock_adjustments sa
    WHERE sa.product_id = p_product_id
      AND sa.store_id = p_store_id
      AND sa.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND sa.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second'
    
    ORDER BY movement_date ASC;
END;
$$;


ALTER FUNCTION "public"."get_item_movement"("p_product_id" "uuid", "p_store_id" "uuid", "p_from_date" "date", "p_to_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_item_movement_summary"("p_product_id" "uuid", "p_store_id" "uuid", "p_from_date" "date", "p_to_date" "date") RETURNS TABLE("opening_balance" integer, "total_in" integer, "total_out" integer, "closing_balance" integer)
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_opening_balance INTEGER := 0;
    v_total_in INTEGER := 0;
    v_total_out INTEGER := 0;
    v_closing_balance INTEGER := 0;
    v_current_stock INTEGER := 0;
BEGIN
    -- Get current stock
    SELECT COALESCE(ps.stock_quantity, 0) INTO v_current_stock
    FROM product_stock ps
    WHERE ps.product_id = p_product_id AND ps.store_id = p_store_id;

    -- Get opening balance - last transaction before from_date
    SELECT COALESCE(st.new_quantity, 0) INTO v_opening_balance
    FROM stock_transactions st
    WHERE st.product_id = p_product_id 
      AND st.store_id = p_store_id
      AND st.created_at < p_from_date::TIMESTAMP WITH TIME ZONE
    ORDER BY st.created_at DESC
    LIMIT 1;

    IF v_opening_balance IS NULL OR v_opening_balance = 0 THEN
        -- Try to calculate from current stock minus movements
        v_opening_balance := v_current_stock;
    END IF;

    -- Calculate total receives (in)
    SELECT COALESCE(SUM(st.quantity), 0) INTO v_total_in
    FROM stock_transactions st
    WHERE st.product_id = p_product_id
      AND st.store_id = p_store_id
      AND st.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND st.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second'
      AND st.transaction_type = 'receive';

    -- Calculate total sales (out)
    SELECT COALESCE(SUM(si.quantity), 0) INTO v_total_out
    FROM sale_items si
    JOIN sales s ON s.id = si.sale_id
    WHERE si.product_id = p_product_id
      AND si.store_id = p_store_id
      AND s.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND s.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second'
      AND s.status != 'cancelled';

    -- Add returns (in)
    SELECT COALESCE(SUM(
        COALESCE(
            (SELECT SUM((item->>'quantity')::INTEGER) 
            FROM jsonb_array_elements(sr.items) item 
            WHERE item->>'product_id' = p_product_id::TEXT),
            0
        )
    ), 0) INTO v_total_in
    FROM sales_returns sr
    WHERE sr.store_id = p_store_id
      AND sr.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND sr.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second';

    -- Add transfer ins (in)
    SELECT COALESCE(SUM(sti.quantity), 0) INTO v_total_in
    FROM stock_transfer_items sti
    JOIN stock_transfers st ON st.id = sti.transfer_id
    WHERE sti.product_id = p_product_id
      AND st.to_store_id = p_store_id
      AND st.status = 'completed'
      AND st.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND st.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second';

    -- Add transfer outs (out)
    SELECT COALESCE(SUM(sti.quantity), 0) INTO v_total_out
    FROM stock_transfer_items sti
    JOIN stock_transfers st ON st.id = sti.transfer_id
    WHERE sti.product_id = p_product_id
      AND st.from_store_id = p_store_id
      AND st.status = 'completed'
      AND st.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND st.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second';

    -- Add adjustments (can be in or out)
    SELECT COALESCE(SUM(
        CASE WHEN sa.adjustment_type = 'increase' THEN sa.adjustment_quantity
             WHEN sa.adjustment_type = 'decrease' THEN -sa.adjustment_quantity
             ELSE 0 END
    ), 0) INTO v_total_in
    FROM stock_adjustments sa
    WHERE sa.product_id = p_product_id
      AND sa.store_id = p_store_id
      AND sa.created_at >= p_from_date::TIMESTAMP WITH TIME ZONE
      AND sa.created_at <= (p_to_date::DATE + 1)::TIMESTAMP WITH TIME ZONE - INTERVAL '1 second';

    -- Calculate closing balance
    v_closing_balance := v_opening_balance + v_total_in - v_total_out;

    RETURN QUERY SELECT v_opening_balance, v_total_in, v_total_out, v_closing_balance;
END;
$$;


ALTER FUNCTION "public"."get_item_movement_summary"("p_product_id" "uuid", "p_store_id" "uuid", "p_from_date" "date", "p_to_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_low_stock_products"("p_store_id" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("product_id" "uuid", "product_name" character varying, "store_id" "uuid", "store_name" character varying, "current_stock" integer, "min_threshold" integer, "severity" character varying)
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    RETURN QUERY
    SELECT 
        p.id as product_id,
        p.name as product_name,
        ps.store_id,
        s.name_en as store_name,
        ps.stock_quantity,
        p.min_stock_alert as min_threshold,
        CASE 
            WHEN ps.stock_quantity <= 0 THEN 'critical'
            WHEN ps.stock_quantity <= p.min_stock_alert / 2 THEN 'warning'
            ELSE 'low'
        END as severity
    FROM products p
    JOIN product_stock ps ON ps.product_id = p.id
    JOIN stores s ON s.id = ps.store_id
    WHERE p.is_active = true 
    AND s.is_active = true
    AND ps.stock_quantity <= p.min_stock_alert
    AND (p_store_id IS NULL OR ps.store_id = p_store_id)
    ORDER BY ps.stock_quantity ASC;
END;
$$;


ALTER FUNCTION "public"."get_low_stock_products"("p_store_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_next_invoice_number"() RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
    v_next_num INTEGER;
    v_result TEXT;
    v_date_str TEXT;
BEGIN
    -- Get the next value from the general sales sequence
    -- Try to get from a general sequence first
    BEGIN
        SELECT nextval('sales_seq') INTO v_next_num;
    EXCEPTION WHEN OTHERS THEN
        -- If sequence doesn't exist, start from 1
        v_next_num := 1;
    END;
    
    -- Format: N + 5 digit number for installments (most common)
    -- This is just a preview - the actual invoice number will be generated by trigger
    v_result := 'N' || LPAD(v_next_num::TEXT, 5, '0');
    
    RETURN v_result;
END;
$$;


ALTER FUNCTION "public"."get_next_invoice_number"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_next_invoice_number_preview"() RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $_$
DECLARE
    v_max_num INTEGER;
    v_next_num INTEGER;
    v_result TEXT;
BEGIN
    -- Find the highest invoice number that starts with N
    -- This is just a preview - the actual trigger will generate the real number
    SELECT COALESCE(MAX(
        CASE 
            WHEN invoice_number ~ '^N[0-9]{5}$' 
            THEN SUBSTRING(invoice_number FROM 2 FOR 5)::INTEGER
            ELSE 0
        END
    ), 0) INTO v_max_num FROM sales;
    
    -- Add 1 to get next number (don't use sequence directly to avoid incrementing)
    v_next_num := v_max_num + 1;
    v_result := 'N' || LPAD(v_next_num::TEXT, 5, '0');
    
    RETURN v_result;
END;
$_$;


ALTER FUNCTION "public"."get_next_invoice_number_preview"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_next_order_request_number"() RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
    v_date_str VARCHAR(10);
    v_count INTEGER;
    v_next_num INTEGER;
    v_sequence VARCHAR(4);
BEGIN
    v_date_str := TO_CHAR(NOW(), 'YYYYMMDD');

    SELECT COUNT(*) + 1
    INTO v_count
    FROM order_requests
    WHERE request_number LIKE 'OR-' || v_date_str || '-%';

    v_next_num := COALESCE(v_count, 1);
    v_sequence := LPAD(v_next_num::TEXT, 4, '0');

    RETURN 'OR-' || v_date_str || '-' || v_sequence;
END;
$$;


ALTER FUNCTION "public"."get_next_order_request_number"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_next_purchase_invoice_number"() RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
    v_date_str VARCHAR(10);
    v_count INTEGER;
    v_next_num INTEGER;
    v_sequence VARCHAR(4);
BEGIN
    v_date_str := TO_CHAR(NOW(), 'YYYYMMDD');

    SELECT COUNT(*) + 1
    INTO v_count
    FROM purchases
    WHERE invoice_number LIKE 'PUR-' || v_date_str || '-%';

    v_next_num := COALESCE(v_count, 1);
    v_sequence := LPAD(v_next_num::TEXT, 4, '0');

    RETURN 'PUR-' || v_date_str || '-' || v_sequence;
END;
$$;


ALTER FUNCTION "public"."get_next_purchase_invoice_number"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_next_sale_invoice_number"() RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
    v_date_str VARCHAR(10);
    v_count INTEGER;
    v_next_num INTEGER;
    v_sequence VARCHAR(4);
BEGIN
    v_date_str := TO_CHAR(NOW(), 'YYYYMMDD');

    SELECT COUNT(*) + 1
    INTO v_count
    FROM sales
    WHERE invoice_number LIKE 'INV-' || v_date_str || '-%';

    v_next_num := COALESCE(v_count, 1);
    v_sequence := LPAD(v_next_num::TEXT, 4, '0');

    RETURN 'INV-' || v_date_str || '-' || v_sequence;
END;
$$;


ALTER FUNCTION "public"."get_next_sale_invoice_number"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_payment_method_summary"("p_branch_id" "uuid", "p_date" "date") RETURNS TABLE("payment_method" character varying, "system_amount" numeric, "transaction_count" integer, "average_amount" numeric)
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    RETURN QUERY
    SELECT 
        UPPER(s.payment_method) AS payment_method,
        SUM(s.total_amount) AS system_amount,
        COUNT(*) AS transaction_count,
        AVG(s.total_amount) AS average_amount
    FROM sales s
    WHERE 
        s.store_id = p_branch_id
        AND DATE(s.created_at) = p_date
        AND s.status != 'cancelled'
    GROUP BY UPPER(s.payment_method)
    ORDER BY payment_method;
END;
$$;


ALTER FUNCTION "public"."get_payment_method_summary"("p_branch_id" "uuid", "p_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_po_sequence"() RETURNS "text"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_seq INT;
    v_prefix TEXT;
BEGIN
    v_prefix := 'PO' || TO_CHAR(CURRENT_DATE, 'DDMMYYYY');
    SELECT COALESCE(MAX(SUBSTRING(order_number FROM length(v_prefix)+1 FOR 4)::INT), 0) + 1
    INTO v_seq
    FROM purchase_orders
    WHERE order_number LIKE v_prefix || '%';
    RETURN v_prefix || LPAD(v_seq::TEXT, 4, '0');
END;
$$;


ALTER FUNCTION "public"."get_po_sequence"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_product_price"("p_product_id" "uuid", "p_store_id" "uuid", "p_customer_type" character varying DEFAULT 'retail'::character varying) RETURNS TABLE("price_type_id" integer, "price_type_code" character varying, "price" numeric, "offer_id" "uuid", "offer_price" numeric, "final_price" numeric)
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_price_type_id INTEGER;
    v_price_type_code VARCHAR(20);
    v_price DECIMAL(12,2);
    v_offer_id UUID;
    v_offer_price DECIMAL(12,2);
    v_final_price DECIMAL(12,2);
    v_discount_value DECIMAL(10,2);
    v_discount_type VARCHAR(20);
BEGIN
    SELECT po.offer_id, o.discount_type, o.discount_value, o.offer_price
    INTO v_offer_id, v_discount_type, v_discount_value, v_offer_price
    FROM product_offers po
    JOIN offers o ON o.id = po.offer_id
    WHERE po.product_id = p_product_id
    AND (po.store_id = p_store_id OR po.store_id IS NULL)
    AND o.is_active = true
    AND CURRENT_DATE BETWEEN o.start_date AND o.end_date
    LIMIT 1;

    CASE 
        WHEN p_customer_type = 'wholesale' THEN v_price_type_code := 'wholesale';
        WHEN p_customer_type IN ('vip', 'installment') THEN v_price_type_code := 'customer';
        ELSE v_price_type_code := 'retail';
    END CASE;

    SELECT pp.price_type_id, pt.code, pp.price
    INTO v_price_type_id, v_price_type_code, v_price
    FROM product_prices pp
    JOIN price_types pt ON pt.id = pp.price_type_id
    WHERE pp.product_id = p_product_id
    AND pp.price_type_id = (SELECT id FROM price_types WHERE code = v_price_type_code)
    AND (pp.store_id = p_store_id OR pp.store_id IS NULL)
    AND pp.is_active = true
    AND CURRENT_DATE BETWEEN pp.valid_from AND COALESCE(pp.valid_until, CURRENT_DATE)
    LIMIT 1;

    IF v_offer_price IS NOT NULL AND v_offer_price > 0 THEN
        v_final_price := v_offer_price;
    ELSIF v_discount_value IS NOT NULL AND v_discount_value > 0 THEN
        IF v_discount_type = 'percentage' THEN
            v_final_price := v_price - (v_price * v_discount_value / 100);
        ELSE
            v_final_price := v_price - v_discount_value;
        END IF;
    ELSE
        v_final_price := v_price;
    END IF;

    RETURN QUERY SELECT v_price_type_id, v_price_type_code, v_price, v_offer_id, v_offer_price, v_final_price;
END;
$$;


ALTER FUNCTION "public"."get_product_price"("p_product_id" "uuid", "p_store_id" "uuid", "p_customer_type" character varying) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_reconciliation_approval"("p_reconciliation_id" "uuid") RETURNS TABLE("reconciliation_id" "uuid", "status" character varying, "prepared_by" character varying, "prepared_by_role" character varying, "prepared_at" timestamp with time zone, "verified_by" character varying, "verified_by_role" character varying, "verified_at" timestamp with time zone, "approved_by" character varying, "approved_by_role" character varying, "approved_at" timestamp with time zone, "notes" "text", "rejection_reason" "text")
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    RETURN QUERY
    SELECT 
        rr.id AS reconciliation_id,
        rr.status,
        
        up1.full_name AS prepared_by,
        up1.role AS prepared_by_role,
        rr.prepared_at,
        
        up2.full_name AS verified_by,
        up2.role AS verified_by_role,
        rr.verified_at,
        
        up3.full_name AS approved_by,
        up3.role AS approved_by_role,
        rr.approved_at,
        
        rr.notes,
        rr.rejection_reason
        
    FROM reconciliation_records rr
    LEFT JOIN user_profiles up1 ON up1.id = rr.prepared_by
    LEFT JOIN user_profiles up2 ON up2.id = rr.verified_by
    LEFT JOIN user_profiles up3 ON up3.id = rr.approved_by
    
    WHERE rr.id = p_reconciliation_id;
END;
$$;


ALTER FUNCTION "public"."get_reconciliation_approval"("p_reconciliation_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_reconciliation_transactions"("p_branch_id" "uuid", "p_date" "date") RETURNS TABLE("transaction_id" "uuid", "invoice_number" character varying, "transaction_time" timestamp without time zone, "payment_method" character varying, "system_amount" numeric, "actual_amount" numeric, "difference" numeric, "status" character varying, "customer_name" character varying)
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    RETURN QUERY
    SELECT 
        s.id AS transaction_id,
        s.invoice_number,
        s.created_at AS transaction_time,
        s.payment_method,
        s.total_amount AS system_amount,
        s.paid_amount AS actual_amount,
        s.paid_amount - s.total_amount AS difference,
        CASE 
            WHEN s.paid_amount = s.total_amount THEN 'matched'
            WHEN s.paid_amount > s.total_amount THEN 'surplus'
            ELSE 'discrepancy'
        END AS status,
        s.customer_name
        
    FROM sales s
    WHERE 
        s.store_id = p_branch_id
        AND DATE(s.created_at) = p_date
        AND s.status != 'cancelled'
    
    ORDER BY s.created_at;
END;
$$;


ALTER FUNCTION "public"."get_reconciliation_transactions"("p_branch_id" "uuid", "p_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_stock_count_summary"("p_session_id" "uuid") RETURNS TABLE("total_products" integer, "counted_products" integer, "unmatched_products" integer, "total_system_value" numeric, "total_counted_value" numeric, "total_variance" integer, "missing_count" integer, "surplus_count" integer, "matched_count" integer)
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    RETURN QUERY
    SELECT 
        COUNT(*)::INTEGER as total_products,
        COUNT(*) FILTER (WHERE sce.is_counted = TRUE)::INTEGER as counted_products,
        COUNT(*) FILTER (WHERE sce.is_counted = TRUE AND sce.variance != 0)::INTEGER as unmatched_products,
        COALESCE(SUM(sce.system_quantity), 0)::DECIMAL as total_system_value,
        COALESCE(SUM(sce.counted_quantity), 0)::DECIMAL as total_counted_value,
        COALESCE(SUM(sce.variance), 0)::INTEGER as total_variance,
        COUNT(*) FILTER (WHERE sce.variance < 0)::INTEGER as missing_count,
        COUNT(*) FILTER (WHERE sce.variance > 0)::INTEGER as surplus_count,
        COUNT(*) FILTER (WHERE sce.variance = 0)::INTEGER as matched_count
    FROM stock_count_entries sce
    WHERE sce.session_id = p_session_id;
END;
$$;


ALTER FUNCTION "public"."get_stock_count_summary"("p_session_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_store_opening_balance"("p_store_id" "uuid", "p_date" "date") RETURNS numeric
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
    v_prev_actual_cash DECIMAL(15,2) := 0;
    v_prev_accepted_handovers DECIMAL(15,2) := 0;
    v_balance DECIMAL(15,2) := 0;
BEGIN
    SELECT COALESCE(actual_cash, 0) INTO v_prev_actual_cash
    FROM daily_cash_register
    WHERE store_id = p_store_id
    AND register_date = p_date - INTERVAL '1 day'
    LIMIT 1;

    SELECT COALESCE(SUM(amount), 0) INTO v_prev_accepted_handovers
    FROM cash_handovers
    WHERE store_id = p_store_id
    AND handover_date = p_date - INTERVAL '1 day'
    AND status = 'accepted';

    v_balance := v_prev_actual_cash - v_prev_accepted_handovers;
    RETURN GREATEST(v_balance, 0);
END;
$$;


ALTER FUNCTION "public"."get_store_opening_balance"("p_store_id" "uuid", "p_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_table_statistics"() RETURNS TABLE("table_name" "text", "row_count" bigint)
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
BEGIN
RETURN QUERY
SELECT
t.table_name::TEXT,
c.reltuples::BIGINT as row_count
FROM information_schema.tables t
JOIN pg_class c ON c.relname = t.table_name
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE t.table_schema = 'public'
AND t.table_type = 'BASE TABLE'
ORDER BY t.table_name;
END;
$$;


ALTER FUNCTION "public"."get_table_statistics"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_user_role"() RETURNS character varying
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_role VARCHAR;
BEGIN
  SELECT role INTO v_role
  FROM public.user_roles
  WHERE user_id = auth.uid()
  AND is_active = true
  LIMIT 1;
  
  RETURN v_role;
END;
$$;


ALTER FUNCTION "public"."get_user_role"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_user_store_id"() RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_store_id UUID;
BEGIN
  SELECT store_id INTO v_store_id
  FROM public.user_roles
  WHERE user_id = auth.uid()
  AND is_active = true
  LIMIT 1;
  
  RETURN v_store_id;
END;
$$;


ALTER FUNCTION "public"."get_user_store_id"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_variance_analysis"("p_branch_id" "uuid", "p_date" "date") RETURNS TABLE("variance_type" character varying, "transaction_id" "uuid", "invoice_number" character varying, "payment_method" character varying, "system_amount" numeric, "actual_amount" numeric, "variance_amount" numeric, "transaction_time" timestamp without time zone)
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    RETURN QUERY
    -- Shortages (actual < system)
    SELECT 
        'shortage'::VARCHAR AS variance_type,
        s.id AS transaction_id,
        s.invoice_number,
        s.payment_method,
        s.total_amount AS system_amount,
        s.paid_amount AS actual_amount,
        s.paid_amount - s.total_amount AS variance_amount,
        s.created_at AS transaction_time
    FROM sales s
    WHERE 
        s.store_id = p_branch_id
        AND DATE(s.created_at) = p_date
        AND s.status != 'cancelled'
        AND s.paid_amount < s.total_amount
    
    UNION ALL
    
    -- Surpluses (actual > system)
    SELECT 
        'surplus'::VARCHAR AS variance_type,
        s.id AS transaction_id,
        s.invoice_number,
        s.payment_method,
        s.total_amount AS system_amount,
        s.paid_amount AS actual_amount,
        s.paid_amount - s.total_amount AS variance_amount,
        s.created_at AS transaction_time
    FROM sales s
    WHERE 
        s.store_id = p_branch_id
        AND DATE(s.created_at) = p_date
        AND s.status != 'cancelled'
        AND s.paid_amount > s.total_amount
    
    ORDER BY variance_type, transaction_time;
END;
$$;


ALTER FUNCTION "public"."get_variance_analysis"("p_branch_id" "uuid", "p_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
BEGIN
    INSERT INTO public.user_profiles (id, email, full_name, role)
    VALUES (
        NEW.id,
        NEW.email,
        NEW.raw_user_meta_data->>'full_name',
        COALESCE(NEW.raw_user_meta_data->>'role', 'user')
    );
    RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."handle_new_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."import_table_data"("p_table_name" "text", "p_data" "jsonb", "p_truncate" boolean DEFAULT false) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $_$
DECLARE
result JSONB;
row_count INTEGER := 0;
skipped_count INTEGER := 0;
row_data JSONB;
col TEXT;
columns TEXT := '';
value_sql TEXT := '';
col_type TEXT;
clean_value TEXT;
is_valid_uuid BOOLEAN;
BEGIN
IF NOT EXISTS (
SELECT 1 FROM information_schema.tables
WHERE table_name = p_table_name
AND table_schema = 'public'
) THEN
RETURN jsonb_build_object(
'success', false,
'error', 'Table does not exist: ' || p_table_name
);
END IF;

IF jsonb_typeof(p_data) != 'array' THEN
RETURN jsonb_build_object(
'success', false,
'error', 'Data must be a JSON array'
);
END IF;

IF p_truncate THEN
EXECUTE format('TRUNCATE %I CASCADE', p_table_name);
END IF;

FOR row_data IN SELECT * FROM jsonb_array_elements(p_data)
LOOP
columns := '';
value_sql := '';

FOR col IN SELECT jsonb_object_keys(row_data)
LOOP
columns := columns || col || ',';

SELECT data_type INTO col_type
FROM information_schema.columns
WHERE table_name = p_table_name
AND column_name = col
AND table_schema = 'public'
LIMIT 1;

IF jsonb_typeof(row_data->col) IS NULL OR jsonb_typeof(row_data->col)::text = 'null' THEN
value_sql := value_sql || 'NULL,';

ELSIF col_type = 'uuid' THEN
clean_value := regexp_replace(trim(both '"' from (row_data->col)::text), '''', '', 'g');
is_valid_uuid := (
clean_value ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
OR clean_value ~ '^[0-9a-f]{8}[0-9a-f]{4}[0-9a-f]{4}[0-9a-f]{4}[0-9a-f]{12}$'
);
IF is_valid_uuid THEN
value_sql := value_sql || format('%L', lower(clean_value)) || ',';
ELSE
value_sql := value_sql || 'NULL,';
skipped_count := skipped_count + 1;
END IF;

ELSIF col_type = 'boolean' THEN
IF lower(trim(both '"' from (row_data->col)::text)) IN ('true', '1', 'yes', 'on') THEN
value_sql := value_sql || 'true,';
ELSIF lower(trim(both '"' from (row_data->col)::text)) IN ('false', '0', 'no', 'off') THEN
value_sql := value_sql || 'false,';
ELSE
value_sql := value_sql || 'NULL,';
END IF;

ELSIF col_type = 'integer' OR col_type = 'bigint' OR col_type = 'smallint' THEN
clean_value := regexp_replace(trim(both '"' from (row_data->col)::text), '[^0-9-]', '', 'g');
IF clean_value ~ '^-?[0-9]+$' THEN
value_sql := value_sql || clean_value || ',';
ELSE
value_sql := value_sql || 'NULL,';
END IF;

ELSIF col_type = 'numeric' OR col_type = 'decimal' OR col_type = 'real' OR col_type = 'double precision' THEN
clean_value := regexp_replace(trim(both '"' from (row_data->col)::text), '[^0-9.-]', '', 'g');
IF clean_value ~ '^-?[0-9]*\.?[0-9]+$' THEN
value_sql := value_sql || clean_value || ',';
ELSE
value_sql := value_sql || 'NULL,';
END IF;

ELSIF col_type = 'json' OR col_type = 'jsonb' THEN
value_sql := value_sql || format('%L', row_data->col) || ',';

ELSE
clean_value := trim(both '"' from (row_data->col)::text);
value_sql := value_sql || format('%L', clean_value) || ',';
END IF;
END LOOP;

IF length(columns) > 0 THEN
columns := RTRIM(columns, ',');
value_sql := RTRIM(value_sql, ',');

BEGIN
EXECUTE format('INSERT INTO %I (%s) VALUES (%s)', p_table_name, columns, value_sql);
row_count := row_count + 1;
EXCEPTION WHEN OTHERS THEN
skipped_count := skipped_count + 1;
RAISE NOTICE 'Skipped row due to: %', SQLERRM;
END;
END IF;
END LOOP;

result := jsonb_build_object(
'success', true,
'table_name', p_table_name,
'rows_imported', row_count,
'rows_skipped', skipped_count,
'imported_at', NOW()::text
);

RETURN result;
EXCEPTION WHEN OTHERS THEN
RETURN jsonb_build_object(
'success', false,
'error', 'Import failed: ' || SQLERRM
);
END;
$_$;


ALTER FUNCTION "public"."import_table_data"("p_table_name" "text", "p_data" "jsonb", "p_truncate" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_admin"() RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_role VARCHAR;
  v_result BOOLEAN := false;
BEGIN
  -- Use a direct query with auth.uid() check to avoid recursion
  -- SECURITY DEFINER ensures this runs with creator's privileges, bypassing RLS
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
$$;


ALTER FUNCTION "public"."is_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_super_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles 
    WHERE user_id = auth.uid() 
      AND role = 'super_admin'
      AND is_active = true
  );
$$;


ALTER FUNCTION "public"."is_super_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."log_audit"("p_table_name" character varying, "p_record_id" "uuid", "p_action" character varying, "p_old_values" "jsonb", "p_new_values" "jsonb", "p_user_id" "uuid", "p_description" "text") RETURNS "void"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_user_name VARCHAR(200);
BEGIN
    -- Get user name
    SELECT full_name INTO v_user_name 
    FROM user_profiles WHERE id = p_user_id;
    
    INSERT INTO audit_log (
        table_name, record_id, action, old_values, new_values,
        user_id, user_name, ip_address, description
    ) VALUES (
        p_table_name, p_record_id, p_action, p_old_values, p_new_values,
        p_user_id, v_user_name, inet_client_addr(), p_description
    );
END;
$$;


ALTER FUNCTION "public"."log_audit"("p_table_name" character varying, "p_record_id" "uuid", "p_action" character varying, "p_old_values" "jsonb", "p_new_values" "jsonb", "p_user_id" "uuid", "p_description" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."log_employee_change"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        INSERT INTO employee_audit_log (employee_id, action_type, field_name, old_value, new_value, changed_by)
        SELECT
            NEW.id,
            TG_OP,
            key,
            OLD.raw_user_meta_data->>key,
            NEW.raw_user_meta_data->>key,
            NEW.updated_by
        FROM jsonb_each_text(to_jsonb(OLD)) AS old_row(key, val)
        JOIN jsonb_each_text(to_jsonb(NEW)) AS new_row(key, val) USING (key)
        WHERE OLD.raw_user_meta_data->>key IS DISTINCT FROM NEW.raw_user_meta_data->>key;
    END IF;
    RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."log_employee_change"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."process_cash_sale_with_excess"("p_sale_id" "uuid", "p_customer_id" "uuid", "p_total_amount" numeric, "p_amount_received" numeric, "p_payment_method" character varying, "p_payment_method_id" "uuid", "p_reference_number" character varying, "p_branch_id" "uuid", "p_created_by" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_journal_entry_id UUID;
    v_change_amount DECIMAL(12,2);
    v_cash_surplus_id UUID;
    v_receivables_account_id UUID;
    v_cash_account_id UUID;
    v_surplus_account_id UUID;
    v_sales_revenue_account_id UUID;
    v_items JSONB;
BEGIN
    v_change_amount := p_amount_received - p_total_amount;
    
    -- Get default account IDs (these should be configured per branch)
    -- Accounts Receivable (1101)
    SELECT id INTO v_receivables_account_id 
    FROM chart_of_accounts 
    WHERE account_code = '1101' AND (branch_id = p_branch_id OR branch_id IS NULL)
    LIMIT 1;
    
    -- Cash (1102)
    SELECT id INTO v_cash_account_id 
    FROM chart_of_accounts 
    WHERE account_code = '1102' AND (branch_id = p_branch_id OR branch_id IS NULL)
    LIMIT 1;
    
    -- Change to Customer / Cash Surplus (4450)
    SELECT id INTO v_surplus_account_id 
    FROM chart_of_accounts 
    WHERE account_code = '4450' AND (branch_id = p_branch_id OR branch_id IS NULL)
    LIMIT 1;
    
    -- Sales Revenue (4101)
    SELECT id INTO v_sales_revenue_account_id 
    FROM chart_of_accounts 
    WHERE account_code = '4101' AND (branch_id = p_branch_id OR branch_id IS NULL)
    LIMIT 1;
    
    -- 1. Create cash surplus record if excess payment exists
    IF v_change_amount > 0 THEN
        INSERT INTO cash_surplus (
            sale_id, customer_id, original_amount, due_amount,
            surplus_amount, payment_method, payment_method_id,
            reference_number, status, branch_id, created_by
        ) VALUES (
            p_sale_id, p_customer_id, p_amount_received, p_total_amount,
            v_change_amount, p_payment_method, p_payment_method_id,
            p_reference_number, 'active', p_branch_id, p_created_by
        ) RETURNING id INTO v_cash_surplus_id;
    END IF;
    
    -- 2. Create journal entry for the SALE (not the full payment)
    -- Debit: Cash (actual amount received - change)
    -- Credit: Sales Revenue
    
    v_items := jsonb_build_array(
        jsonb_build_object(
            'account_id', v_cash_account_id,
            'debit_amount', p_total_amount,  -- Only record the due amount as cash received
            'credit_amount', 0,
            'description', 'Cash Received from Customer',
            'reference_id', p_sale_id,
            'reference_type', 'sale',
            'line_number', 1
        ),
        jsonb_build_object(
            'account_id', v_sales_revenue_account_id,
            'debit_amount', 0,
            'credit_amount', p_total_amount,
            'description', 'Sales Revenue - Cash Sale',
            'reference_id', p_sale_id,
            'reference_type', 'sale',
            'line_number', 2
        )
    );
    
    v_journal_entry_id := create_journal_entry(
        CURRENT_DATE,
        'Cash Sale - Invoice ' || p_reference_number,
        p_reference_number,
        p_branch_id,
        p_created_by,
        v_items
    );
    
    -- 3. If there's excess, record it separately in cash surplus liability
    IF v_change_amount > 0 AND v_cash_surplus_id IS NOT NULL THEN
        -- This is the change held for customer - not recorded as revenue
        -- It will be tracked in cash_surplus table
        INSERT INTO journal_entry_lines (
            journal_entry_id, account_id, debit_amount, credit_amount,
            description, reference_id, reference_type, line_number
        ) VALUES (
            v_journal_entry_id,
            v_surplus_account_id,
            v_change_amount,  -- Debit the surplus account
            0,
            'Change to Customer - Held by cashier',
            v_cash_surplus_id,
            'cash_surplus',
            3
        );
    END IF;
    
    RETURN v_journal_entry_id;
END;
$$;


ALTER FUNCTION "public"."process_cash_sale_with_excess"("p_sale_id" "uuid", "p_customer_id" "uuid", "p_total_amount" numeric, "p_amount_received" numeric, "p_payment_method" character varying, "p_payment_method_id" "uuid", "p_reference_number" character varying, "p_branch_id" "uuid", "p_created_by" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."process_sale_with_accounting"("p_sale_type" character varying, "p_total_amount" numeric, "p_down_payment" numeric, "p_amount_received" numeric, "p_customer_id" "uuid", "p_customer_name" character varying, "p_store_id" "uuid", "p_items" "jsonb", "p_payment_method" character varying DEFAULT NULL::character varying, "p_created_by" "uuid" DEFAULT NULL::"uuid", "p_due_date" "date" DEFAULT NULL::"date", "p_months" integer DEFAULT 1) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
    v_sale_id UUID;
    v_invoice_number VARCHAR(50);
    v_journal_entry_id UUID;
    v_cash_surplus_id UUID;
    v_change_amount DECIMAL(12,2);
    v_employee_id UUID;

    -- Account IDs
    v_cash_account_id UUID;
    v_sales_revenue_account_id UUID;
    v_receivables_account_id UUID;
    v_surplus_account_id UUID;
    v_inventory_account_id UUID;
    v_cogs_account_id UUID;

    v_item JSONB;
    v_line_number INTEGER := 1;
    v_items_array JSONB := jsonb_build_array();
    v_total_cogs DECIMAL(12,2) := 0;

BEGIN
    -- 0. Resolve employee_id from created_by (auth.users -> employees.user_id)
    SELECT id INTO v_employee_id FROM employees WHERE user_id = p_created_by LIMIT 1;

    -- 1. Generate invoice number based on store and sale type
    DECLARE
        v_cash_prefix VARCHAR(5) DEFAULT 'C';
        v_laybuy_prefix VARCHAR(5) DEFAULT 'N';
        v_daily_counter INTEGER;
        v_laybuy_counter INTEGER;
        v_date_str VARCHAR(8);
        v_today DATE;
        v_last_cash_date DATE;
    BEGIN
        v_today := CURRENT_DATE;
        v_date_str := TO_CHAR(v_today, 'DDMMYYYY');

        IF p_store_id IS NOT NULL THEN
            SELECT
                COALESCE(cash_invoice_prefix, 'C'),
                COALESCE(laybuy_invoice_prefix, 'N'),
                COALESCE(cash_daily_counter, 1),
                COALESCE(laybuy_counter, 1),
                last_cash_date
            INTO v_cash_prefix, v_laybuy_prefix, v_daily_counter, v_laybuy_counter, v_last_cash_date
            FROM stores WHERE id = p_store_id;

            IF v_last_cash_date IS NULL OR v_last_cash_date <> v_today THEN
                v_daily_counter := 1;
            END IF;
        END IF;

        IF p_sale_type = 'cash' THEN
            v_invoice_number := v_cash_prefix || v_date_str || '-' || LPAD(v_daily_counter::text, 4, '0');
            UPDATE stores SET
                cash_daily_counter = COALESCE(cash_daily_counter, 1) + 1,
                last_cash_date = v_today
            WHERE id = p_store_id;
        ELSE
            v_invoice_number := v_laybuy_prefix || '-' || LPAD(v_laybuy_counter::text, 5, '0');
            UPDATE stores SET laybuy_counter = COALESCE(laybuy_counter, 1) + 1 WHERE id = p_store_id;
        END IF;
    END;

    -- 2. Get GL account IDs
    SELECT id INTO v_cash_account_id FROM chart_of_accounts WHERE account_code = '1102' LIMIT 1;
    SELECT id INTO v_sales_revenue_account_id FROM chart_of_accounts WHERE account_code = '4101' LIMIT 1;
    SELECT id INTO v_receivables_account_id FROM chart_of_accounts WHERE account_code = '1101' LIMIT 1;
    SELECT id INTO v_surplus_account_id FROM chart_of_accounts WHERE account_code = '4450' LIMIT 1;
    SELECT id INTO v_inventory_account_id FROM chart_of_accounts WHERE account_code = '1201' LIMIT 1;
    SELECT id INTO v_cogs_account_id FROM chart_of_accounts WHERE account_code = '5101' LIMIT 1;

    -- 3. Create the sale record (now with employee_id)
    INSERT INTO sales (
        invoice_number,
        sale_type,
        customer_id,
        customer_name,
        total_amount,
        paid_amount,
        remaining_amount,
        down_payment,
        status,
        store_id,
        created_by,
        employee_id,
        payment_method
    ) VALUES (
        v_invoice_number,
        p_sale_type,
        p_customer_id,
        p_customer_name,
        p_total_amount,
        CASE WHEN p_sale_type = 'cash' THEN p_total_amount ELSE p_down_payment END,
        CASE WHEN p_sale_type = 'cash' THEN 0 ELSE p_total_amount - p_down_payment END,
        CASE WHEN p_sale_type = 'installment' THEN p_down_payment ELSE p_total_amount END,
        CASE WHEN p_sale_type = 'cash' THEN 'completed' ELSE 'pending' END,
        p_store_id,
        p_created_by,
        v_employee_id,
        p_payment_method
    ) RETURNING id INTO v_sale_id;

    -- 4. Create sale items and calculate COGS
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
        INSERT INTO sale_items (
            sale_id,
            product_id,
            product_name,
            quantity,
            unit_price,
            total_price,
            store_id
        ) VALUES (
            v_sale_id,
            (v_item->>'product_id')::uuid,
            v_item->>'product_name',
            (v_item->>'qty')::integer,
            (v_item->>'price')::decimal,
            (v_item->>'subtotal')::decimal,
            p_store_id
        );

        v_total_cogs := v_total_cogs + ((v_item->>'subtotal')::decimal * 0.5);
    END LOOP;

    -- 5. Handle cash surplus if amount received > total
    IF p_sale_type = 'cash' AND p_amount_received IS NOT NULL AND p_amount_received > p_total_amount THEN
        v_change_amount := p_amount_received - p_total_amount;

        IF v_change_amount > 0 THEN
            INSERT INTO cash_surplus (
                sale_id,
                customer_id,
                customer_name,
                amount,
                reason,
                store_id,
                created_by
            ) VALUES (
                v_sale_id,
                p_customer_id,
                p_customer_name || ' (Change)',
                v_change_amount,
                'Change return for sale',
                p_store_id,
                p_created_by
            ) RETURNING id INTO v_cash_surplus_id;
        END IF;
    END IF;

    -- 6. Create journal entry
    v_journal_entry_id := gen_random_uuid();
    INSERT INTO journal_entries (
        id, entry_date, description, reference_number, branch_id, created_by, status
    ) VALUES (
        v_journal_entry_id,
        CURRENT_DATE,
        CASE WHEN p_sale_type = 'cash' THEN 'Cash Sale' ELSE 'Installment Sale' END,
        v_invoice_number,
        p_store_id,
        p_created_by,
        'posted'
    );

    -- 7. Create journal entry lines
    -- Debit: Cash (for cash) or Receivables (for installment)
    v_items_array := jsonb_build_array();

    IF p_sale_type = 'cash' THEN
        v_items_array := v_items_array || jsonb_build_object(
            'account_id', v_cash_account_id,
            'debit', p_total_amount,
            'credit', 0,
            'description', 'Cash received for sale ' || v_invoice_number
        );
    ELSE
        -- Debit receivables for the remaining amount
        IF p_down_payment > 0 THEN
            v_items_array := v_items_array || jsonb_build_object(
                'account_id', v_cash_account_id,
                'debit', p_down_payment,
                'credit', 0,
                'description', 'Down payment for installment ' || v_invoice_number
            );
        END IF;
        v_items_array := v_items_array || jsonb_build_object(
            'account_id', v_receivables_account_id,
            'debit', p_total_amount - p_down_payment,
            'credit', 0,
            'description', 'Receivable for installment ' || v_invoice_number
        );
    END IF;

    -- Credit: Sales Revenue
    v_items_array := v_items_array || jsonb_build_object(
        'account_id', v_sales_revenue_account_id,
        'debit', 0,
        'credit', p_total_amount,
        'description', 'Revenue for ' || v_invoice_number
    );

    -- If cash surplus exists, record it
    IF v_cash_surplus_id IS NOT NULL THEN
        v_items_array := v_items_array || jsonb_build_object(
            'account_id', v_surplus_account_id,
            'debit', 0,
            'credit', v_change_amount,
            'description', 'Change given to customer for ' || v_invoice_number
        );
    END IF;

    -- Insert journal entry lines
    INSERT INTO journal_entry_lines (
        journal_entry_id, account_id, debit, credit, description, line_number
    )
    SELECT
        v_journal_entry_id,
        (item->>'account_id')::uuid,
        (item->>'debit')::decimal,
        (item->>'credit')::decimal,
        item->>'description',
        v_line_number + row_number() OVER () - 1
    FROM jsonb_array_elements(v_items_array) AS item;

    -- 8. Create installment record if installment sale
    IF p_sale_type = 'installment' THEN
        DECLARE
            v_remaining DECIMAL(12,2) := p_total_amount - p_down_payment;
            v_monthly DECIMAL(12,2) := v_remaining / NULLIF(p_months, 0);
            v_first_due DATE;
        BEGIN
            v_first_due := COALESCE(p_due_date, CURRENT_DATE + INTERVAL '1 month');

            INSERT INTO installments (
                sale_id,
                customer_id,
                customer_name,
                total_amount,
                paid_amount,
                remaining_amount,
                installment_amount,
                number_of_months,
                months_paid,
                start_date,
                end_date,
                next_due_date,
                due_day,
                status,
                store_id,
                created_by
            ) VALUES (
                v_sale_id,
                p_customer_id,
                p_customer_name,
                p_total_amount,
                p_down_payment,
                v_remaining,
                ROUND(v_monthly, 2),
                p_months,
                CASE WHEN p_down_payment > 0 THEN 1 ELSE 0 END,
                CURRENT_DATE,
                CURRENT_DATE + (p_months || ' months')::INTERVAL,
                v_first_due,
                EXTRACT(DAY FROM v_first_due),
                CASE WHEN v_remaining <= 0 THEN 'completed' ELSE 'pending' END,
                p_store_id,
                p_created_by
            );
        END;
    END IF;

    RETURN v_sale_id;
END;
$$;


ALTER FUNCTION "public"."process_sale_with_accounting"("p_sale_type" character varying, "p_total_amount" numeric, "p_down_payment" numeric, "p_amount_received" numeric, "p_customer_id" "uuid", "p_customer_name" character varying, "p_store_id" "uuid", "p_items" "jsonb", "p_payment_method" character varying, "p_created_by" "uuid", "p_due_date" "date", "p_months" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."receive_stock"("p_product_id" "uuid", "p_store_id" "uuid", "p_quantity" integer, "p_unit_cost" numeric DEFAULT 0, "p_reference" character varying DEFAULT NULL::character varying, "p_supplier" character varying DEFAULT NULL::character varying, "p_notes" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
    v_tx_id UUID;
    v_prev_qty INTEGER;
    v_new_qty INTEGER;
BEGIN
    -- Get current stock
    SELECT COALESCE(stock_quantity, 0) INTO v_prev_qty
    FROM product_stock WHERE product_id = p_product_id AND store_id = p_store_id;

    IF v_prev_qty IS NULL THEN
        v_prev_qty := 0;
        INSERT INTO product_stock (product_id, store_id, stock_quantity)
        VALUES (p_product_id, p_store_id, p_quantity);
        v_new_qty := p_quantity;
    ELSE
        v_new_qty := v_prev_qty + p_quantity;
        UPDATE product_stock SET stock_quantity = v_new_qty, updated_at = NOW()
        WHERE product_id = p_product_id AND store_id = p_store_id;
    END IF;

    -- Also update products table
    UPDATE products SET stock_quantity = COALESCE(stock_quantity, 0) + p_quantity WHERE id = p_product_id;

    -- Record transaction
    INSERT INTO stock_transactions (
        product_id, store_id, transaction_type, quantity,
        previous_quantity, new_quantity, unit_cost,
        total_cost, reference_number, supplier_name, notes
    ) VALUES (
        p_product_id, p_store_id, 'receive', p_quantity,
        v_prev_qty, v_new_qty, p_unit_cost,
        p_unit_cost * p_quantity, p_reference, p_supplier, p_notes
    ) RETURNING id INTO v_tx_id;

    RETURN v_tx_id;
END;
$$;


ALTER FUNCTION "public"."receive_stock"("p_product_id" "uuid", "p_store_id" "uuid", "p_quantity" integer, "p_unit_cost" numeric, "p_reference" character varying, "p_supplier" character varying, "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_actual_cash"("p_store_id" "uuid", "p_register_date" "date", "p_actual_cash" numeric, "p_notes" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
    v_expected_cash DECIMAL(12,2) := 0;
    v_difference DECIMAL(12,2) := 0;
    v_status VARCHAR(20) := 'pending';
BEGIN
    -- Get expected cash
    SELECT expected_cash INTO v_expected_cash
    FROM daily_cash_register
    WHERE store_id = p_store_id
    AND register_date = p_register_date;

    -- Calculate difference
    v_difference := p_actual_cash - COALESCE(v_expected_cash, 0);

    -- Determine status
    IF v_difference = 0 THEN
        v_status := 'reconciled';
    ELSIF v_difference > 0 THEN
        v_status := 'discrepancy'; -- Extra cash
    ELSE
        v_status := 'discrepancy'; -- Missing cash
    END IF;

    -- Update daily cash register
    UPDATE daily_cash_register SET
        actual_cash = p_actual_cash,
        difference = v_difference,
        status = v_status,
        notes = p_notes,
        updated_at = NOW()
    WHERE store_id = p_store_id
    AND register_date = p_register_date;
END;
$$;


ALTER FUNCTION "public"."record_actual_cash"("p_store_id" "uuid", "p_register_date" "date", "p_actual_cash" numeric, "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_actual_deposit"("p_date" "date", "p_store_id" "uuid", "p_employee_id" "uuid", "p_actual_deposit" numeric, "p_notes" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_reconciliation_id UUID;
    v_employee_name VARCHAR;
    v_expected DECIMAL;
    v_difference DECIMAL;
BEGIN
    -- Get employee name
    SELECT COALESCE(raw_user_meta_data->>'full_name', email) INTO v_employee_name
    FROM auth.users WHERE id = p_employee_id;
    
    -- Calculate expected deposit
    SELECT expected_deposit INTO v_expected
    FROM calculate_daily_reconciliation(p_date, p_store_id, p_employee_id)
    LIMIT 1;
    
    -- Calculate difference
    v_difference := p_actual_deposit - COALESCE(v_expected, 0);
    
    -- Insert or update reconciliation record
    INSERT INTO daily_reconciliation (
        reconciliation_date, store_id, employee_id, employee_name,
        cash_sales, card_sales, transfer_sales, installment_sales, total_sales,
        cash_collections, card_collections, transfer_collections, total_collections,
        total_expenses, expected_deposit, actual_deposit, deposit_difference,
        status, notes
    )
    SELECT 
        p_date, p_store_id, p_employee_id, v_employee_name,
        cash_sales, card_sales, transfer_sales, installment_sales, total_sales,
        cash_collections, card_collections, transfer_collections, total_collections,
        total_expenses, expected_deposit, p_actual_deposit, v_difference,
        CASE 
            WHEN ABS(v_difference) < 0.01 THEN 'reconciled'
            ELSE 'discrepancy'
        END,
        p_notes
    FROM calculate_daily_reconciliation(p_date, p_store_id, p_employee_id)
    ON CONFLICT (reconciliation_date, store_id, employee_id)
    DO UPDATE SET
        actual_deposit = p_actual_deposit,
        deposit_difference = v_difference,
        status = CASE 
            WHEN ABS(v_difference) < 0.01 THEN 'reconciled'
            ELSE 'discrepancy'
        END,
        notes = p_notes,
        updated_at = NOW()
    RETURNING id INTO v_reconciliation_id;
    
    RETURN v_reconciliation_id;
END;
$$;


ALTER FUNCTION "public"."record_actual_deposit"("p_date" "date", "p_store_id" "uuid", "p_employee_id" "uuid", "p_actual_deposit" numeric, "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_daily_reconciliation"("p_branch_id" "uuid", "p_reconciliation_date" "date", "p_cashier_id" "uuid", "p_supervisor_id" "uuid", "p_system_cash_sales" numeric, "p_system_card_sales" numeric, "p_system_transfer_sales" numeric, "p_system_installment_collections" numeric, "p_actual_cash_remitted" numeric, "p_actual_card_remitted" numeric, "p_actual_transfer_remitted" numeric, "p_notes" "text") RETURNS "uuid"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_system_total DECIMAL(15,2);
    v_actual_total DECIMAL(15,2);
    v_total_difference DECIMAL(15,2);
    v_difference_percentage DECIMAL(5,2);
    v_record_id UUID;
BEGIN
    -- Calculate totals
    v_system_total := p_system_cash_sales + p_system_card_sales + 
                      p_system_transfer_sales + p_system_installment_collections;
    v_actual_total := p_actual_cash_remitted + p_actual_card_remitted + p_actual_transfer_remitted;
    v_total_difference := v_actual_total - v_system_total;
    
    -- Calculate percentage
    v_difference_percentage := CASE 
        WHEN v_system_total > 0 
        THEN (v_total_difference / v_system_total) * 100 
        ELSE 0 
    END;
    
    -- Insert reconciliation record
    INSERT INTO reconciliation_records (
        branch_id, reconciliation_date, cashier_id, supervisor_id,
        system_cash_sales, system_card_sales, system_transfer_sales,
        system_installment_collections, system_total_collected,
        actual_cash_remitted, actual_card_remitted, actual_transfer_remitted,
        actual_total_remitted,
        cash_difference, card_difference, transfer_difference,
        total_difference, difference_percentage,
        status, notes
    ) VALUES (
        p_branch_id, p_reconciliation_date, p_cashier_id, p_supervisor_id,
        p_system_cash_sales, p_system_card_sales, p_system_transfer_sales,
        p_system_installment_collections, v_system_total,
        p_actual_cash_remitted, p_actual_card_remitted, p_actual_transfer_remitted,
        v_actual_total,
        p_actual_cash_remitted - p_system_cash_sales,
        p_actual_card_remitted - p_system_card_sales,
        p_actual_transfer_remitted - p_system_transfer_sales,
        v_total_difference, v_difference_percentage,
        CASE WHEN v_total_difference = 0 THEN 'reconciled' ELSE 'discrepancy' END,
        p_notes
    ) RETURNING id INTO v_record_id;
    
    -- Update daily collections status
    UPDATE daily_collections 
    SET updated_at = NOW()
    WHERE branch_id = p_branch_id AND collection_date = p_reconciliation_date;
    
    RETURN v_record_id;
END;
$$;


ALTER FUNCTION "public"."record_daily_reconciliation"("p_branch_id" "uuid", "p_reconciliation_date" "date", "p_cashier_id" "uuid", "p_supervisor_id" "uuid", "p_system_cash_sales" numeric, "p_system_card_sales" numeric, "p_system_transfer_sales" numeric, "p_system_installment_collections" numeric, "p_actual_cash_remitted" numeric, "p_actual_card_remitted" numeric, "p_actual_transfer_remitted" numeric, "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_deposit"("p_employee_id" "uuid", "p_store_id" "uuid", "p_deposit_date" "date", "p_deposit_amount" numeric, "p_deposit_method" character varying, "p_reference_number" character varying, "p_bank_name" character varying, "p_notes" "text", "p_created_by" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_deposit_id UUID;
BEGIN
    INSERT INTO deposit_records (
        employee_id,
        store_id,
        deposit_date,
        deposit_amount,
        deposit_method,
        reference_number,
        bank_name,
        notes,
        created_by,
        status
    ) VALUES (
        p_employee_id,
        p_store_id,
        p_deposit_date,
        p_deposit_amount,
        p_deposit_method,
        p_reference_number,
        p_bank_name,
        p_notes,
        p_created_by,
        'pending'
    )
    RETURNING id INTO v_deposit_id;
    
    -- Update daily summary with actual deposit
    UPDATE employee_daily_summary
    SET actual_deposit = actual_deposit + p_deposit_amount,
        deposit_difference = (actual_deposit + p_deposit_amount) - expected_deposit,
        status = CASE 
            WHEN ((actual_deposit + p_deposit_amount) - expected_deposit) = 0 THEN 'reconciled'
            ELSE status
        END,
        updated_at = NOW()
    WHERE employee_id = p_employee_id
    AND store_id = p_store_id
    AND work_date = p_deposit_date;
    
    RETURN v_deposit_id;
END;
$$;


ALTER FUNCTION "public"."record_deposit"("p_employee_id" "uuid", "p_store_id" "uuid", "p_deposit_date" "date", "p_deposit_amount" numeric, "p_deposit_method" character varying, "p_reference_number" character varying, "p_bank_name" character varying, "p_notes" "text", "p_created_by" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_installment_payment"("p_installment_id" "uuid", "p_amount" numeric, "p_payment_method" character varying DEFAULT 'cash'::character varying, "p_received_by_name" character varying DEFAULT NULL::character varying, "p_reference" character varying DEFAULT NULL::character varying, "p_notes" "text" DEFAULT NULL::"text", "p_store_id" "uuid" DEFAULT NULL::"uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
    v_payment_id UUID;
    v_current_paid NUMERIC;
    v_total NUMERIC;
    v_new_paid NUMERIC;
    v_new_remaining NUMERIC;
    v_months_total INTEGER;
    v_installment_amount NUMERIC;
    v_new_months_paid INTEGER;
    v_sale_id UUID;
    v_store_id UUID;
BEGIN
    -- Get installment details
    SELECT paid_amount, total_amount, number_of_months, installment_amount, sale_id
    INTO v_current_paid, v_total, v_months_total, v_installment_amount, v_sale_id
    FROM installments WHERE id = p_installment_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Installment not found';
    END IF;

    -- Use provided store_id or get from sale
    IF p_store_id IS NOT NULL THEN
        v_store_id := p_store_id;
    ELSE
        SELECT store_id INTO v_store_id
        FROM sales WHERE id = v_sale_id;
    END IF;

    v_new_paid := COALESCE(v_current_paid, 0) + p_amount;
    v_new_remaining := GREATEST(v_total - v_new_paid, 0);
    v_new_months_paid := CASE
        WHEN v_installment_amount > 0 THEN LEAST(FLOOR(v_new_paid / v_installment_amount)::INTEGER, v_months_total)
        ELSE 0
    END;

    -- Insert payment record with store_id
    INSERT INTO installment_payments (
        installment_id, amount, payment_method, payment_date,
        received_by_name, reference_number, notes, store_id
    ) VALUES (
        p_installment_id, p_amount, p_payment_method, CURRENT_DATE,
        p_received_by_name, p_reference, p_notes, v_store_id
    ) RETURNING id INTO v_payment_id;

    -- Update installment
    UPDATE installments SET
        paid_amount = v_new_paid,
        remaining_amount = v_new_remaining,
        months_paid = v_new_months_paid,
        status = CASE
            WHEN v_new_remaining <= 0 THEN 'completed'
            WHEN v_new_paid > 0 THEN 'partial'
            ELSE 'pending'
        END,
        updated_at = NOW()
    WHERE id = p_installment_id;

    -- Update sale paid_amount and remaining
    UPDATE sales SET
        paid_amount = COALESCE(paid_amount, 0) + p_amount,
        remaining_amount = GREATEST(COALESCE(remaining_amount, 0) - p_amount, 0),
        status = CASE WHEN GREATEST(COALESCE(remaining_amount, 0) - p_amount, 0) <= 0 THEN 'completed' ELSE status END,
        updated_at = NOW()
    WHERE id = v_sale_id;

    -- Accounting entry creation
    DECLARE
        v_debit_account_id UUID;
        v_receivables_account_id UUID;
        v_journal_items JSONB;
        v_invoice_number TEXT;
    BEGIN
        -- Get payment method account from payment_methods table (preferred)
        SELECT ledger_account_id INTO v_debit_account_id
        FROM payment_methods
        WHERE name ILIKE p_payment_method OR code ILIKE p_payment_method OR name_ar ILIKE p_payment_method
        LIMIT 1;

        -- Fallback to Cash (1102) if method not found in database or ledger_account_id is null
        IF v_debit_account_id IS NULL THEN
            SELECT id INTO v_debit_account_id FROM chart_of_accounts WHERE account_code = '1102' LIMIT 1;
        END IF;

        -- Get Receivables account (1101)
        SELECT id INTO v_receivables_account_id FROM chart_of_accounts WHERE account_code = '1101' LIMIT 1;

        -- Get invoice number for reference
        SELECT invoice_number INTO v_invoice_number FROM sales WHERE id = v_sale_id;

        -- Only attempt to create entry if we have the accounts
        IF v_debit_account_id IS NOT NULL AND v_receivables_account_id IS NOT NULL THEN
            v_journal_items := jsonb_build_array(
                jsonb_build_object(
                    'account_id', v_debit_account_id,
                    'debit_amount', p_amount,
                    'credit_amount', 0,
                    'description', 'Installment payment received - ' || COALESCE(v_invoice_number, ''),
                    'reference_id', v_payment_id,
                    'reference_type', 'payment',
                    'line_number', 1
                ),
                jsonb_build_object(
                    'account_id', v_receivables_account_id,
                    'debit_amount', 0,
                    'credit_amount', p_amount,
                    'description', 'Credit applied to receivables - ' || COALESCE(v_invoice_number, ''),
                    'reference_id', v_payment_id,
                    'reference_type', 'payment',
                    'line_number', 2
                )
            );

            -- Attempt to create journal entry using the security definer function
            -- This function also updates account balances automatically
            PERFORM create_journal_entry(
                CURRENT_DATE,
                'Installment Payment - Invoice ' || COALESCE(v_invoice_number, ''),
                COALESCE(p_reference, v_invoice_number, v_payment_id::text),
                v_store_id,
                NULL,  -- Could pass in user id if available in params
                v_journal_items
            );
        END IF;
    EXCEPTION WHEN OTHERS THEN
        -- If accounting fails, we still allow the payment record to stand
        RAISE NOTICE 'Installment payment accounting failed: %', SQLERRM;
    END;

    RETURN v_payment_id;
END;
$$;


ALTER FUNCTION "public"."record_installment_payment"("p_installment_id" "uuid", "p_amount" numeric, "p_payment_method" character varying, "p_received_by_name" character varying, "p_reference" character varying, "p_notes" "text", "p_store_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."refresh_daily_financial_summary"("p_store_id" "uuid", "p_summary_date" "date") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
    v_summary RECORD;
    v_prev_date DATE := p_summary_date - 1;
    v_opening_bal NUMERIC(15,2) := 0;
BEGIN
    -- Get opening balance from previous day
    SELECT actual_cash INTO v_opening_bal
    FROM daily_financial_summary
    WHERE store_id = p_store_id AND summary_date = v_prev_date
    LIMIT 1;

    IF v_opening_bal IS NULL THEN
        v_opening_bal := 0;
    END IF;

    -- Get all financial data for the day
    SELECT * INTO v_summary
    FROM get_financial_summary(p_store_id, p_summary_date, p_summary_date, NULL);

    -- Upsert daily summary
    INSERT INTO daily_financial_summary (
        store_id, summary_date,
        opening_balance,
        cash_sales, transfer_sales, card_sales,
        installment_down_payments, collections,
        total_collected,
        expenses, returns,
        handed_over,
        expected_cash, actual_cash,
        missing_amount, more_amount
    ) VALUES (
        p_store_id, p_summary_date,
        v_opening_bal,
        v_summary.total_cash_sales,
        v_summary.total_transfer_sales,
        v_summary.total_card_sales,
        v_summary.total_installdown_payments,
        v_summary.total_collections,
        v_summary.total_cash_sales + v_summary.total_transfer_sales + v_summary.total_card_sales + v_summary.total_installdown_payments + v_summary.total_collections,
        v_summary.total_expenses,
        v_summary.total_returns,
        v_summary.total_handed_over,
        v_summary.expected_cash,
        v_summary.actual_cash,
        v_summary.missing_amount,
        v_summary.more_amount
    )
    ON CONFLICT (store_id, summary_date)
    DO UPDATE SET
        opening_balance = v_opening_bal,
        cash_sales = v_summary.total_cash_sales,
        transfer_sales = v_summary.total_transfer_sales,
        card_sales = v_summary.total_card_sales,
        installment_down_payments = v_summary.total_installdown_payments,
        collections = v_summary.total_collections,
        total_collected = v_summary.total_cash_sales + v_summary.total_transfer_sales + v_summary.total_card_sales + v_summary.total_installdown_payments + v_summary.total_collections,
        expenses = v_summary.total_expenses,
        returns = v_summary.total_returns,
        handed_over = v_summary.total_handed_over,
        expected_cash = v_summary.expected_cash,
        actual_cash = v_summary.actual_cash,
        missing_amount = v_summary.missing_amount,
        more_amount = v_summary.more_amount;
END;
$$;


ALTER FUNCTION "public"."refresh_daily_financial_summary"("p_store_id" "uuid", "p_summary_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reject_stock_count"("p_session_id" "uuid", "p_rejection_reason" "text", "p_rejected_by" "uuid" DEFAULT NULL::"uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    UPDATE stock_count_sessions
    SET status = 'rejected',
        reviewed_by = p_rejected_by,
        reviewed_at = NOW(),
        rejection_reason = p_rejection_reason,
        updated_at = NOW()
    WHERE id = p_session_id;
END;
$$;


ALTER FUNCTION "public"."reject_stock_count"("p_session_id" "uuid", "p_rejection_reason" "text", "p_rejected_by" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reset_full_database"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
    result JSONB;
BEGIN
    -- Try TRUNCATE CASCADE first (most reliable)
    TRUNCATE installment_payments, installments, sale_items, sales, 
             purchase_items, purchases, sales_returns, expenses, 
             daily_cash, product_stock, cash_handovers, journal_entry_items, 
             journal_entries, daily_reconciliation, daily_collections,
             reconciliation_records, stock_transactions, order_requests
    CASCADE;
    
    result := jsonb_build_object(
        'success', true,
        'message', 'Full database reset completed - all data cleared',
        'timestamp', NOW()::text
    );
    
    RETURN result;
EXCEPTION WHEN OTHERS THEN
    -- Fallback to DELETE if TRUNCATE fails
    BEGIN
        DELETE FROM installment_payments WHERE id IS NOT NULL;
        DELETE FROM installments WHERE id IS NOT NULL;
        DELETE FROM sale_items WHERE id IS NOT NULL;
        DELETE FROM sales WHERE id IS NOT NULL;
        DELETE FROM purchase_items WHERE id IS NOT NULL;
        DELETE FROM purchases WHERE id IS NOT NULL;
        DELETE FROM sales_returns WHERE id IS NOT NULL;
        DELETE FROM expenses WHERE id IS NOT NULL;
        DELETE FROM daily_cash WHERE id IS NOT NULL;
        DELETE FROM product_stock WHERE id IS NOT NULL;
        DELETE FROM cash_handovers WHERE id IS NOT NULL;
        DELETE FROM journal_entry_items WHERE id IS NOT NULL;
        DELETE FROM journal_entries WHERE id IS NOT NULL;
        DELETE FROM daily_reconciliation WHERE id IS NOT NULL;
        DELETE FROM daily_collections WHERE id IS NOT NULL;
        DELETE FROM reconciliation_records WHERE id IS NOT NULL;
        DELETE FROM stock_transactions WHERE id IS NOT NULL;
        DELETE FROM order_requests WHERE id IS NOT NULL;
        
        result := jsonb_build_object(
            'success', true,
            'message', 'Full database reset completed (DELETE mode)',
            'timestamp', NOW()::text
        );
        RETURN result;
    EXCEPTION WHEN OTHERS THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'Reset failed: ' || SQLERRM
        );
    END;
END;
$$;


ALTER FUNCTION "public"."reset_full_database"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reset_transaction_data"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
result JSONB;
BEGIN
DELETE FROM installment_payments WHERE true;
DELETE FROM sale_items WHERE true;
DELETE FROM purchase_items WHERE true;
DELETE FROM journal_entry_items WHERE true;
DELETE FROM daily_collections WHERE true;
DELETE FROM reconciliation_records WHERE true;
DELETE FROM stock_transfer_items WHERE true;
DELETE FROM stock_count_entries WHERE true;
DELETE FROM order_request_items WHERE true;
DELETE FROM stock_transactions WHERE true;

DELETE FROM installments WHERE true;
DELETE FROM sales WHERE true;
DELETE FROM purchases WHERE true;
DELETE FROM sales_returns WHERE true;
DELETE FROM expenses WHERE true;
DELETE FROM daily_cash WHERE true;
DELETE FROM cash_handovers WHERE true;
DELETE FROM journal_entries WHERE true;
DELETE FROM daily_reconciliation WHERE true;
DELETE FROM stock_transfers WHERE true;
DELETE FROM stock_count_sessions WHERE true;
DELETE FROM order_requests WHERE true;

DELETE FROM product_stock WHERE true;
DELETE FROM products WHERE true;
DELETE FROM customers WHERE true;
DELETE FROM stores WHERE true;

INSERT INTO stores (name_en, store_category, receive_prefix, is_active)
VALUES ('Main Store', 'main', 'REC', true);

result := jsonb_build_object(
'success', true,
'message', 'Database fully reset!',
'timestamp', NOW()::text
);
RETURN result;
EXCEPTION WHEN OTHERS THEN
BEGIN
TRUNCATE
installment_payments, installments, sale_items, sales,
purchase_items, purchases, sales_returns, expenses,
daily_cash, cash_handovers, journal_entry_items,
journal_entries, daily_reconciliation, daily_collections,
reconciliation_records, stock_transfer_items, stock_transfers,
stock_count_entries, stock_count_sessions, order_request_items,
order_requests, stock_transactions, product_stock, products,
customers, stores
CASCADE;

INSERT INTO stores (name_en, store_category, receive_prefix, is_active)
VALUES ('Main Store', 'main', 'REC', true);

RETURN jsonb_build_object(
'success', true,
'message', 'Database reset via TRUNCATE CASCADE.',
'timestamp', NOW()::text
);
EXCEPTION WHEN OTHERS THEN
RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
END;
$$;


ALTER FUNCTION "public"."reset_transaction_data"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."resolve_notification"("p_notification_id" "uuid", "p_resolved_by" "uuid" DEFAULT NULL::"uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    UPDATE stock_notifications
    SET is_resolved = true, resolved_at = NOW(), resolved_by = p_resolved_by
    WHERE id = p_notification_id;
END;
$$;


ALTER FUNCTION "public"."resolve_notification"("p_notification_id" "uuid", "p_resolved_by" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."revoke_device"("p_device_id" "uuid", "p_revoke" boolean DEFAULT true) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


ALTER FUNCTION "public"."revoke_device"("p_device_id" "uuid", "p_revoke" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."revoke_license"("p_license_key" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


ALTER FUNCTION "public"."revoke_license"("p_license_key" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."submit_stock_count_for_review"("p_session_id" "uuid", "p_counted_by" "uuid" DEFAULT NULL::"uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    UPDATE stock_count_sessions
    SET status = 'pending_approval',
        counted_at = NOW(),
        counted_by = p_counted_by,
        updated_at = NOW()
    WHERE id = p_session_id;
END;
$$;


ALTER FUNCTION "public"."submit_stock_count_for_review"("p_session_id" "uuid", "p_counted_by" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."trigger_journal_audit"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM log_audit(
            TG_TABLE_NAME, NEW.id, 'create',
            NULL, to_jsonb(NEW),
            NEW.created_by, 'Journal entry created'
        );
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        PERFORM log_audit(
            TG_TABLE_NAME, NEW.id, 'update',
            to_jsonb(OLD), to_jsonb(NEW),
            NEW.updated_by, 'Journal entry updated'
        );
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        PERFORM log_audit(
            TG_TABLE_NAME, OLD.id, 'delete',
            to_jsonb(OLD), NULL,
            NULL, 'Journal entry deleted'
        );
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$$;


ALTER FUNCTION "public"."trigger_journal_audit"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."unrevoke_license"("p_license_key" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


ALTER FUNCTION "public"."unrevoke_license"("p_license_key" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_account_balances"("p_journal_entry_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_branch_id UUID;
    v_fiscal_year_id UUID;
    v_period_id UUID;
    v_item RECORD;
BEGIN
    -- Get entry details
    SELECT branch_id, fiscal_year_id, period_id 
    INTO v_branch_id, v_fiscal_year_id, v_period_id
    FROM journal_entries WHERE id = p_journal_entry_id;
    
    -- Process each line item
    FOR v_item IN 
        SELECT account_id, debit_amount, credit_amount
        FROM journal_entry_lines
        WHERE journal_entry_id = p_journal_entry_id
    LOOP
        -- Upsert account balance
        INSERT INTO accounts (
            chart_of_account_id, branch_id, fiscal_year_id, period_id,
            opening_balance, debit_total, credit_total, current_balance,
            last_transaction_date
        )
        SELECT 
            v_item.account_id, v_branch_id, v_fiscal_year_id, v_period_id,
            COALESCE(a.opening_balance, 0),
            COALESCE(a.debit_total, 0) + v_item.debit_amount,
            COALESCE(a.credit_total, 0) + v_item.credit_amount,
            COALESCE(a.opening_balance, 0) + 
            COALESCE(a.debit_total, 0) + v_item.debit_amount - 
            (COALESCE(a.credit_total, 0) + v_item.credit_amount),
            CURRENT_DATE
        FROM chart_of_accounts coa
        LEFT JOIN accounts a ON 
            a.chart_of_account_id = coa.id AND
            a.branch_id = v_branch_id AND
            a.fiscal_year_id = v_fiscal_year_id AND
            a.period_id = v_period_id
        WHERE coa.id = v_item.account_id
        ON CONFLICT (chart_of_account_id, branch_id, fiscal_year_id, period_id) DO UPDATE SET
            debit_total = accounts.debit_total + v_item.debit_amount,
            credit_total = accounts.credit_total + v_item.credit_amount,
            current_balance = accounts.opening_balance + 
                              (accounts.debit_total + v_item.debit_amount) - 
                              (accounts.credit_total + v_item.credit_amount),
            last_transaction_date = CURRENT_DATE,
            updated_at = NOW();
    END LOOP;
END;
$$;


ALTER FUNCTION "public"."update_account_balances"("p_journal_entry_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_daily_cash_register"("p_store_id" "uuid", "p_register_date" "date") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
    v_cash_sales DECIMAL(12,2) := 0;
    v_cash_collections DECIMAL(12,2) := 0;
    v_cash_expenses DECIMAL(12,2) := 0;
    v_expected_cash DECIMAL(12,2) := 0;
    v_opening_balance DECIMAL(12,2) := 0;
BEGIN
    -- Get cash sales for the date
    SELECT COALESCE(SUM(total_amount), 0) INTO v_cash_sales
    FROM sales
    WHERE store_id = p_store_id
    AND DATE(created_at) = p_register_date
    AND LOWER(payment_method) = 'cash'
    AND status != 'cancelled';

    -- Get cash collections for the date
    SELECT COALESCE(SUM(ip.amount), 0) INTO v_cash_collections
    FROM installment_payments ip
    JOIN installments i ON i.id = ip.installment_id
    JOIN sales s ON s.id = i.sale_id
    WHERE s.store_id = p_store_id
    AND ip.payment_date = p_register_date
    AND LOWER(ip.payment_method) = 'cash';

    -- Get cash expenses for the date
    SELECT COALESCE(SUM(amount), 0) INTO v_cash_expenses
    FROM expenses
    WHERE store_id = p_store_id
    AND expense_date = p_register_date
    AND status = 'approved';

    -- Get opening balance from previous day
    SELECT COALESCE(actual_cash, 0) INTO v_opening_balance
    FROM daily_cash_register
    WHERE store_id = p_store_id
    AND register_date = p_register_date - INTERVAL '1 day'
    LIMIT 1;

    -- Calculate expected cash
    v_expected_cash := v_opening_balance + v_cash_sales + v_cash_collections - v_cash_expenses;

    -- Insert or update daily cash register
    INSERT INTO daily_cash_register (
        store_id, register_date, opening_balance,
        cash_sales, cash_collections, cash_expenses,
        expected_cash, actual_cash, difference, status
    ) VALUES (
        p_store_id, p_register_date, v_opening_balance,
        v_cash_sales, v_cash_collections, v_cash_expenses,
        v_expected_cash, 0, -v_expected_cash, 'pending'
    )
    ON CONFLICT (store_id, register_date)
    DO UPDATE SET
        opening_balance = v_opening_balance,
        cash_sales = v_cash_sales,
        cash_collections = v_cash_collections,
        cash_expenses = v_cash_expenses,
        expected_cash = v_expected_cash,
        difference = daily_cash_register.actual_cash - v_expected_cash,
        updated_at = NOW();
END;
$$;


ALTER FUNCTION "public"."update_daily_cash_register"("p_store_id" "uuid", "p_register_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_daily_cash_register_enhanced"("p_store_id" "uuid", "p_register_date" "date") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
    v_cash_sales DECIMAL(12,2) := 0;
    v_cash_collections DECIMAL(12,2) := 0;
    v_cash_expenses DECIMAL(12,2) := 0;
    v_expected_cash DECIMAL(12,2) := 0;
    v_opening_balance DECIMAL(12,2) := 0;
BEGIN
    SELECT COALESCE(SUM(total_amount), 0) INTO v_cash_sales
    FROM sales s
    LEFT JOIN payment_methods pm ON LOWER(s.payment_method) = LOWER(pm.name)
    WHERE s.store_id = p_store_id
    AND DATE(s.created_at) = p_register_date
    AND (LOWER(s.payment_method) = 'cash' OR pm.type = 'cash_like')
    AND s.status != 'cancelled';

    SELECT COALESCE(SUM(ip.amount), 0) INTO v_cash_collections
    FROM installment_payments ip
    JOIN installments i ON i.id = ip.installment_id
    JOIN sales s ON s.id = i.sale_id
    LEFT JOIN payment_methods pm ON LOWER(ip.payment_method) = LOWER(pm.name)
    WHERE s.store_id = p_store_id
    AND ip.payment_date = p_register_date
    AND (LOWER(ip.payment_method) = 'cash' OR pm.type = 'cash_like');

    SELECT COALESCE(SUM(amount), 0) INTO v_cash_expenses
    FROM expenses e
    LEFT JOIN payment_methods pm ON LOWER(e.payment_method) = LOWER(pm.name)
    WHERE e.store_id = p_store_id
    AND e.expense_date = p_register_date
    AND (LOWER(e.payment_method) = 'cash' OR pm.type = 'cash_like' OR e.payment_method IS NULL)
    AND e.status = 'approved';

    v_opening_balance := get_store_opening_balance(p_store_id, p_register_date);
    v_expected_cash := v_opening_balance + v_cash_sales + v_cash_collections - v_cash_expenses;

    INSERT INTO daily_cash_register (
        store_id, register_date, opening_balance,
        cash_sales, cash_collections, cash_expenses,
        expected_cash, actual_cash, difference, status
    ) VALUES (
        p_store_id, p_register_date, v_opening_balance,
        v_cash_sales, v_cash_collections, v_cash_expenses,
        v_expected_cash, 0, -v_expected_cash, 'pending'
    )
    ON CONFLICT (store_id, register_date)
    DO UPDATE SET
        opening_balance = v_opening_balance,
        cash_sales = v_cash_sales,
        cash_collections = v_cash_collections,
        cash_expenses = v_cash_expenses,
        expected_cash = v_expected_cash,
        difference = daily_cash_register.actual_cash - v_expected_cash,
        updated_at = NOW();
END;
$$;


ALTER FUNCTION "public"."update_daily_cash_register_enhanced"("p_store_id" "uuid", "p_register_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_employee_performance"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    -- Delete old daily record for this employee today
    DELETE FROM public.employee_performance
    WHERE employee_id = NEW.employee_id
        AND period_type = 'daily'
        AND period_start = CURRENT_DATE;

    -- Insert updated daily record
    INSERT INTO public.employee_performance (
        employee_id, period_type, period_start, period_end,
        total_sales, sales_count
    )
    SELECT
        NEW.employee_id,
        'daily',
        CURRENT_DATE,
        CURRENT_DATE,
        COALESCE(SUM(s.total_amount), 0),
        COUNT(*)
    FROM public.sales s
    WHERE s.employee_id = NEW.employee_id
        AND s.created_at::date = CURRENT_DATE
        AND s.status = 'completed'
    ON CONFLICT DO NOTHING;

    RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."update_employee_performance"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_installment_due_dates"() RETURNS "void"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_inst RECORD;
    v_due_day INTEGER;
    v_next_due DATE;
    v_today DATE := CURRENT_DATE;
BEGIN
    -- Loop through all installments that need due date update
    FOR v_inst IN 
        SELECT id, start_date, due_day, status, next_due_date 
        FROM installments 
        WHERE status NOT IN ('completed', 'cancelled')
    LOOP
        v_due_day := COALESCE(v_inst.due_day, 1);
        
        -- Calculate next due date based on start_date and due_day
        v_next_due := DATE_TRUNC('month', v_inst.start_date)::DATE + (v_due_day - 1);
        
        -- If next due date is in the past, move to next month
        WHILE v_next_due < v_today LOOP
            v_next_due := v_next_due + INTERVAL '1 month';
        END LOOP;
        
        -- Update the next_due_date
        UPDATE installments 
        SET next_due_date = v_next_due,
            updated_at = NOW()
        WHERE id = v_inst.id;
    END LOOP;
END;
$$;


ALTER FUNCTION "public"."update_installment_due_dates"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_overdue_status"() RETURNS "void"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_today DATE := CURRENT_DATE;
BEGIN
    -- Update status to overdue where next_due_date has passed and not completed
    UPDATE installments 
    SET status = 'overdue',
        updated_at = NOW()
    WHERE status NOT IN ('completed', 'cancelled')
      AND next_due_date IS NOT NULL
      AND next_due_date < v_today;
END;
$$;


ALTER FUNCTION "public"."update_overdue_status"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_tasks_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."update_tasks_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_timestamp"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."update_timestamp"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."validate_product_stock_store"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
BEGIN
  -- Check if store_id is provided
  IF NEW.store_id IS NULL THEN
    RAISE EXCEPTION 'product_stock.store_id cannot be NULL';
  END IF;

  -- Check if store exists
  IF NOT EXISTS (SELECT 1 FROM stores WHERE id = NEW.store_id) THEN
    RAISE EXCEPTION 'Invalid store_id: % - store does not exist', NEW.store_id;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."validate_product_stock_store"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."verify_deposit"("p_deposit_id" "uuid", "p_verified_by" "uuid", "p_status" character varying, "p_notes" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_deposit RECORD;
BEGIN
    -- Get deposit details
    SELECT * INTO v_deposit
    FROM deposit_records
    WHERE id = p_deposit_id;
    
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Deposit not found: %', p_deposit_id;
    END IF;
    
    -- Update deposit status
    UPDATE deposit_records
    SET status = p_status,
        verified_by = p_verified_by,
        verified_at = NOW(),
        notes = COALESCE(p_notes, notes),
        updated_at = NOW()
    WHERE id = p_deposit_id;
    
    -- If verified, update daily summary
    IF p_status = 'verified' THEN
        UPDATE employee_daily_summary
        SET actual_deposit = actual_deposit + v_deposit.deposit_amount,
            deposit_difference = (actual_deposit + v_deposit.deposit_amount) - expected_deposit,
            status = CASE 
                WHEN ((actual_deposit + v_deposit.deposit_amount) - expected_deposit) = 0 THEN 'reconciled'
                WHEN ABS((actual_deposit + v_deposit.deposit_amount) - expected_deposit) <= 1.00 THEN 'reconciled'
                ELSE 'discrepancy'
            END,
            updated_at = NOW()
        WHERE employee_id = v_deposit.employee_id
        AND store_id = v_deposit.store_id
        AND work_date = v_deposit.deposit_date;
    END IF;
END;
$$;


ALTER FUNCTION "public"."verify_deposit"("p_deposit_id" "uuid", "p_verified_by" "uuid", "p_status" character varying, "p_notes" "text") OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."accounting_periods" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "fiscal_year_id" "uuid",
    "period_name" character varying(50) NOT NULL,
    "period_number" integer NOT NULL,
    "start_date" "date" NOT NULL,
    "end_date" "date" NOT NULL,
    "is_closed" boolean DEFAULT false,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."accounting_periods" OWNER TO "postgres";


COMMENT ON TABLE "public"."accounting_periods" IS 'Monthly or quarterly accounting periods within fiscal years';



CREATE TABLE IF NOT EXISTS "public"."accounts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "chart_of_account_id" "uuid",
    "branch_id" "uuid",
    "fiscal_year_id" "uuid",
    "period_id" "uuid",
    "opening_balance" numeric(15,2) DEFAULT 0,
    "debit_total" numeric(15,2) DEFAULT 0,
    "credit_total" numeric(15,2) DEFAULT 0,
    "current_balance" numeric(15,2) DEFAULT 0,
    "last_transaction_date" "date",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."accounts" OWNER TO "postgres";


COMMENT ON TABLE "public"."accounts" IS 'Running balances for each account per period and branch';



CREATE TABLE IF NOT EXISTS "public"."activation_logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "license_key" "text",
    "device_fingerprint" "text",
    "ip_address" "text",
    "status" "text" NOT NULL,
    "fail_reason" "text",
    "metadata" "jsonb" DEFAULT '{}'::"jsonb",
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "activation_logs_status_check" CHECK (("status" = ANY (ARRAY['success'::"text", 'failed'::"text", 'blocked'::"text"])))
);


ALTER TABLE "public"."activation_logs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."audit_log" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "table_name" character varying(100) NOT NULL,
    "record_id" "uuid" NOT NULL,
    "action" character varying(20) NOT NULL,
    "field_changed" character varying(100),
    "old_value" "text",
    "new_value" "text",
    "old_values" "jsonb",
    "new_values" "jsonb",
    "user_id" "uuid",
    "user_name" character varying(200),
    "ip_address" "inet",
    "session_id" character varying(100),
    "description" "text",
    "timestamp" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "audit_log_action_check" CHECK ((("action")::"text" = ANY ((ARRAY['create'::character varying, 'read'::character varying, 'update'::character varying, 'delete'::character varying, 'post'::character varying, 'reverse'::character varying, 'approve'::character varying, 'reject'::character varying])::"text"[])))
);


ALTER TABLE "public"."audit_log" OWNER TO "postgres";


COMMENT ON TABLE "public"."audit_log" IS 'Comprehensive audit trail for all financial modifications';



CREATE TABLE IF NOT EXISTS "public"."cash_handovers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "store_id" "uuid" NOT NULL,
    "employee_id" "uuid" NOT NULL,
    "handover_date" "date" NOT NULL,
    "amount" numeric(15,2) NOT NULL,
    "handover_type" character varying(20) DEFAULT 'admin'::character varying,
    "recipient_id" "uuid",
    "bank_name" character varying(100),
    "reference_number" character varying(100),
    "status" character varying(20) DEFAULT 'pending'::character varying,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "cash_handovers_handover_type_check" CHECK ((("handover_type")::"text" = ANY ((ARRAY['admin'::character varying, 'bank'::character varying])::"text"[]))),
    CONSTRAINT "cash_handovers_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['pending'::character varying, 'accepted'::character varying, 'rejected'::character varying])::"text"[])))
);


ALTER TABLE "public"."cash_handovers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."cash_surplus" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "sale_id" "uuid",
    "customer_id" "uuid",
    "original_amount" numeric(12,2) NOT NULL,
    "due_amount" numeric(12,2) NOT NULL,
    "surplus_amount" numeric(12,2) NOT NULL,
    "payment_method" character varying(20) NOT NULL,
    "payment_method_id" "uuid",
    "reference_number" character varying(50),
    "status" character varying(20) DEFAULT 'active'::character varying NOT NULL,
    "branch_id" "uuid",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "resolved_at" timestamp with time zone,
    CONSTRAINT "cash_surplus_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['active'::character varying, 'refunded'::character varying, 'adjusted'::character varying, 'applied_to_next'::character varying])::"text"[])))
);


ALTER TABLE "public"."cash_surplus" OWNER TO "postgres";


COMMENT ON TABLE "public"."cash_surplus" IS 'Tracks excess payments (change to customer) in cash transactions';



CREATE TABLE IF NOT EXISTS "public"."categories" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" character varying(200) NOT NULL,
    "description" "text",
    "is_active" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "deleted_at" timestamp with time zone
);


ALTER TABLE "public"."categories" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."chart_of_accounts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "account_code" character varying(20) NOT NULL,
    "account_name" character varying(200) NOT NULL,
    "account_name_ar" character varying(200),
    "account_type" character varying(50) NOT NULL,
    "parent_account_id" "uuid",
    "level" integer DEFAULT 1 NOT NULL,
    "is_active" boolean DEFAULT true,
    "is_system_account" boolean DEFAULT false,
    "balance_type" character varying(20) NOT NULL,
    "normal_balance" character varying(20) NOT NULL,
    "initial_balance" numeric(15,2) DEFAULT 0,
    "current_balance" numeric(15,2) DEFAULT 0,
    "branch_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "chart_of_accounts_account_type_check" CHECK ((("account_type")::"text" = ANY ((ARRAY['asset'::character varying, 'liability'::character varying, 'equity'::character varying, 'revenue'::character varying, 'expense'::character varying, 'contra_asset'::character varying, 'contra_liability'::character varying, 'contra_equity'::character varying, 'contra_revenue'::character varying, 'contra_expense'::character varying])::"text"[]))),
    CONSTRAINT "chart_of_accounts_balance_type_check" CHECK ((("balance_type")::"text" = ANY ((ARRAY['debit'::character varying, 'credit'::character varying])::"text"[]))),
    CONSTRAINT "chart_of_accounts_normal_balance_check" CHECK ((("normal_balance")::"text" = ANY ((ARRAY['debit'::character varying, 'credit'::character varying])::"text"[])))
);


ALTER TABLE "public"."chart_of_accounts" OWNER TO "postgres";


COMMENT ON TABLE "public"."chart_of_accounts" IS 'Dynamic Chart of Accounts with branch-level tracking';



CREATE TABLE IF NOT EXISTS "public"."commission_calculations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "employee_id" "uuid" NOT NULL,
    "period_id" "uuid" NOT NULL,
    "total_sales" numeric(12,2) DEFAULT 0 NOT NULL,
    "target_amount" numeric(12,2) DEFAULT 0 NOT NULL,
    "target_percentage" numeric(5,2) DEFAULT 0,
    "commission_rate" numeric(5,2) DEFAULT 0,
    "gross_commission" numeric(12,2) DEFAULT 0,
    "weight" integer DEFAULT 3,
    "total_weights" integer DEFAULT 0,
    "split_percentage" numeric(5,2) DEFAULT 0,
    "split_commission" numeric(12,2) DEFAULT 0,
    "stock_shortage_deduction" numeric(12,2) DEFAULT 0,
    "other_deductions" numeric(12,2) DEFAULT 0,
    "net_commission" numeric(12,2) DEFAULT 0,
    "total_payable" numeric(12,2) DEFAULT 0,
    "status" character varying(20) DEFAULT 'draft'::character varying,
    "calculated_by" "uuid",
    "approved_by" "uuid",
    "paid_at" timestamp with time zone,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "employee_sales" numeric(12,2) DEFAULT 0 NOT NULL,
    "total_store_sales" numeric(12,2) DEFAULT 0 NOT NULL,
    "team_target" numeric(12,2) DEFAULT 0 NOT NULL,
    "employee_target_share" numeric(12,2) DEFAULT 0 NOT NULL,
    "team_achievement_pct" numeric(5,2) DEFAULT 0,
    "split_pct" numeric(5,2) DEFAULT 0,
    CONSTRAINT "commission_calculations_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['draft'::character varying, 'approved'::character varying, 'paid'::character varying, 'cancelled'::character varying])::"text"[])))
);


ALTER TABLE "public"."commission_calculations" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."commission_periods" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" character varying(200) NOT NULL,
    "start_date" "date" NOT NULL,
    "end_date" "date" NOT NULL,
    "is_active" boolean DEFAULT true,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "target_amount" numeric(12,2) DEFAULT 0 NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "deleted_at" timestamp with time zone,
    CONSTRAINT "commission_periods_dates_check" CHECK (("end_date" > "start_date"))
);


ALTER TABLE "public"."commission_periods" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."company_settings" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_name" character varying(255) DEFAULT 'My Company'::character varying NOT NULL,
    "company_address" "text",
    "company_phone" character varying(50),
    "company_email" character varying(255),
    "company_tax_number" character varying(100),
    "receipt_footer" "text",
    "default_print_format" character varying(20) DEFAULT 'normal'::character varying,
    "logo_url" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."company_settings" OWNER TO "postgres";


COMMENT ON TABLE "public"."company_settings" IS 'Stores company information for invoices and receipts';



CREATE TABLE IF NOT EXISTS "public"."currencies" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "code" character varying(3) NOT NULL,
    "name" character varying(100) NOT NULL,
    "symbol" character varying(10) NOT NULL,
    "is_default" boolean DEFAULT false,
    "exchange_rate" numeric(12,6) DEFAULT 1.000000,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."currencies" OWNER TO "postgres";


COMMENT ON TABLE "public"."currencies" IS 'Currency definitions for multi-currency transactions';



CREATE TABLE IF NOT EXISTS "public"."currency_rates" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "from_currency_id" "uuid",
    "to_currency_id" "uuid",
    "exchange_rate" numeric(12,6) NOT NULL,
    "effective_date" "date" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."currency_rates" OWNER TO "postgres";


COMMENT ON TABLE "public"."currency_rates" IS 'Historical exchange rates between currencies';



CREATE TABLE IF NOT EXISTS "public"."customers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" character varying(200) NOT NULL,
    "name_ar" character varying(200),
    "email" character varying(100),
    "phone" character varying(20),
    "address" "text",
    "customer_type" character varying(20) DEFAULT 'regular'::character varying,
    "credit_limit" numeric(12,2) DEFAULT 0,
    "is_active" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "national_id" character varying(50),
    "work_address" "text",
    "phone2" character varying(20),
    "city" character varying(100),
    "notes" "text",
    CONSTRAINT "customers_customer_type_check" CHECK (((("customer_type")::"text" = ANY ((ARRAY['regular'::character varying, 'vip'::character varying, 'bad_payer'::character varying, 'thief'::character varying, 'transferred_to_collections'::character varying])::"text"[])) OR ("customer_type" IS NULL)))
);


ALTER TABLE "public"."customers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."daily_cash" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "store_id" "uuid",
    "date" "date" NOT NULL,
    "opening_balance" numeric(12,2) DEFAULT 0,
    "cash_in" numeric(12,2) DEFAULT 0,
    "cash_out" numeric(12,2) DEFAULT 0,
    "closing_balance" numeric(12,2) DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."daily_cash" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."daily_cash_register" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "store_id" "uuid",
    "register_date" "date" NOT NULL,
    "opening_balance" numeric(12,2) DEFAULT 0,
    "cash_sales" numeric(12,2) DEFAULT 0,
    "cash_collections" numeric(12,2) DEFAULT 0,
    "cash_expenses" numeric(12,2) DEFAULT 0,
    "expected_cash" numeric(12,2) DEFAULT 0,
    "actual_cash" numeric(12,2) DEFAULT 0,
    "difference" numeric(12,2) DEFAULT 0,
    "status" character varying(20) DEFAULT 'pending'::character varying,
    "notes" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "daily_cash_register_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['pending'::character varying, 'reconciled'::character varying, 'discrepancy'::character varying])::"text"[])))
);


ALTER TABLE "public"."daily_cash_register" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."daily_collections" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "collection_date" "date" NOT NULL,
    "branch_id" "uuid",
    "user_id" "uuid",
    "payment_method_id" "uuid",
    "total_collected" numeric(15,2) DEFAULT 0,
    "total_transactions" integer DEFAULT 0,
    "total_sales" numeric(15,2) DEFAULT 0,
    "total_installments" numeric(15,2) DEFAULT 0,
    "total_expenses" numeric(15,2) DEFAULT 0,
    "opening_balance" numeric(15,2) DEFAULT 0,
    "closing_balance" numeric(15,2) DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "created_by" "uuid"
);


ALTER TABLE "public"."daily_collections" OWNER TO "postgres";


COMMENT ON TABLE "public"."daily_collections" IS 'Daily collection summary per user/branch/payment method';



CREATE TABLE IF NOT EXISTS "public"."daily_financial_summary" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "store_id" "uuid",
    "summary_date" "date" NOT NULL,
    "employee_id" "uuid",
    "opening_balance" numeric(15,2) DEFAULT 0,
    "cash_sales" numeric(15,2) DEFAULT 0,
    "transfer_sales" numeric(15,2) DEFAULT 0,
    "card_sales" numeric(15,2) DEFAULT 0,
    "installment_down_payments" numeric(15,2) DEFAULT 0,
    "collections" numeric(15,2) DEFAULT 0,
    "total_collected" numeric(15,2) DEFAULT 0,
    "expenses" numeric(15,2) DEFAULT 0,
    "returns" numeric(15,2) DEFAULT 0,
    "handed_over" numeric(15,2) DEFAULT 0,
    "expected_cash" numeric(15,2) DEFAULT 0,
    "actual_cash" numeric(15,2) DEFAULT 0,
    "missing_amount" numeric(15,2) DEFAULT 0,
    "more_amount" numeric(15,2) DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."daily_financial_summary" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."stores" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "store_type_id" "uuid",
    "name_en" character varying(100) NOT NULL,
    "name_ar" character varying(100) NOT NULL,
    "address" "text",
    "phone" character varying(20),
    "is_active" boolean DEFAULT true,
    "is_default" boolean DEFAULT false,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "store_category" character varying(100),
    "receive_prefix" character varying(10),
    "store_price" character varying(20),
    "cash_prefix" character varying(10),
    "laypay_prefix" character varying(10),
    "cash_invoice_prefix" character varying(5) DEFAULT 'C'::character varying,
    "laybuy_invoice_prefix" character varying(5) DEFAULT 'N'::character varying,
    "cash_daily_counter" integer DEFAULT 1,
    "laybuy_counter" integer DEFAULT 1,
    "last_cash_date" "date",
    "installment_invoice_prefix" character varying(10) DEFAULT 'N'::character varying,
    "deleted_at" timestamp with time zone
);


ALTER TABLE "public"."stores" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."daily_financial_report" AS
 SELECT "dfs"."store_id",
    "s"."name_en" AS "store_name",
    "dfs"."summary_date",
    "dfs"."opening_balance",
    "dfs"."cash_sales",
    "dfs"."transfer_sales",
    "dfs"."card_sales",
    "dfs"."installment_down_payments",
    "dfs"."collections",
    "dfs"."total_collected",
    "dfs"."expenses",
    "dfs"."returns",
    "dfs"."handed_over",
    "dfs"."expected_cash",
    "dfs"."actual_cash",
    "dfs"."missing_amount",
    "dfs"."more_amount"
   FROM ("public"."daily_financial_summary" "dfs"
     JOIN "public"."stores" "s" ON (("s"."id" = "dfs"."store_id")));


ALTER VIEW "public"."daily_financial_report" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."daily_reconciliation" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "branch_id" "uuid",
    "reconciliation_date" "date" NOT NULL,
    "cashier_id" "uuid",
    "supervisor_id" "uuid",
    "system_cash_sales" numeric(15,2) DEFAULT 0,
    "system_card_sales" numeric(15,2) DEFAULT 0,
    "system_transfer_sales" numeric(15,2) DEFAULT 0,
    "system_wallet_sales" numeric(15,2) DEFAULT 0,
    "system_installment_collections" numeric(15,2) DEFAULT 0,
    "system_total_collected" numeric(15,2) DEFAULT 0,
    "actual_cash_remitted" numeric(15,2) DEFAULT 0,
    "actual_card_remitted" numeric(15,2) DEFAULT 0,
    "actual_transfer_remitted" numeric(15,2) DEFAULT 0,
    "actual_wallet_remitted" numeric(15,2) DEFAULT 0,
    "actual_total_remitted" numeric(15,2) DEFAULT 0,
    "cash_difference" numeric(15,2) DEFAULT 0,
    "card_difference" numeric(15,2) DEFAULT 0,
    "transfer_difference" numeric(15,2) DEFAULT 0,
    "wallet_difference" numeric(15,2) DEFAULT 0,
    "total_difference" numeric(15,2) DEFAULT 0,
    "difference_percentage" numeric(5,2) DEFAULT 0,
    "prepared_by" "uuid",
    "prepared_at" timestamp with time zone,
    "verified_by" "uuid",
    "verified_at" timestamp with time zone,
    "approved_by" "uuid",
    "approved_at" timestamp with time zone,
    "rejection_reason" "text",
    "status" character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "store_id" "uuid",
    "employee_id" "uuid",
    "employee_name" character varying(255),
    "cash_sales" numeric(12,2) DEFAULT 0,
    "card_sales" numeric(12,2) DEFAULT 0,
    "transfer_sales" numeric(12,2) DEFAULT 0,
    "installment_sales" numeric(12,2) DEFAULT 0,
    "total_sales" numeric(12,2) DEFAULT 0,
    "cash_collections" numeric(12,2) DEFAULT 0,
    "card_collections" numeric(12,2) DEFAULT 0,
    "transfer_collections" numeric(12,2) DEFAULT 0,
    "total_collections" numeric(12,2) DEFAULT 0,
    "total_expenses" numeric(12,2) DEFAULT 0,
    "expected_deposit" numeric(12,2) DEFAULT 0,
    "actual_deposit" numeric(12,2) DEFAULT 0,
    "deposit_difference" numeric(12,2) DEFAULT 0,
    CONSTRAINT "reconciliation_records_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['pending'::character varying, 'pending_review'::character varying, 'reconciled'::character varying, 'discrepancy'::character varying, 'adjusted'::character varying, 'approved'::character varying])::"text"[])))
);


ALTER TABLE "public"."daily_reconciliation" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."deposit_records" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "employee_id" "uuid" NOT NULL,
    "store_id" "uuid",
    "deposit_date" "date" NOT NULL,
    "deposit_amount" numeric(15,2) NOT NULL,
    "deposit_method" character varying(20) DEFAULT 'cash'::character varying,
    "reference_number" character varying(100),
    "bank_name" character varying(100),
    "notes" "text",
    "status" character varying(20) DEFAULT 'pending'::character varying,
    "verified_by" "uuid",
    "verified_at" timestamp with time zone,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "deposit_records_deposit_method_check" CHECK ((("deposit_method")::"text" = ANY ((ARRAY['cash'::character varying, 'bank_transfer'::character varying, 'card'::character varying])::"text"[]))),
    CONSTRAINT "deposit_records_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['pending'::character varying, 'verified'::character varying, 'rejected'::character varying])::"text"[])))
);


ALTER TABLE "public"."deposit_records" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."employee_attendance" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "employee_id" "uuid" NOT NULL,
    "store_id" "uuid",
    "attendance_date" "date" NOT NULL,
    "clock_in" timestamp with time zone,
    "clock_out" timestamp with time zone,
    "status" character varying(20) DEFAULT 'present'::character varying NOT NULL,
    "late_minutes" integer DEFAULT 0,
    "notes" "text",
    "recorded_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "employee_attendance_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['present'::character varying, 'absent'::character varying, 'late'::character varying, 'half_day'::character varying, 'leave'::character varying, 'holiday'::character varying])::"text"[])))
);


ALTER TABLE "public"."employee_attendance" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."employee_audit_log" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "employee_id" "uuid" NOT NULL,
    "action_type" character varying(50) NOT NULL,
    "field_name" character varying(100),
    "old_value" "text",
    "new_value" "text",
    "changed_by" "uuid",
    "change_date" timestamp with time zone DEFAULT "now"(),
    "notes" "text"
);


ALTER TABLE "public"."employee_audit_log" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."employee_bonuses" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "employee_id" "uuid" NOT NULL,
    "bonus_type" character varying(50) NOT NULL,
    "amount" numeric(12,2) NOT NULL,
    "currency" character varying(10) DEFAULT 'NAD'::character varying,
    "reason" "text",
    "approved_by" "uuid",
    "approval_status" character varying(20) DEFAULT 'pending'::character varying,
    "paid_at" timestamp with time zone,
    "bonus_date" "date" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "employee_bonuses_approval_status_check" CHECK ((("approval_status")::"text" = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'paid'::character varying, 'cancelled'::character varying])::"text"[]))),
    CONSTRAINT "employee_bonuses_bonus_type_check" CHECK ((("bonus_type")::"text" = ANY ((ARRAY['performance'::character varying, 'commission_topup'::character varying, 'holiday'::character varying, 'referral'::character varying, 'overtime'::character varying, 'other'::character varying])::"text"[])))
);


ALTER TABLE "public"."employee_bonuses" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_profiles" (
    "id" "uuid" NOT NULL,
    "full_name" character varying(100),
    "email" character varying(255),
    "phone" character varying(20),
    "role" character varying(20) DEFAULT 'user'::character varying,
    "avatar_url" "text",
    "is_active" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "store_id" "uuid",
    "address" "text",
    CONSTRAINT "user_profiles_role_check" CHECK ((("role")::"text" = ANY ((ARRAY['admin'::character varying, 'manager'::character varying, 'user'::character varying, 'viewer'::character varying])::"text"[])))
);


ALTER TABLE "public"."user_profiles" OWNER TO "postgres";


COMMENT ON TABLE "public"."user_profiles" IS 'Extended user profile information linked to auth.users';



CREATE OR REPLACE VIEW "public"."employee_daily_report" AS
 SELECT "dfs"."store_id",
    "s"."name_en" AS "store_name",
    "dfs"."employee_id",
    "up"."full_name" AS "employee_name",
    "dfs"."summary_date",
    "dfs"."opening_balance",
    "dfs"."cash_sales",
    "dfs"."transfer_sales",
    "dfs"."card_sales",
    "dfs"."installment_down_payments",
    "dfs"."collections",
    "dfs"."total_collected",
    "dfs"."expenses",
    "dfs"."returns",
    "dfs"."handed_over",
    "dfs"."expected_cash",
    "dfs"."actual_cash",
    "dfs"."missing_amount",
    "dfs"."more_amount"
   FROM (("public"."daily_financial_summary" "dfs"
     JOIN "public"."stores" "s" ON (("s"."id" = "dfs"."store_id")))
     LEFT JOIN "public"."user_profiles" "up" ON (("up"."id" = "dfs"."employee_id")));


ALTER VIEW "public"."employee_daily_report" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."employee_daily_summary" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "employee_id" "uuid" NOT NULL,
    "store_id" "uuid",
    "work_date" "date" NOT NULL,
    "cash_sales" numeric(15,2) DEFAULT 0,
    "card_sales" numeric(15,2) DEFAULT 0,
    "transfer_sales" numeric(15,2) DEFAULT 0,
    "installment_sales" numeric(15,2) DEFAULT 0,
    "total_sales" numeric(15,2) DEFAULT 0,
    "sales_count" integer DEFAULT 0,
    "cash_collections" numeric(15,2) DEFAULT 0,
    "card_collections" numeric(15,2) DEFAULT 0,
    "transfer_collections" numeric(15,2) DEFAULT 0,
    "total_collections" numeric(15,2) DEFAULT 0,
    "collections_count" integer DEFAULT 0,
    "total_expenses" numeric(15,2) DEFAULT 0,
    "expenses_count" integer DEFAULT 0,
    "expected_deposit" numeric(15,2) DEFAULT 0,
    "actual_deposit" numeric(15,2) DEFAULT 0,
    "deposit_difference" numeric(15,2) DEFAULT 0,
    "status" character varying(20) DEFAULT 'pending'::character varying,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "employee_daily_summary_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['pending'::character varying, 'reconciled'::character varying, 'discrepancy'::character varying, 'approved'::character varying])::"text"[])))
);


ALTER TABLE "public"."employee_daily_summary" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."employee_deductions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "employee_id" "uuid" NOT NULL,
    "deduction_type" character varying(50) NOT NULL,
    "amount" numeric(12,2) NOT NULL,
    "currency" character varying(10) DEFAULT 'NAD'::character varying,
    "reason" "text",
    "approved_by" "uuid",
    "approval_status" character varying(20) DEFAULT 'pending'::character varying,
    "collected_at" timestamp with time zone,
    "deduction_date" "date" NOT NULL,
    "installment_count" integer DEFAULT 1,
    "installment_amount" numeric(12,2) DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "employee_deductions_approval_status_check" CHECK ((("approval_status")::"text" = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'waived'::character varying, 'collected'::character varying, 'cancelled'::character varying])::"text"[]))),
    CONSTRAINT "employee_deductions_deduction_type_check" CHECK ((("deduction_type")::"text" = ANY ((ARRAY['stock_shortage'::character varying, 'cash_deficit'::character varying, 'advance'::character varying, 'loan'::character varying, 'penalty'::character varying, 'other'::character varying])::"text"[])))
);


ALTER TABLE "public"."employee_deductions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."employee_documents" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "employee_id" "uuid" NOT NULL,
    "document_type" character varying(50) NOT NULL,
    "document_name" character varying(200) NOT NULL,
    "file_url" "text",
    "file_type" character varying(50),
    "file_size" integer,
    "notes" "text",
    "uploaded_by" "uuid",
    "expires_at" "date",
    "is_verified" boolean DEFAULT false,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "employee_documents_document_type_check" CHECK ((("document_type")::"text" = ANY ((ARRAY['contract'::character varying, 'id_copy'::character varying, 'cv'::character varying, 'certificate'::character varying, 'police_clearance'::character varying, 'medical'::character varying, 'other'::character varying])::"text"[])))
);


ALTER TABLE "public"."employee_documents" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."employee_field_trips" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "employee_id" "uuid" NOT NULL,
    "store_id" "uuid",
    "trip_type" character varying(50) NOT NULL,
    "destination" character varying(255) NOT NULL,
    "purpose" "text",
    "client_name" character varying(200),
    "client_phone" character varying(20),
    "departure_time" timestamp with time zone NOT NULL,
    "return_time" timestamp with time zone,
    "status" character varying(20) DEFAULT 'in_progress'::character varying,
    "notes" "text",
    "result_notes" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "employee_field_trips_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['in_progress'::character varying, 'completed'::character varying, 'cancelled'::character varying])::"text"[]))),
    CONSTRAINT "employee_field_trips_trip_type_check" CHECK ((("trip_type")::"text" = ANY ((ARRAY['marketing'::character varying, 'delivery'::character varying, 'meeting'::character varying, 'client_visit'::character varying, 'supplier_visit'::character varying, 'other'::character varying])::"text"[])))
);


ALTER TABLE "public"."employee_field_trips" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."employee_leave_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "employee_id" "uuid" NOT NULL,
    "leave_type" character varying(50) NOT NULL,
    "start_date" "date" NOT NULL,
    "end_date" "date" NOT NULL,
    "total_days" integer NOT NULL,
    "reason" "text",
    "status" character varying(20) DEFAULT 'pending'::character varying,
    "approved_by" "uuid",
    "approved_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "employee_leave_requests_leave_type_check" CHECK ((("leave_type")::"text" = ANY ((ARRAY['annual'::character varying, 'sick'::character varying, 'personal'::character varying, 'maternity'::character varying, 'paternity'::character varying, 'unpaid'::character varying, 'other'::character varying])::"text"[]))),
    CONSTRAINT "employee_leave_requests_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying, 'cancelled'::character varying])::"text"[])))
);


ALTER TABLE "public"."employee_leave_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."employee_performance" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "employee_id" "uuid" NOT NULL,
    "period_type" character varying(20) NOT NULL,
    "period_start" "date" NOT NULL,
    "period_end" "date" NOT NULL,
    "total_sales" numeric(12,2) DEFAULT 0,
    "sales_count" integer DEFAULT 0,
    "target_amount" numeric(12,2) DEFAULT 0,
    "target_achievement" numeric(5,2) DEFAULT 0,
    "commission_earned" numeric(12,2) DEFAULT 0,
    "rating" character varying(20),
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "employee_performance_period_type_check" CHECK ((("period_type")::"text" = ANY ((ARRAY['daily'::character varying, 'weekly'::character varying, 'monthly'::character varying, 'yearly'::character varying])::"text"[]))),
    CONSTRAINT "employee_performance_rating_check" CHECK ((("rating")::"text" = ANY ((ARRAY['excellent'::character varying, 'good'::character varying, 'average'::character varying, 'below_average'::character varying, 'poor'::character varying])::"text"[])))
);


ALTER TABLE "public"."employee_performance" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."employee_performance_reviews" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "employee_id" "uuid" NOT NULL,
    "reviewer_id" "uuid",
    "review_type" character varying(20) NOT NULL,
    "review_date" "date" NOT NULL,
    "review_period_start" "date" NOT NULL,
    "review_period_end" "date" NOT NULL,
    "sales_target" numeric(12,2) DEFAULT 0,
    "sales_achieved" numeric(12,2) DEFAULT 0,
    "achievement_pct" numeric(5,2) DEFAULT 0,
    "sales_performance_rating" integer,
    "customer_service_rating" integer,
    "teamwork_rating" integer,
    "punctuality_rating" integer,
    "overall_rating" numeric(4,2),
    "strengths" "text",
    "areas_for_improvement" "text",
    "reviewer_notes" "text",
    "employee_feedback" "text",
    "status" character varying(20) DEFAULT 'draft'::character varying,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "employee_performance_reviews_customer_service_rating_check" CHECK ((("customer_service_rating" >= 1) AND ("customer_service_rating" <= 10))),
    CONSTRAINT "employee_performance_reviews_punctuality_rating_check" CHECK ((("punctuality_rating" >= 1) AND ("punctuality_rating" <= 10))),
    CONSTRAINT "employee_performance_reviews_review_type_check" CHECK ((("review_type")::"text" = ANY ((ARRAY['monthly'::character varying, 'quarterly'::character varying, 'annual'::character varying, 'probation'::character varying])::"text"[]))),
    CONSTRAINT "employee_performance_reviews_sales_performance_rating_check" CHECK ((("sales_performance_rating" >= 1) AND ("sales_performance_rating" <= 10))),
    CONSTRAINT "employee_performance_reviews_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['draft'::character varying, 'submitted'::character varying, 'acknowledged'::character varying])::"text"[]))),
    CONSTRAINT "employee_performance_reviews_teamwork_rating_check" CHECK ((("teamwork_rating" >= 1) AND ("teamwork_rating" <= 10)))
);


ALTER TABLE "public"."employee_performance_reviews" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."employee_positions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name_en" character varying(100) NOT NULL,
    "name_ar" character varying(100),
    "code" character varying(20) NOT NULL,
    "description" "text",
    "base_salary_min" numeric(12,2) DEFAULT 0,
    "base_salary_max" numeric(12,2) DEFAULT 0,
    "commission_weight" numeric(5,2) DEFAULT 1.00,
    "requires_manager" boolean DEFAULT false,
    "is_active" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."employee_positions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."employees" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "employee_code" character varying(50) NOT NULL,
    "full_name" character varying(200) NOT NULL,
    "phone" character varying(20),
    "email" character varying(200),
    "position" character varying(50) DEFAULT 'sales_associate'::character varying NOT NULL,
    "base_salary" numeric(12,2) DEFAULT 0 NOT NULL,
    "store_id" "uuid",
    "user_id" "uuid",
    "hire_date" "date" DEFAULT CURRENT_DATE,
    "is_active" boolean DEFAULT true,
    "national_id" character varying(50),
    "address" "text",
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "position_id" "uuid",
    "emergency_contact_name" character varying(200),
    "emergency_contact_phone" character varying(20),
    "bank_name" character varying(100),
    "bank_account_number" character varying(50),
    "bank_branch" character varying(100),
    "tax_id" character varying(50),
    "contract_type" character varying(50) DEFAULT 'permanent'::character varying,
    "contract_end_date" "date",
    "profile_image_url" "text",
    "overtime_rate" numeric(5,2) DEFAULT 1.50,
    "vacation_balance" numeric(5,1) DEFAULT 0,
    "sick_leave_balance" numeric(5,1) DEFAULT 0,
    CONSTRAINT "employees_contract_type_check" CHECK ((("contract_type")::"text" = ANY ((ARRAY['permanent'::character varying, 'contract'::character varying, 'probation'::character varying, 'intern'::character varying, 'temporary'::character varying])::"text"[])))
);


ALTER TABLE "public"."employees" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."expense_categories" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" character varying(100) NOT NULL,
    "description" "text",
    "is_active" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."expense_categories" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."expense_types" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name_en" character varying(100) NOT NULL,
    "name_ar" character varying(100),
    "code" character varying(20) NOT NULL,
    "description" "text",
    "is_active" boolean DEFAULT true,
    "requires_approval" boolean DEFAULT false,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."expense_types" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."expenses" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "expense_type" character varying(50) NOT NULL,
    "amount" numeric(12,2) NOT NULL,
    "description" "text",
    "store_id" "uuid",
    "expense_date" "date" NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "status" "text" DEFAULT 'pending'::"text",
    "payment_method" character varying(50) DEFAULT 'cash'::character varying
);


ALTER TABLE "public"."expenses" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."financial_audit_report" AS
 SELECT "id",
    "table_name",
    "record_id",
    "action",
    "user_name",
    "timestamp",
    "description",
    "ip_address",
    "old_values",
    "new_values"
   FROM "public"."audit_log" "al"
  ORDER BY "timestamp" DESC;


ALTER VIEW "public"."financial_audit_report" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."financial_audit_trail" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "table_name" character varying(100) NOT NULL,
    "record_id" "uuid" NOT NULL,
    "action" character varying(20) NOT NULL,
    "field_changed" character varying(100),
    "old_value" "text",
    "new_value" "text",
    "old_values" "jsonb",
    "new_values" "jsonb",
    "user_id" "uuid",
    "user_name" character varying(200),
    "ip_address" "inet",
    "session_id" character varying(100),
    "description" "text",
    "timestamp" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "audit_log_action_check" CHECK ((("action")::"text" = ANY ((ARRAY['create'::character varying, 'read'::character varying, 'update'::character varying, 'delete'::character varying, 'post'::character varying, 'reverse'::character varying, 'approve'::character varying, 'reject'::character varying])::"text"[])))
);


ALTER TABLE "public"."financial_audit_trail" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."financial_summary_view" AS
 SELECT "id" AS "store_id",
    "name_en" AS "store_name",
    "created_at" AS "store_created"
   FROM "public"."stores" "s"
  WHERE ("is_active" = true);


ALTER VIEW "public"."financial_summary_view" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."fiscal_years" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "year" integer NOT NULL,
    "start_date" "date" NOT NULL,
    "end_date" "date" NOT NULL,
    "is_active" boolean DEFAULT false,
    "is_closed" boolean DEFAULT false,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."fiscal_years" OWNER TO "postgres";


COMMENT ON TABLE "public"."fiscal_years" IS 'Stores fiscal year periods for financial reporting';



CREATE TABLE IF NOT EXISTS "public"."global_settings" (
    "key" "text" NOT NULL,
    "value" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."global_settings" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."installment_payments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "installment_id" "uuid",
    "payment_date" "date" NOT NULL,
    "amount" numeric(12,2) NOT NULL,
    "payment_method" character varying(20),
    "reference_number" character varying(50),
    "notes" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "store_id" "uuid",
    "received_by" "uuid",
    "received_by_name" character varying(200),
    "sale_id" "uuid",
    "updated_at" timestamp with time zone DEFAULT "timezone"('utc'::"text", "now"())
);


ALTER TABLE "public"."installment_payments" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."installments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "sale_id" "uuid",
    "customer_id" "uuid",
    "total_amount" numeric(12,2) NOT NULL,
    "paid_amount" numeric(12,2) DEFAULT 0,
    "remaining_amount" numeric(12,2) NOT NULL,
    "installment_amount" numeric(12,2) NOT NULL,
    "number_of_months" integer DEFAULT 1 NOT NULL,
    "months_paid" integer DEFAULT 0,
    "start_date" "date" NOT NULL,
    "end_date" "date" NOT NULL,
    "status" character varying(20) DEFAULT 'pending'::character varying,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "customer_name" character varying(200),
    "due_day" integer DEFAULT 1,
    "next_due_date" "date",
    "down_payment" numeric(12,2) DEFAULT 0,
    "store_id" "uuid",
    "created_by" "uuid",
    "last_payment_date" "date",
    "due_date" "date",
    CONSTRAINT "installments_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['pending'::character varying, 'partial'::character varying, 'completed'::character varying, 'overdue'::character varying, 'cancelled'::character varying])::"text"[])))
);


ALTER TABLE "public"."installments" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."installment_status" AS
 SELECT "i"."id",
    "i"."sale_id",
    "c"."name" AS "customer_name",
    "i"."total_amount",
    "i"."paid_amount",
    "i"."remaining_amount",
    "i"."installment_amount",
    "i"."number_of_months",
    "i"."months_paid",
    "i"."status",
    "i"."end_date",
        CASE
            WHEN (("i"."status")::"text" = 'completed'::"text") THEN (100)::numeric
            WHEN ("i"."number_of_months" > 0) THEN ((("i"."months_paid")::numeric * 100.0) / ("i"."number_of_months")::numeric)
            ELSE (0)::numeric
        END AS "payment_progress"
   FROM ("public"."installments" "i"
     LEFT JOIN "public"."customers" "c" ON (("c"."id" = "i"."customer_id")));


ALTER VIEW "public"."installment_status" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."journal_entries" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "entry_number" character varying(50) NOT NULL,
    "entry_date" "date" NOT NULL,
    "description" "text",
    "reference_number" character varying(50),
    "total_debit" numeric(15,2) DEFAULT 0 NOT NULL,
    "total_credit" numeric(15,2) DEFAULT 0 NOT NULL,
    "status" character varying(20) DEFAULT 'draft'::character varying NOT NULL,
    "fiscal_year_id" "uuid",
    "period_id" "uuid",
    "branch_id" "uuid",
    "created_by" "uuid",
    "approved_by" "uuid",
    "posted_at" timestamp with time zone,
    "reversed_by" "uuid",
    "reversed_at" timestamp with time zone,
    "reversal_reason" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "journal_entries_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['draft'::character varying, 'posted'::character varying, 'reversed'::character varying, 'cancelled'::character varying])::"text"[])))
);


ALTER TABLE "public"."journal_entries" OWNER TO "postgres";


COMMENT ON TABLE "public"."journal_entries" IS 'Core GL entries with double-entry bookkeeping';



CREATE SEQUENCE IF NOT EXISTS "public"."journal_entries_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."journal_entries_seq" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."journal_entry_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "journal_entry_id" "uuid",
    "account_id" "uuid",
    "debit_amount" numeric(15,2) DEFAULT 0,
    "credit_amount" numeric(15,2) DEFAULT 0,
    "description" "text",
    "reference_id" "uuid",
    "reference_type" character varying(50),
    "line_number" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "chk_debit_or_credit" CHECK (((("debit_amount" > (0)::numeric) AND ("credit_amount" = (0)::numeric)) OR (("credit_amount" > (0)::numeric) AND ("debit_amount" = (0)::numeric)) OR (("debit_amount" = (0)::numeric) AND ("credit_amount" = (0)::numeric))))
);


ALTER TABLE "public"."journal_entry_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."journal_entry_lines" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "journal_entry_id" "uuid",
    "account_id" "uuid",
    "debit_amount" numeric(15,2) DEFAULT 0,
    "credit_amount" numeric(15,2) DEFAULT 0,
    "description" "text",
    "reference_id" "uuid",
    "reference_type" character varying(50),
    "line_number" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "chk_debit_or_credit" CHECK (((("debit_amount" > (0)::numeric) AND ("credit_amount" = (0)::numeric)) OR (("credit_amount" > (0)::numeric) AND ("debit_amount" = (0)::numeric)) OR (("debit_amount" = (0)::numeric) AND ("credit_amount" = (0)::numeric))))
);


ALTER TABLE "public"."journal_entry_lines" OWNER TO "postgres";


COMMENT ON TABLE "public"."journal_entry_lines" IS 'Individual debit/credit line items for GL entries';



CREATE TABLE IF NOT EXISTS "public"."licensed_devices" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "license_id" "uuid",
    "device_fingerprint" "text" NOT NULL,
    "device_name" "text",
    "platform" "text",
    "last_ip" "text",
    "app_version" "text",
    "is_revoked" boolean DEFAULT false,
    "activated_at" timestamp with time zone DEFAULT "now"(),
    "last_seen_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."licensed_devices" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."licenses" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "license_key" "text" NOT NULL,
    "customer_name" "text" NOT NULL,
    "customer_email" "text",
    "max_devices" integer DEFAULT 1 NOT NULL,
    "expiry_date" timestamp with time zone,
    "is_active" boolean DEFAULT true,
    "is_revoked" boolean DEFAULT false,
    "feature_flags" "jsonb" DEFAULT '{}'::"jsonb",
    "notes" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);

ALTER TABLE ONLY "public"."licenses" FORCE ROW LEVEL SECURITY;


ALTER TABLE "public"."licenses" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."product_stock" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "product_id" character varying(255),
    "store_id" "uuid",
    "stock_quantity" integer DEFAULT 0,
    "reserved_quantity" integer DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."product_stock" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."products" (
    "id" character varying(255) DEFAULT "gen_random_uuid"() NOT NULL,
    "name" character varying(200) NOT NULL,
    "name_ar" character varying(200),
    "category" character varying(100),
    "barcode" character varying(50),
    "sku" character varying(50),
    "description" "text",
    "image_url" "text",
    "min_stock_alert" integer DEFAULT 5,
    "is_active" boolean DEFAULT true,
    "purchase_price" numeric(12,2) DEFAULT 0,
    "store_price" numeric(12,2) DEFAULT 0,
    "field_price" numeric(12,2) DEFAULT 0,
    "is_on_sale" boolean DEFAULT false,
    "sale_price" numeric(12,2) DEFAULT 0,
    "bulk_price" numeric(12,2) DEFAULT 0,
    "min_qty_for_discount" integer DEFAULT 1,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "stock_quantity" integer DEFAULT 0,
    "category_id" "uuid",
    "min_stock_level" integer DEFAULT 0,
    "max_stock_level" integer DEFAULT 0
);


ALTER TABLE "public"."products" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."low_stock_products" AS
 SELECT "p"."id",
    "p"."name",
    "p"."barcode",
    "p"."category",
    COALESCE("sum"("ps"."stock_quantity"), (0)::bigint) AS "total_stock",
    "p"."min_stock_alert"
   FROM ("public"."products" "p"
     LEFT JOIN "public"."product_stock" "ps" ON ((("p"."id")::"text" = ("ps"."product_id")::"text")))
  GROUP BY "p"."id", "p"."name", "p"."barcode", "p"."category", "p"."min_stock_alert"
 HAVING (COALESCE("sum"("ps"."stock_quantity"), (0)::bigint) <= "p"."min_stock_alert");


ALTER VIEW "public"."low_stock_products" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."offers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name_en" character varying(200) NOT NULL,
    "name_ar" character varying(200) NOT NULL,
    "description" "text",
    "discount_type" character varying(20),
    "discount_value" numeric(10,2) NOT NULL,
    "offer_price" numeric(12,2),
    "start_date" "date" NOT NULL,
    "end_date" "date" NOT NULL,
    "is_active" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "offers_discount_type_check" CHECK ((("discount_type")::"text" = ANY ((ARRAY['percentage'::character varying, 'fixed'::character varying])::"text"[])))
);


ALTER TABLE "public"."offers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."order_request_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "order_request_id" "uuid",
    "product_id" character varying(255),
    "quantity" integer NOT NULL,
    "unit_cost" numeric(10,2) DEFAULT 0,
    CONSTRAINT "order_request_items_quantity_check" CHECK (("quantity" > 0))
);


ALTER TABLE "public"."order_request_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."order_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "request_number" character varying(50) NOT NULL,
    "store_id" "uuid",
    "status" character varying(20) DEFAULT 'pending'::character varying,
    "notes" "text",
    "requested_by" "uuid",
    "approved_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "approved_at" timestamp with time zone,
    CONSTRAINT "order_requests_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying])::"text"[])))
);


ALTER TABLE "public"."order_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."payment_methods" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" character varying(100) NOT NULL,
    "type" character varying(20) DEFAULT 'cash_like'::character varying,
    "is_active" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "deleted_at" timestamp with time zone,
    CONSTRAINT "payment_methods_type_check" CHECK ((("type")::"text" = ANY ((ARRAY['cash_like'::character varying, 'bank'::character varying])::"text"[])))
);


ALTER TABLE "public"."payment_methods" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."payroll" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "employee_id" "uuid" NOT NULL,
    "period_start" "date" NOT NULL,
    "period_end" "date" NOT NULL,
    "base_salary" numeric(12,2) DEFAULT 0 NOT NULL,
    "commission_amount" numeric(12,2) DEFAULT 0,
    "bonus_amount" numeric(12,2) DEFAULT 0,
    "overtime_amount" numeric(12,2) DEFAULT 0,
    "gross_pay" numeric(12,2) DEFAULT 0,
    "deduction_total" numeric(12,2) DEFAULT 0,
    "tax_deduction" numeric(12,2) DEFAULT 0,
    "net_pay" numeric(12,2) DEFAULT 0,
    "status" character varying(20) DEFAULT 'draft'::character varying,
    "payment_date" "date",
    "payment_method" character varying(50),
    "paid_by" "uuid",
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "payroll_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['draft'::character varying, 'calculated'::character varying, 'approved'::character varying, 'paid'::character varying, 'cancelled'::character varying])::"text"[])))
);


ALTER TABLE "public"."payroll" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."price_types" (
    "id" integer NOT NULL,
    "name_en" character varying(50) NOT NULL,
    "name_ar" character varying(50) NOT NULL,
    "code" character varying(20) NOT NULL,
    "description" "text",
    "is_active" boolean DEFAULT true
);


ALTER TABLE "public"."price_types" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."price_types_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."price_types_id_seq" OWNER TO "postgres";


ALTER SEQUENCE "public"."price_types_id_seq" OWNED BY "public"."price_types"."id";



CREATE TABLE IF NOT EXISTS "public"."product_offers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "offer_id" "uuid",
    "product_id" character varying(255),
    "store_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."product_offers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."product_prices" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "product_id" character varying(255),
    "price_type_id" integer,
    "store_id" "uuid",
    "price" numeric(12,2) NOT NULL,
    "cost_price" numeric(12,2) DEFAULT 0,
    "is_active" boolean DEFAULT true,
    "valid_from" "date" DEFAULT CURRENT_DATE,
    "valid_until" "date",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."product_prices" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."sale_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "sale_id" "uuid",
    "product_id" character varying(255),
    "product_name" character varying(200) NOT NULL,
    "barcode" character varying(50),
    "quantity" integer DEFAULT 1 NOT NULL,
    "unit_price" numeric(12,2) NOT NULL,
    "cost_price" numeric(12,2) DEFAULT 0,
    "discount_type" character varying(20),
    "discount_value" numeric(10,2) DEFAULT 0,
    "discount_amount" numeric(12,2) DEFAULT 0,
    "total_price" numeric(12,2) NOT NULL,
    "offer_id" "uuid",
    "price_type_used" character varying(20),
    "store_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."sale_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."sales" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "invoice_number" character varying(50) NOT NULL,
    "store_id" "uuid",
    "customer_id" "uuid",
    "customer_name" character varying(200),
    "sale_type" character varying(20) DEFAULT 'cash'::character varying,
    "subtotal" numeric(12,2) DEFAULT 0 NOT NULL,
    "discount_type" character varying(20),
    "discount_value" numeric(10,2) DEFAULT 0,
    "discount_amount" numeric(12,2) DEFAULT 0,
    "total_amount" numeric(12,2) DEFAULT 0 NOT NULL,
    "paid_amount" numeric(12,2) DEFAULT 0,
    "down_payment" numeric(12,2) DEFAULT 0,
    "remaining_amount" numeric(12,2) DEFAULT 0,
    "payment_method" character varying(20),
    "status" character varying(20) DEFAULT 'completed'::character varying,
    "notes" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "date" timestamp with time zone DEFAULT "now"(),
    "due_date" "date",
    "employee_id" "uuid",
    "returned" boolean DEFAULT false,
    CONSTRAINT "sales_sale_type_check" CHECK ((("sale_type")::"text" = ANY ((ARRAY['cash'::character varying, 'installment'::character varying, 'wholesale'::character varying])::"text"[]))),
    CONSTRAINT "sales_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['pending'::character varying, 'completed'::character varying, 'cancelled'::character varying, 'refunded'::character varying])::"text"[])))
);


ALTER TABLE "public"."sales" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."product_sales_analysis" AS
 SELECT "p"."id" AS "product_id",
    "p"."name" AS "product_name",
    "p"."category",
    "p"."barcode",
    COALESCE("sum"("si"."quantity"), (0)::bigint) AS "total_sold",
    COALESCE("sum"("si"."total_price"), (0)::numeric) AS "total_revenue",
    "count"(DISTINCT "s"."id") AS "sale_count"
   FROM (("public"."products" "p"
     LEFT JOIN "public"."sale_items" "si" ON ((("p"."id")::"text" = ("si"."product_id")::"text")))
     LEFT JOIN "public"."sales" "s" ON (("si"."sale_id" = "s"."id")))
  GROUP BY "p"."id", "p"."name", "p"."category", "p"."barcode";


ALTER VIEW "public"."product_sales_analysis" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."purchase_deliveries" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "delivery_number" character varying(50) NOT NULL,
    "purchase_order_id" character varying(50),
    "store_id" character varying(50),
    "supplier_id" character varying(50) NOT NULL,
    "delivery_date" timestamp with time zone DEFAULT "now"(),
    "received_date" timestamp with time zone,
    "received_by" "uuid",
    "status" character varying(20) DEFAULT 'pending'::character varying,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "deleted_at" timestamp with time zone,
    CONSTRAINT "purchase_deliveries_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['pending'::character varying, 'sent_to_warehouse'::character varying, 'received'::character varying, 'partial'::character varying, 'cancelled'::character varying])::"text"[])))
);


ALTER TABLE "public"."purchase_deliveries" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."purchase_delivery_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "delivery_id" "uuid",
    "purchase_order_item_id" "uuid",
    "product_id" character varying(50),
    "product_name" character varying(200) NOT NULL,
    "expected_quantity" integer DEFAULT 1 NOT NULL,
    "received_quantity" integer DEFAULT 0,
    "condition_status" character varying(20) DEFAULT 'good'::character varying,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "deleted_at" timestamp with time zone,
    CONSTRAINT "purchase_delivery_items_condition_status_check" CHECK ((("condition_status")::"text" = ANY ((ARRAY['good'::character varying, 'damaged'::character varying, 'expired'::character varying, 'shortage'::character varying])::"text"[])))
);


ALTER TABLE "public"."purchase_delivery_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."purchase_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "purchase_id" "uuid",
    "product_id" character varying(255),
    "product_name" character varying(200) NOT NULL,
    "quantity" integer DEFAULT 1 NOT NULL,
    "unit_price" numeric(12,2) NOT NULL,
    "total_price" numeric(12,2) NOT NULL,
    "expiry_date" "date",
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."purchase_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."purchase_notifications" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "notification_type" character varying(30) NOT NULL,
    "title" character varying(200) NOT NULL,
    "message" "text",
    "reference_id" character varying(50),
    "reference_type" character varying(50),
    "recipient_store_id" character varying(50),
    "recipient_user_id" character varying(50),
    "is_read" boolean DEFAULT false,
    "read_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "timezone"('utc'::"text", "now"()),
    "deleted_at" timestamp with time zone
);


ALTER TABLE "public"."purchase_notifications" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."purchase_order_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "purchase_order_id" "uuid",
    "product_id" character varying(50),
    "product_name" character varying(200) NOT NULL,
    "product_sku" character varying(50),
    "quantity" integer DEFAULT 1 NOT NULL,
    "received_quantity" integer DEFAULT 0,
    "unit_price" numeric(12,2) DEFAULT 0 NOT NULL,
    "total_price" numeric(12,2) DEFAULT 0 NOT NULL,
    "expiry_date" "date",
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "deleted_at" timestamp with time zone
);


ALTER TABLE "public"."purchase_order_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."purchase_orders" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "order_number" character varying(50) NOT NULL,
    "store_id" character varying(50),
    "supplier_id" character varying(50) NOT NULL,
    "supplier_name" character varying(200),
    "store_name" character varying(200),
    "order_date" "date" DEFAULT CURRENT_DATE NOT NULL,
    "expected_date" "date",
    "subtotal" numeric(12,2) DEFAULT 0,
    "discount_amount" numeric(12,2) DEFAULT 0,
    "total_amount" numeric(12,2) DEFAULT 0,
    "paid_amount" numeric(12,2) DEFAULT 0,
    "payment_type" character varying(20) DEFAULT 'credit'::character varying,
    "payment_status" character varying(20) DEFAULT 'unpaid'::character varying,
    "status" character varying(30) DEFAULT 'draft'::character varying,
    "notes" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "deleted_at" timestamp with time zone,
    CONSTRAINT "purchase_orders_payment_status_check" CHECK ((("payment_status")::"text" = ANY ((ARRAY['unpaid'::character varying, 'partial'::character varying, 'paid'::character varying, 'overdue'::character varying])::"text"[]))),
    CONSTRAINT "purchase_orders_payment_type_check" CHECK ((("payment_type")::"text" = ANY ((ARRAY['cash'::character varying, 'credit'::character varying, 'partial'::character varying])::"text"[]))),
    CONSTRAINT "purchase_orders_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['draft'::character varying, 'sent'::character varying, 'partially_received'::character varying, 'received'::character varying, 'cancelled'::character varying])::"text"[])))
);


ALTER TABLE "public"."purchase_orders" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."purchases" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "invoice_number" character varying(50) NOT NULL,
    "store_id" "uuid",
    "supplier_id" "uuid",
    "supplier_name" character varying(200),
    "subtotal" numeric(12,2) DEFAULT 0 NOT NULL,
    "discount_amount" numeric(12,2) DEFAULT 0,
    "total_amount" numeric(12,2) DEFAULT 0 NOT NULL,
    "paid_amount" numeric(12,2) DEFAULT 0,
    "status" character varying(20) DEFAULT 'completed'::character varying,
    "invoice_date" "date" NOT NULL,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "payment_status" character varying(20) DEFAULT 'pending'::character varying,
    "payment_method" character varying(50),
    "quantity" integer DEFAULT 1,
    "unit_price" numeric(12,2) DEFAULT 0,
    "total_price" numeric(12,2) DEFAULT 0,
    "purchase_date" "date",
    "product_id" "uuid",
    "product_name" character varying(200),
    CONSTRAINT "purchases_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['pending'::character varying, 'completed'::character varying, 'cancelled'::character varying])::"text"[])))
);


ALTER TABLE "public"."purchases" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."purchases_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."purchases_seq" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."reconciliation_records" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "branch_id" "uuid",
    "reconciliation_date" "date" NOT NULL,
    "cashier_id" "uuid",
    "supervisor_id" "uuid",
    "system_cash_sales" numeric(15,2) DEFAULT 0,
    "system_card_sales" numeric(15,2) DEFAULT 0,
    "system_transfer_sales" numeric(15,2) DEFAULT 0,
    "system_wallet_sales" numeric(15,2) DEFAULT 0,
    "system_installment_collections" numeric(15,2) DEFAULT 0,
    "system_total_collected" numeric(15,2) DEFAULT 0,
    "actual_cash_remitted" numeric(15,2) DEFAULT 0,
    "actual_card_remitted" numeric(15,2) DEFAULT 0,
    "actual_transfer_remitted" numeric(15,2) DEFAULT 0,
    "actual_wallet_remitted" numeric(15,2) DEFAULT 0,
    "actual_total_remitted" numeric(15,2) DEFAULT 0,
    "cash_difference" numeric(15,2) DEFAULT 0,
    "card_difference" numeric(15,2) DEFAULT 0,
    "transfer_difference" numeric(15,2) DEFAULT 0,
    "wallet_difference" numeric(15,2) DEFAULT 0,
    "total_difference" numeric(15,2) DEFAULT 0,
    "difference_percentage" numeric(5,2) DEFAULT 0,
    "prepared_by" "uuid",
    "prepared_at" timestamp with time zone,
    "verified_by" "uuid",
    "verified_at" timestamp with time zone,
    "approved_by" "uuid",
    "approved_at" timestamp with time zone,
    "rejection_reason" "text",
    "status" character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "expected_deposit" numeric(15,2),
    "actual_deposit" numeric(15,2),
    "deposit_difference" numeric(15,2),
    CONSTRAINT "reconciliation_records_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['pending'::character varying, 'pending_review'::character varying, 'reconciled'::character varying, 'discrepancy'::character varying, 'adjusted'::character varying, 'approved'::character varying])::"text"[])))
);


ALTER TABLE "public"."reconciliation_records" OWNER TO "postgres";


COMMENT ON TABLE "public"."reconciliation_records" IS 'Detailed daily reconciliation with per-payment-method tracking';



CREATE TABLE IF NOT EXISTS "public"."salary_history" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "employee_id" "uuid" NOT NULL,
    "previous_salary" numeric(12,2) DEFAULT 0,
    "new_salary" numeric(12,2) NOT NULL,
    "change_type" character varying(50) NOT NULL,
    "reason" "text",
    "changed_by" "uuid",
    "effective_date" "date" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "salary_history_change_type_check" CHECK ((("change_type")::"text" = ANY ((ARRAY['hire'::character varying, 'raise'::character varying, 'deduction'::character varying, 'promotion'::character varying, 'demotion'::character varying, 'adjustment'::character varying])::"text"[])))
);


ALTER TABLE "public"."salary_history" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."sales_daily_summary" AS
 SELECT "date"("s"."created_at") AS "sale_date",
    "s"."store_id",
    "st"."name_en" AS "store_name",
    "count"(*) AS "total_transactions",
    "sum"("s"."total_amount") AS "total_sales",
    "sum"("s"."paid_amount") AS "total_collected",
    "sum"("s"."remaining_amount") AS "total_remaining"
   FROM ("public"."sales" "s"
     LEFT JOIN "public"."stores" "st" ON (("st"."id" = "s"."store_id")))
  GROUP BY ("date"("s"."created_at")), "s"."store_id", "st"."name_en";


ALTER VIEW "public"."sales_daily_summary" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."sales_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "sale_id" "uuid",
    "product_id" "uuid",
    "store_id" "uuid",
    "product_name" "text" NOT NULL,
    "barcode" "text",
    "quantity" integer NOT NULL,
    "unit_price" numeric(10,2) NOT NULL,
    "cost_price" numeric(10,2) DEFAULT 0,
    "total_price" numeric(10,2) NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."sales_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."sales_returns" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "sale_id" "uuid",
    "returned_by" "uuid",
    "store_id" "uuid",
    "total_amount" numeric(12,2) DEFAULT 0 NOT NULL,
    "reason" "text",
    "items" "jsonb" DEFAULT '[]'::"jsonb",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "return_number" character varying(50),
    "status" character varying(20) DEFAULT 'pending'::character varying,
    "processed_by" "uuid",
    "customer_name" "text",
    "invoice_number" "text"
);


ALTER TABLE "public"."sales_returns" OWNER TO "postgres";


COMMENT ON TABLE "public"."sales_returns" IS 'Stores return transactions for completed sales, including items being returned and refund amounts';



COMMENT ON COLUMN "public"."sales_returns"."items" IS 'JSON array of returned items: [{product_id, product_name, quantity, unit_price, subtotal}]';



CREATE SEQUENCE IF NOT EXISTS "public"."sales_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."sales_seq" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."sales_targets" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "employee_id" "uuid" NOT NULL,
    "period_id" "uuid" NOT NULL,
    "target_amount" numeric(12,2) DEFAULT 0 NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."sales_targets" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash_16032026"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash_16032026" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash_17032026"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash_17032026" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash_18032026"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash_18032026" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash_19032026"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash_19032026" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_installment"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_installment" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."seq_e164947b_b8a2_4510_a86a_bd58ec3dabe3_cash"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."seq_e164947b_b8a2_4510_a86a_bd58ec3dabe3_cash" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."seq_e164947b_b8a2_4510_a86a_bd58ec3dabe3_installment"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."seq_e164947b_b8a2_4510_a86a_bd58ec3dabe3_installment" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."stock_adjustments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "adjustment_number" character varying(50) NOT NULL,
    "product_id" character varying(255),
    "store_id" "uuid",
    "adjustment_type" character varying(20) NOT NULL,
    "quantity_before" integer NOT NULL,
    "quantity_after" integer NOT NULL,
    "adjustment_quantity" integer NOT NULL,
    "reason" "text",
    "reference_number" character varying(100),
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "quantity" integer DEFAULT 0 NOT NULL,
    CONSTRAINT "stock_adjustments_adjustment_type_check" CHECK ((("adjustment_type")::"text" = ANY ((ARRAY['increase'::character varying, 'decrease'::character varying, 'set'::character varying])::"text"[])))
);


ALTER TABLE "public"."stock_adjustments" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."stock_adjustments_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."stock_adjustments_seq" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."stock_count_entries" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "session_id" "uuid",
    "product_id" character varying(255),
    "system_quantity" integer DEFAULT 0 NOT NULL,
    "counted_quantity" integer,
    "variance" integer,
    "variance_reason" "text",
    "is_counted" boolean DEFAULT false,
    "counted_notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "notes" "text",
    "counted_by" "uuid"
);


ALTER TABLE "public"."stock_count_entries" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."stock_count_sessions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "session_number" character varying(50) NOT NULL,
    "store_id" "uuid",
    "status" character varying(20) DEFAULT 'draft'::character varying,
    "notes" "text",
    "counted_by" "uuid",
    "counted_at" timestamp with time zone,
    "reviewed_by" "uuid",
    "reviewed_at" timestamp with time zone,
    "rejection_reason" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "created_by" "uuid",
    CONSTRAINT "stock_count_sessions_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['draft'::character varying, 'in_progress'::character varying, 'pending_approval'::character varying, 'approved'::character varying, 'rejected'::character varying, 'completed'::character varying])::"text"[])))
);


ALTER TABLE "public"."stock_count_sessions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."stock_notifications" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "product_id" character varying(255),
    "store_id" "uuid",
    "notification_type" character varying(20) NOT NULL,
    "title" character varying(200) NOT NULL,
    "message" "text" NOT NULL,
    "quantity_before" integer DEFAULT 0,
    "quantity_after" integer DEFAULT 0,
    "threshold_level" integer,
    "is_read" boolean DEFAULT false,
    "is_resolved" boolean DEFAULT false,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "resolved_at" timestamp with time zone,
    "resolved_by" "uuid",
    CONSTRAINT "stock_notifications_notification_type_check" CHECK ((("notification_type")::"text" = ANY ((ARRAY['low_stock'::character varying, 'out_of_stock'::character varying, 'stock_transfer'::character varying, 'manual_adjustment'::character varying])::"text"[])))
);


ALTER TABLE "public"."stock_notifications" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."stock_shortage_deductions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "employee_id" "uuid" NOT NULL,
    "period_id" "uuid" NOT NULL,
    "shortage_amount" numeric(12,2) DEFAULT 0 NOT NULL,
    "deduction_amount" numeric(12,2) DEFAULT 0 NOT NULL,
    "notes" "text",
    "recorded_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."stock_shortage_deductions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."stock_transactions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "product_id" character varying(255),
    "store_id" "uuid",
    "transaction_type" character varying(20) NOT NULL,
    "quantity" integer NOT NULL,
    "previous_quantity" integer DEFAULT 0,
    "new_quantity" integer DEFAULT 0,
    "unit_cost" numeric(12,2) DEFAULT 0,
    "total_cost" numeric(12,2) DEFAULT 0,
    "reference_number" character varying(50),
    "supplier_name" character varying(200),
    "notes" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "stock_transactions_transaction_type_check" CHECK ((("transaction_type")::"text" = ANY ((ARRAY['receive'::character varying, 'transfer_in'::character varying, 'transfer_out'::character varying, 'adjustment'::character varying, 'return'::character varying, 'sale'::character varying])::"text"[])))
);


ALTER TABLE "public"."stock_transactions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."stock_transfer_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "transfer_id" "uuid",
    "product_id" character varying(255),
    "quantity" integer NOT NULL,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."stock_transfer_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."stock_transfers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "transfer_number" character varying(50) NOT NULL,
    "from_store_id" "uuid",
    "to_store_id" "uuid",
    "status" character varying(20) DEFAULT 'pending'::character varying,
    "notes" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "completed_at" timestamp with time zone,
    "cancelled_at" timestamp with time zone,
    "cancelled_by" "uuid",
    "cancellation_reason" "text",
    "reviewed_at" timestamp with time zone,
    "review_notes" "text",
    "is_reviewed" boolean DEFAULT false,
    "reviewed_by" "uuid",
    CONSTRAINT "stock_transfers_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['pending'::character varying, 'in_transit'::character varying, 'completed'::character varying, 'cancelled'::character varying])::"text"[])))
);


ALTER TABLE "public"."stock_transfers" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."stock_transfers_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."stock_transfers_seq" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."store_cash_invoice_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."store_cash_invoice_seq" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."store_invoice_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."store_invoice_seq" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."store_laybuy_invoice_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."store_laybuy_invoice_seq" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."store_types" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name_en" character varying(100) NOT NULL,
    "name_ar" character varying(100) NOT NULL,
    "description" "text",
    "is_active" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."store_types" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."supplier_accounts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "supplier_id" character varying(50) NOT NULL,
    "opening_balance" numeric(12,2) DEFAULT 0,
    "current_balance" numeric(12,2) DEFAULT 0,
    "total_purchases" numeric(12,2) DEFAULT 0,
    "total_paid" numeric(12,2) DEFAULT 0,
    "total_credit" numeric(12,2) DEFAULT 0,
    "credit_limit" numeric(12,2) DEFAULT 0,
    "last_transaction_date" "date",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."supplier_accounts" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."supplier_invoices" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "invoice_number" character varying(50) NOT NULL,
    "purchase_order_id" character varying(50),
    "supplier_id" character varying(50) NOT NULL,
    "invoice_date" "date" DEFAULT CURRENT_DATE NOT NULL,
    "due_date" "date",
    "subtotal" numeric(12,2) DEFAULT 0,
    "discount_amount" numeric(12,2) DEFAULT 0,
    "total_amount" numeric(12,2) DEFAULT 0,
    "paid_amount" numeric(12,2) DEFAULT 0,
    "payment_status" character varying(20) DEFAULT 'unpaid'::character varying,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "supplier_invoices_payment_status_check" CHECK ((("payment_status")::"text" = ANY ((ARRAY['unpaid'::character varying, 'partial'::character varying, 'paid'::character varying, 'cancelled'::character varying])::"text"[])))
);


ALTER TABLE "public"."supplier_invoices" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."supplier_payments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "payment_number" character varying(50) NOT NULL,
    "supplier_id" character varying(50) NOT NULL,
    "invoice_id" character varying(50),
    "purchase_order_id" character varying(50),
    "payment_date" "date" DEFAULT CURRENT_DATE NOT NULL,
    "amount" numeric(12,2) NOT NULL,
    "payment_method" character varying(30) DEFAULT 'cash'::character varying,
    "reference_number" character varying(100),
    "notes" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "supplier_payments_payment_method_check" CHECK ((("payment_method")::"text" = ANY ((ARRAY['cash'::character varying, 'bank_transfer'::character varying, 'cheque'::character varying, 'other'::character varying])::"text"[])))
);


ALTER TABLE "public"."supplier_payments" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."suppliers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" character varying(200) NOT NULL,
    "email" character varying(100),
    "phone" character varying(20),
    "address" "text",
    "contact_person" character varying(100),
    "is_active" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "city" character varying(100)
);


ALTER TABLE "public"."suppliers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."tasks" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "title" "text" NOT NULL,
    "description" "text",
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "priority" "text" DEFAULT 'medium'::"text" NOT NULL,
    "assigned_to" "uuid",
    "assigned_name" "text",
    "created_by" "uuid",
    "creator_name" "text",
    "due_date" "date",
    "category" "text" DEFAULT 'general'::"text",
    "notes" "text",
    "progress" integer DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "tasks_priority_check" CHECK (("priority" = ANY (ARRAY['low'::"text", 'medium'::"text", 'high'::"text", 'critical'::"text"]))),
    CONSTRAINT "tasks_progress_check" CHECK ((("progress" >= 0) AND ("progress" <= 100))),
    CONSTRAINT "tasks_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'in_progress'::"text", 'partial'::"text", 'completed'::"text", 'cancelled'::"text"])))
);


ALTER TABLE "public"."tasks" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."tax_rates" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" character varying(100) NOT NULL,
    "name_ar" character varying(100),
    "rate" numeric(8,4) NOT NULL,
    "is_active" boolean DEFAULT true,
    "is_default" boolean DEFAULT false,
    "is_inclusive" boolean DEFAULT false,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."tax_rates" OWNER TO "postgres";


COMMENT ON TABLE "public"."tax_rates" IS 'Configurable tax rates for sales and purchases';



CREATE TABLE IF NOT EXISTS "public"."tax_transactions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "transaction_type" character varying(50) NOT NULL,
    "transaction_id" "uuid" NOT NULL,
    "tax_rate_id" "uuid",
    "taxable_amount" numeric(12,2) NOT NULL,
    "tax_amount" numeric(12,2) NOT NULL,
    "is_inclusive" boolean DEFAULT false,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."tax_transactions" OWNER TO "postgres";


COMMENT ON TABLE "public"."tax_transactions" IS 'Tracks tax applied to each transaction';



CREATE OR REPLACE VIEW "public"."transaction_summary_view" AS
 SELECT 'sale'::"text" AS "transaction_type",
    "s"."id",
    "s"."invoice_number" AS "reference",
    "s"."created_at" AS "transaction_date",
    "s"."total_amount" AS "amount",
    "s"."payment_method",
    "s"."sale_type",
    "s"."store_id",
    "s"."created_by" AS "employee_id"
   FROM "public"."sales" "s"
  WHERE (("s"."status")::"text" = 'completed'::"text")
UNION ALL
 SELECT 'installment_payment'::"text" AS "transaction_type",
    "ip"."id",
    ((("s"."invoice_number")::"text" || ' - Inst '::"text") || ("ip"."id")::"text") AS "reference",
    "ip"."payment_date" AS "transaction_date",
    "ip"."amount",
    "ip"."payment_method",
    'collection'::character varying AS "sale_type",
    "s"."store_id",
    "ip"."received_by" AS "employee_id"
   FROM (("public"."installment_payments" "ip"
     JOIN "public"."installments" "i" ON (("i"."id" = "ip"."installment_id")))
     JOIN "public"."sales" "s" ON (("s"."id" = "i"."sale_id")))
UNION ALL
 SELECT 'expense'::"text" AS "transaction_type",
    "e"."id",
    "e"."description" AS "reference",
    "e"."expense_date" AS "transaction_date",
    "e"."amount",
    "e"."payment_method",
    'expense'::character varying AS "sale_type",
    "e"."store_id",
    "e"."created_by" AS "employee_id"
   FROM "public"."expenses" "e"
  WHERE ("e"."status" = 'approved'::"text")
UNION ALL
 SELECT 'return'::"text" AS "transaction_type",
    "sr"."id",
    ('Return-'::"text" || ("sr"."id")::"text") AS "reference",
    "sr"."created_at" AS "transaction_date",
    "sr"."total_amount" AS "amount",
    'cash'::character varying AS "payment_method",
    'return'::character varying AS "sale_type",
    "sr"."store_id",
    "sr"."returned_by" AS "employee_id"
   FROM "public"."sales_returns" "sr"
UNION ALL
 SELECT 'handover'::"text" AS "transaction_type",
    "ch"."id",
    "ch"."handover_type" AS "reference",
    "ch"."handover_date" AS "transaction_date",
    "ch"."amount",
    "ch"."handover_type" AS "payment_method",
    'handover'::character varying AS "sale_type",
    "ch"."store_id",
    "ch"."employee_id"
   FROM "public"."cash_handovers" "ch"
  WHERE (("ch"."status")::"text" = 'accepted'::"text");


ALTER VIEW "public"."transaction_summary_view" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_roles" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "store_id" "uuid",
    "role" character varying(20) DEFAULT 'cashier'::character varying,
    "name" character varying(200),
    "is_active" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "last_cash_date" "date",
    "is_hidden" boolean DEFAULT false,
    "email" character varying(255),
    "deleted_at" timestamp with time zone,
    CONSTRAINT "user_roles_role_check" CHECK ((("role")::"text" = ANY ((ARRAY['admin'::character varying, 'manager'::character varying, 'cashier'::character varying, 'collector'::character varying, 'field_agent'::character varying, 'super_admin'::character varying])::"text"[])))
);


ALTER TABLE "public"."user_roles" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."v_purchase_orders" AS
 SELECT "po"."id",
    "po"."order_number",
    "po"."supplier_id",
    "po"."supplier_name",
    "po"."store_id",
    "po"."store_name",
    "po"."order_date",
    "po"."expected_date",
    "po"."subtotal",
    "po"."discount_amount",
    "po"."total_amount",
    "po"."paid_amount",
    "po"."payment_type",
    "po"."payment_status",
    "po"."status",
    "po"."notes",
    "po"."created_at",
    "po"."updated_at",
    "s"."email" AS "supplier_email",
    "st"."name_en" AS "store_name_display"
   FROM (("public"."purchase_orders" "po"
     LEFT JOIN "public"."suppliers" "s" ON ((("po"."supplier_id")::"text" = ("s"."id")::"text")))
     LEFT JOIN "public"."stores" "st" ON ((("po"."store_id")::"text" = ("st"."id")::"text")));


ALTER VIEW "public"."v_purchase_orders" OWNER TO "postgres";


ALTER TABLE ONLY "public"."price_types" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."price_types_id_seq"'::"regclass");



ALTER TABLE ONLY "public"."accounting_periods"
    ADD CONSTRAINT "accounting_periods_fiscal_year_id_period_number_key" UNIQUE ("fiscal_year_id", "period_number");



ALTER TABLE ONLY "public"."accounting_periods"
    ADD CONSTRAINT "accounting_periods_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."accounts"
    ADD CONSTRAINT "accounts_chart_of_account_id_branch_id_fiscal_year_id_perio_key" UNIQUE ("chart_of_account_id", "branch_id", "fiscal_year_id", "period_id");



ALTER TABLE ONLY "public"."accounts"
    ADD CONSTRAINT "accounts_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."activation_logs"
    ADD CONSTRAINT "activation_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."audit_log"
    ADD CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."cash_handovers"
    ADD CONSTRAINT "cash_handovers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."cash_surplus"
    ADD CONSTRAINT "cash_surplus_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."categories"
    ADD CONSTRAINT "categories_name_key" UNIQUE ("name");



ALTER TABLE ONLY "public"."categories"
    ADD CONSTRAINT "categories_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."chart_of_accounts"
    ADD CONSTRAINT "chart_of_accounts_account_code_branch_id_key" UNIQUE ("account_code", "branch_id");



ALTER TABLE ONLY "public"."chart_of_accounts"
    ADD CONSTRAINT "chart_of_accounts_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."commission_calculations"
    ADD CONSTRAINT "commission_calculations_employee_id_period_id_key" UNIQUE ("employee_id", "period_id");



ALTER TABLE ONLY "public"."commission_calculations"
    ADD CONSTRAINT "commission_calculations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."commission_periods"
    ADD CONSTRAINT "commission_periods_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."company_settings"
    ADD CONSTRAINT "company_settings_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."currencies"
    ADD CONSTRAINT "currencies_code_key" UNIQUE ("code");



ALTER TABLE ONLY "public"."currencies"
    ADD CONSTRAINT "currencies_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."currency_rates"
    ADD CONSTRAINT "currency_rates_from_currency_id_to_currency_id_effective_da_key" UNIQUE ("from_currency_id", "to_currency_id", "effective_date");



ALTER TABLE ONLY "public"."currency_rates"
    ADD CONSTRAINT "currency_rates_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."customers"
    ADD CONSTRAINT "customers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."daily_cash"
    ADD CONSTRAINT "daily_cash_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."daily_cash_register"
    ADD CONSTRAINT "daily_cash_register_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."daily_cash_register"
    ADD CONSTRAINT "daily_cash_register_store_id_register_date_key" UNIQUE ("store_id", "register_date");



ALTER TABLE ONLY "public"."daily_cash"
    ADD CONSTRAINT "daily_cash_store_id_date_key" UNIQUE ("store_id", "date");



ALTER TABLE ONLY "public"."daily_collections"
    ADD CONSTRAINT "daily_collections_branch_id_user_id_payment_method_id_colle_key" UNIQUE ("branch_id", "user_id", "payment_method_id", "collection_date");



ALTER TABLE ONLY "public"."daily_collections"
    ADD CONSTRAINT "daily_collections_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."daily_financial_summary"
    ADD CONSTRAINT "daily_financial_summary_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."daily_financial_summary"
    ADD CONSTRAINT "daily_financial_summary_store_id_summary_date_employee_id_key" UNIQUE ("store_id", "summary_date", "employee_id");



ALTER TABLE ONLY "public"."daily_reconciliation"
    ADD CONSTRAINT "daily_reconciliation_branch_id_reconciliation_date_key" UNIQUE ("branch_id", "reconciliation_date");



ALTER TABLE ONLY "public"."daily_reconciliation"
    ADD CONSTRAINT "daily_reconciliation_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."deposit_records"
    ADD CONSTRAINT "deposit_records_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."employee_attendance"
    ADD CONSTRAINT "employee_attendance_employee_id_attendance_date_key" UNIQUE ("employee_id", "attendance_date");



ALTER TABLE ONLY "public"."employee_attendance"
    ADD CONSTRAINT "employee_attendance_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."employee_audit_log"
    ADD CONSTRAINT "employee_audit_log_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."employee_bonuses"
    ADD CONSTRAINT "employee_bonuses_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."employee_daily_summary"
    ADD CONSTRAINT "employee_daily_summary_employee_id_store_id_work_date_key" UNIQUE ("employee_id", "store_id", "work_date");



ALTER TABLE ONLY "public"."employee_daily_summary"
    ADD CONSTRAINT "employee_daily_summary_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."employee_deductions"
    ADD CONSTRAINT "employee_deductions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."employee_documents"
    ADD CONSTRAINT "employee_documents_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."employee_field_trips"
    ADD CONSTRAINT "employee_field_trips_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."employee_leave_requests"
    ADD CONSTRAINT "employee_leave_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."employee_performance"
    ADD CONSTRAINT "employee_performance_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."employee_performance_reviews"
    ADD CONSTRAINT "employee_performance_reviews_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."employee_positions"
    ADD CONSTRAINT "employee_positions_code_key" UNIQUE ("code");



ALTER TABLE ONLY "public"."employee_positions"
    ADD CONSTRAINT "employee_positions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."employees"
    ADD CONSTRAINT "employees_employee_code_key" UNIQUE ("employee_code");



ALTER TABLE ONLY "public"."employees"
    ADD CONSTRAINT "employees_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."expense_categories"
    ADD CONSTRAINT "expense_categories_name_key" UNIQUE ("name");



ALTER TABLE ONLY "public"."expense_categories"
    ADD CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."expense_types"
    ADD CONSTRAINT "expense_types_code_key" UNIQUE ("code");



ALTER TABLE ONLY "public"."expense_types"
    ADD CONSTRAINT "expense_types_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."expenses"
    ADD CONSTRAINT "expenses_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."financial_audit_trail"
    ADD CONSTRAINT "financial_audit_trail_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."fiscal_years"
    ADD CONSTRAINT "fiscal_years_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."fiscal_years"
    ADD CONSTRAINT "fiscal_years_year_key" UNIQUE ("year");



ALTER TABLE ONLY "public"."global_settings"
    ADD CONSTRAINT "global_settings_pkey" PRIMARY KEY ("key");



ALTER TABLE ONLY "public"."installment_payments"
    ADD CONSTRAINT "installment_payments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."installments"
    ADD CONSTRAINT "installments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."journal_entries"
    ADD CONSTRAINT "journal_entries_entry_number_branch_id_key" UNIQUE ("entry_number", "branch_id");



ALTER TABLE ONLY "public"."journal_entries"
    ADD CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."journal_entry_items"
    ADD CONSTRAINT "journal_entry_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."journal_entry_lines"
    ADD CONSTRAINT "journal_entry_lines_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."licensed_devices"
    ADD CONSTRAINT "licensed_devices_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."licenses"
    ADD CONSTRAINT "licenses_license_key_key" UNIQUE ("license_key");



ALTER TABLE ONLY "public"."licenses"
    ADD CONSTRAINT "licenses_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."offers"
    ADD CONSTRAINT "offers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_request_items"
    ADD CONSTRAINT "order_request_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_requests"
    ADD CONSTRAINT "order_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_requests"
    ADD CONSTRAINT "order_requests_request_number_key" UNIQUE ("request_number");



ALTER TABLE ONLY "public"."payment_methods"
    ADD CONSTRAINT "payment_methods_name_key" UNIQUE ("name");



ALTER TABLE ONLY "public"."payment_methods"
    ADD CONSTRAINT "payment_methods_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."payroll"
    ADD CONSTRAINT "payroll_employee_id_period_start_period_end_key" UNIQUE ("employee_id", "period_start", "period_end");



ALTER TABLE ONLY "public"."payroll"
    ADD CONSTRAINT "payroll_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."price_types"
    ADD CONSTRAINT "price_types_code_key" UNIQUE ("code");



ALTER TABLE ONLY "public"."price_types"
    ADD CONSTRAINT "price_types_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_offers"
    ADD CONSTRAINT "product_offers_offer_id_product_id_store_id_key" UNIQUE ("offer_id", "product_id", "store_id");



ALTER TABLE ONLY "public"."product_offers"
    ADD CONSTRAINT "product_offers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_prices"
    ADD CONSTRAINT "product_prices_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_prices"
    ADD CONSTRAINT "product_prices_product_id_price_type_id_store_id_key" UNIQUE ("product_id", "price_type_id", "store_id");



ALTER TABLE ONLY "public"."product_stock"
    ADD CONSTRAINT "product_stock_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_stock"
    ADD CONSTRAINT "product_stock_product_id_store_id_key" UNIQUE ("product_id", "store_id");



ALTER TABLE ONLY "public"."product_stock"
    ADD CONSTRAINT "product_stock_product_id_store_id_unique" UNIQUE ("product_id", "store_id");



ALTER TABLE ONLY "public"."product_stock"
    ADD CONSTRAINT "product_stock_product_store_unique" UNIQUE ("product_id", "store_id");



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_barcode_key" UNIQUE ("barcode");



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."purchase_deliveries"
    ADD CONSTRAINT "purchase_deliveries_delivery_number_key" UNIQUE ("delivery_number");



ALTER TABLE ONLY "public"."purchase_deliveries"
    ADD CONSTRAINT "purchase_deliveries_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."purchase_delivery_items"
    ADD CONSTRAINT "purchase_delivery_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."purchase_items"
    ADD CONSTRAINT "purchase_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."purchase_notifications"
    ADD CONSTRAINT "purchase_notifications_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."purchase_order_items"
    ADD CONSTRAINT "purchase_order_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."purchase_orders"
    ADD CONSTRAINT "purchase_orders_order_number_key" UNIQUE ("order_number");



ALTER TABLE ONLY "public"."purchase_orders"
    ADD CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."purchases"
    ADD CONSTRAINT "purchases_invoice_number_key" UNIQUE ("invoice_number");



ALTER TABLE ONLY "public"."purchases"
    ADD CONSTRAINT "purchases_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."reconciliation_records"
    ADD CONSTRAINT "reconciliation_records_branch_id_reconciliation_date_key" UNIQUE ("branch_id", "reconciliation_date");



ALTER TABLE ONLY "public"."reconciliation_records"
    ADD CONSTRAINT "reconciliation_records_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."salary_history"
    ADD CONSTRAINT "salary_history_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sale_items"
    ADD CONSTRAINT "sale_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_invoice_number_key" UNIQUE ("invoice_number");



ALTER TABLE ONLY "public"."sales_items"
    ADD CONSTRAINT "sales_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sales_returns"
    ADD CONSTRAINT "sales_returns_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sales_targets"
    ADD CONSTRAINT "sales_targets_employee_id_period_id_key" UNIQUE ("employee_id", "period_id");



ALTER TABLE ONLY "public"."sales_targets"
    ADD CONSTRAINT "sales_targets_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."stock_adjustments"
    ADD CONSTRAINT "stock_adjustments_adjustment_number_key" UNIQUE ("adjustment_number");



ALTER TABLE ONLY "public"."stock_adjustments"
    ADD CONSTRAINT "stock_adjustments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."stock_count_entries"
    ADD CONSTRAINT "stock_count_entries_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."stock_count_entries"
    ADD CONSTRAINT "stock_count_entries_session_id_product_id_key" UNIQUE ("session_id", "product_id");



ALTER TABLE ONLY "public"."stock_count_sessions"
    ADD CONSTRAINT "stock_count_sessions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."stock_count_sessions"
    ADD CONSTRAINT "stock_count_sessions_session_number_key" UNIQUE ("session_number");



ALTER TABLE ONLY "public"."stock_notifications"
    ADD CONSTRAINT "stock_notifications_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."stock_shortage_deductions"
    ADD CONSTRAINT "stock_shortage_deductions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."stock_transactions"
    ADD CONSTRAINT "stock_transactions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."stock_transfer_items"
    ADD CONSTRAINT "stock_transfer_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."stock_transfers"
    ADD CONSTRAINT "stock_transfers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."stock_transfers"
    ADD CONSTRAINT "stock_transfers_transfer_number_key" UNIQUE ("transfer_number");



ALTER TABLE ONLY "public"."store_types"
    ADD CONSTRAINT "store_types_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."stores"
    ADD CONSTRAINT "stores_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."supplier_accounts"
    ADD CONSTRAINT "supplier_accounts_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."supplier_accounts"
    ADD CONSTRAINT "supplier_accounts_supplier_id_key" UNIQUE ("supplier_id");



ALTER TABLE ONLY "public"."supplier_invoices"
    ADD CONSTRAINT "supplier_invoices_invoice_number_key" UNIQUE ("invoice_number");



ALTER TABLE ONLY "public"."supplier_invoices"
    ADD CONSTRAINT "supplier_invoices_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."supplier_payments"
    ADD CONSTRAINT "supplier_payments_payment_number_key" UNIQUE ("payment_number");



ALTER TABLE ONLY "public"."supplier_payments"
    ADD CONSTRAINT "supplier_payments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."suppliers"
    ADD CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tasks"
    ADD CONSTRAINT "tasks_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tax_rates"
    ADD CONSTRAINT "tax_rates_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tax_transactions"
    ADD CONSTRAINT "tax_transactions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tax_transactions"
    ADD CONSTRAINT "tax_transactions_transaction_type_transaction_id_tax_rate_i_key" UNIQUE ("transaction_type", "transaction_id", "tax_rate_id");



ALTER TABLE ONLY "public"."user_profiles"
    ADD CONSTRAINT "user_profiles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."user_roles"
    ADD CONSTRAINT "user_roles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."user_roles"
    ADD CONSTRAINT "user_roles_user_id_key" UNIQUE ("user_id");



CREATE INDEX "daily_reconciliation_branch_id_idx" ON "public"."daily_reconciliation" USING "btree" ("branch_id");



CREATE INDEX "daily_reconciliation_reconciliation_date_idx" ON "public"."daily_reconciliation" USING "btree" ("reconciliation_date");



CREATE INDEX "daily_reconciliation_status_idx" ON "public"."daily_reconciliation" USING "btree" ("status");



CREATE INDEX "financial_audit_trail_record_id_idx" ON "public"."financial_audit_trail" USING "btree" ("record_id");



CREATE INDEX "financial_audit_trail_table_name_idx" ON "public"."financial_audit_trail" USING "btree" ("table_name");



CREATE INDEX "financial_audit_trail_timestamp_idx" ON "public"."financial_audit_trail" USING "btree" ("timestamp");



CREATE INDEX "financial_audit_trail_user_id_idx" ON "public"."financial_audit_trail" USING "btree" ("user_id");



CREATE INDEX "idx_accounts_branch" ON "public"."accounts" USING "btree" ("branch_id");



CREATE INDEX "idx_accounts_coa" ON "public"."accounts" USING "btree" ("chart_of_account_id");



CREATE INDEX "idx_accounts_period" ON "public"."accounts" USING "btree" ("period_id");



CREATE INDEX "idx_activation_logs_created" ON "public"."activation_logs" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_activation_logs_license" ON "public"."activation_logs" USING "btree" ("license_key");



CREATE INDEX "idx_audit_log_record" ON "public"."audit_log" USING "btree" ("record_id");



CREATE INDEX "idx_audit_log_table" ON "public"."audit_log" USING "btree" ("table_name");



CREATE INDEX "idx_audit_log_timestamp" ON "public"."audit_log" USING "btree" ("timestamp");



CREATE INDEX "idx_audit_log_user" ON "public"."audit_log" USING "btree" ("user_id");



CREATE INDEX "idx_cash_handovers_date" ON "public"."cash_handovers" USING "btree" ("handover_date");



CREATE INDEX "idx_cash_handovers_employee" ON "public"."cash_handovers" USING "btree" ("employee_id");



CREATE INDEX "idx_cash_handovers_status" ON "public"."cash_handovers" USING "btree" ("status");



CREATE INDEX "idx_cash_handovers_store" ON "public"."cash_handovers" USING "btree" ("store_id");



CREATE INDEX "idx_cash_surplus_customer" ON "public"."cash_surplus" USING "btree" ("customer_id");



CREATE INDEX "idx_cash_surplus_sale" ON "public"."cash_surplus" USING "btree" ("sale_id");



CREATE INDEX "idx_cash_surplus_status" ON "public"."cash_surplus" USING "btree" ("status");



CREATE INDEX "idx_coa_branch" ON "public"."chart_of_accounts" USING "btree" ("branch_id");



CREATE INDEX "idx_coa_parent" ON "public"."chart_of_accounts" USING "btree" ("parent_account_id");



CREATE INDEX "idx_coa_type" ON "public"."chart_of_accounts" USING "btree" ("account_type");



CREATE INDEX "idx_daily_cash_register_date" ON "public"."daily_cash_register" USING "btree" ("register_date");



CREATE INDEX "idx_daily_cash_register_store_date" ON "public"."daily_cash_register" USING "btree" ("store_id", "register_date");



CREATE INDEX "idx_daily_collections_branch" ON "public"."daily_collections" USING "btree" ("branch_id");



CREATE INDEX "idx_daily_collections_date" ON "public"."daily_collections" USING "btree" ("collection_date");



CREATE INDEX "idx_daily_collections_user" ON "public"."daily_collections" USING "btree" ("user_id");



CREATE INDEX "idx_daily_reconciliation_date" ON "public"."daily_reconciliation" USING "btree" ("reconciliation_date");



CREATE INDEX "idx_daily_reconciliation_employee" ON "public"."daily_reconciliation" USING "btree" ("employee_id");



CREATE INDEX "idx_daily_reconciliation_store" ON "public"."daily_reconciliation" USING "btree" ("store_id");



CREATE INDEX "idx_deposit_date" ON "public"."deposit_records" USING "btree" ("deposit_date");



CREATE INDEX "idx_deposit_employee" ON "public"."deposit_records" USING "btree" ("employee_id");



CREATE INDEX "idx_emp_audit_date" ON "public"."employee_audit_log" USING "btree" ("change_date");



CREATE INDEX "idx_emp_audit_employee" ON "public"."employee_audit_log" USING "btree" ("employee_id");



CREATE INDEX "idx_emp_field_trips_date" ON "public"."employee_field_trips" USING "btree" ("departure_time");



CREATE INDEX "idx_emp_field_trips_employee" ON "public"."employee_field_trips" USING "btree" ("employee_id");



CREATE INDEX "idx_emp_reviews_employee" ON "public"."employee_performance_reviews" USING "btree" ("employee_id");



CREATE INDEX "idx_employee_attendance_date" ON "public"."employee_attendance" USING "btree" ("attendance_date");



CREATE INDEX "idx_employee_attendance_employee" ON "public"."employee_attendance" USING "btree" ("employee_id");



CREATE INDEX "idx_employee_bonuses_employee" ON "public"."employee_bonuses" USING "btree" ("employee_id");



CREATE INDEX "idx_employee_daily_date" ON "public"."employee_daily_summary" USING "btree" ("work_date");



CREATE INDEX "idx_employee_daily_employee" ON "public"."employee_daily_summary" USING "btree" ("employee_id");



CREATE INDEX "idx_employee_daily_store" ON "public"."employee_daily_summary" USING "btree" ("store_id");



CREATE INDEX "idx_employee_deductions_employee" ON "public"."employee_deductions" USING "btree" ("employee_id");



CREATE INDEX "idx_employee_documents_employee" ON "public"."employee_documents" USING "btree" ("employee_id");



CREATE INDEX "idx_employee_leave_employee" ON "public"."employee_leave_requests" USING "btree" ("employee_id");



CREATE INDEX "idx_installment_payments_installment_id" ON "public"."installment_payments" USING "btree" ("installment_id");



CREATE INDEX "idx_installment_payments_payment_date" ON "public"."installment_payments" USING "btree" ("payment_date");



CREATE INDEX "idx_installment_payments_received_by" ON "public"."installment_payments" USING "btree" ("received_by");



CREATE INDEX "idx_installment_payments_store_id" ON "public"."installment_payments" USING "btree" ("store_id");



CREATE INDEX "idx_installments_customer_id" ON "public"."installments" USING "btree" ("customer_id");



CREATE INDEX "idx_installments_next_due_date" ON "public"."installments" USING "btree" ("next_due_date");



CREATE INDEX "idx_installments_sale_id" ON "public"."installments" USING "btree" ("sale_id");



CREATE INDEX "idx_installments_status" ON "public"."installments" USING "btree" ("status");



CREATE INDEX "idx_installments_store_id" ON "public"."installments" USING "btree" ("store_id");



CREATE INDEX "idx_journal_entries_branch" ON "public"."journal_entries" USING "btree" ("branch_id");



CREATE INDEX "idx_journal_entries_date" ON "public"."journal_entries" USING "btree" ("entry_date");



CREATE INDEX "idx_journal_entries_reference" ON "public"."journal_entries" USING "btree" ("reference_number");



CREATE INDEX "idx_journal_entries_status" ON "public"."journal_entries" USING "btree" ("status");



CREATE INDEX "idx_journal_lines_account" ON "public"."journal_entry_lines" USING "btree" ("account_id");



CREATE INDEX "idx_journal_lines_entry" ON "public"."journal_entry_lines" USING "btree" ("journal_entry_id");



CREATE INDEX "idx_journal_lines_reference" ON "public"."journal_entry_lines" USING "btree" ("reference_id", "reference_type");



CREATE INDEX "idx_licensed_devices_fingerprint" ON "public"."licensed_devices" USING "btree" ("device_fingerprint");



CREATE INDEX "idx_licensed_devices_license" ON "public"."licensed_devices" USING "btree" ("license_id");



CREATE INDEX "idx_order_request_items_order_request_id" ON "public"."order_request_items" USING "btree" ("order_request_id");



CREATE INDEX "idx_order_request_items_product_id" ON "public"."order_request_items" USING "btree" ("product_id");



CREATE INDEX "idx_order_requests_requested_by" ON "public"."order_requests" USING "btree" ("requested_by");



CREATE INDEX "idx_order_requests_status" ON "public"."order_requests" USING "btree" ("status");



CREATE INDEX "idx_order_requests_store_id" ON "public"."order_requests" USING "btree" ("store_id");



CREATE INDEX "idx_payroll_employee" ON "public"."payroll" USING "btree" ("employee_id");



CREATE INDEX "idx_payroll_period" ON "public"."payroll" USING "btree" ("period_start", "period_end");



CREATE INDEX "idx_product_offers_product_id" ON "public"."product_offers" USING "btree" ("product_id");



CREATE INDEX "idx_product_prices_product_id" ON "public"."product_prices" USING "btree" ("product_id");



CREATE INDEX "idx_product_stock_product_id" ON "public"."product_stock" USING "btree" ("product_id");



CREATE INDEX "idx_product_stock_stock_quantity" ON "public"."product_stock" USING "btree" ("stock_quantity");



CREATE INDEX "idx_product_stock_store_id" ON "public"."product_stock" USING "btree" ("store_id");



CREATE INDEX "idx_products_stock_quantity" ON "public"."products" USING "btree" ("stock_quantity");



CREATE INDEX "idx_purchase_items_product_id" ON "public"."purchase_items" USING "btree" ("product_id");



CREATE INDEX "idx_purchases_invoice_date" ON "public"."purchases" USING "btree" ("invoice_date");



CREATE INDEX "idx_purchases_product_id" ON "public"."purchases" USING "btree" ("product_id");



CREATE INDEX "idx_purchases_purchase_date" ON "public"."purchases" USING "btree" ("purchase_date");



CREATE INDEX "idx_purchases_status" ON "public"."purchases" USING "btree" ("status");



CREATE INDEX "idx_purchases_supplier_id" ON "public"."purchases" USING "btree" ("supplier_id");



CREATE INDEX "idx_purchases_total_price" ON "public"."purchases" USING "btree" ("total_price");



CREATE INDEX "idx_reconciliation_branch" ON "public"."reconciliation_records" USING "btree" ("branch_id");



CREATE INDEX "idx_reconciliation_date" ON "public"."reconciliation_records" USING "btree" ("reconciliation_date");



CREATE INDEX "idx_reconciliation_status" ON "public"."reconciliation_records" USING "btree" ("status");



CREATE INDEX "idx_salary_history_employee" ON "public"."salary_history" USING "btree" ("employee_id");



CREATE INDEX "idx_sale_items_product_id" ON "public"."sale_items" USING "btree" ("product_id");



CREATE INDEX "idx_sales_date" ON "public"."sales" USING "btree" ("date");



CREATE INDEX "idx_sales_invoice_number" ON "public"."sales" USING "btree" ("invoice_number");



CREATE INDEX "idx_sales_items_sale_id" ON "public"."sales_items" USING "btree" ("sale_id");



CREATE INDEX "idx_sales_items_store_id" ON "public"."sales_items" USING "btree" ("store_id");



CREATE INDEX "idx_sales_returns_created_at" ON "public"."sales_returns" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_sales_returns_sale" ON "public"."sales_returns" USING "btree" ("sale_id");



CREATE INDEX "idx_sales_returns_sale_id" ON "public"."sales_returns" USING "btree" ("sale_id");



CREATE INDEX "idx_sales_returns_store" ON "public"."sales_returns" USING "btree" ("store_id");



CREATE INDEX "idx_sales_returns_store_id" ON "public"."sales_returns" USING "btree" ("store_id");



CREATE INDEX "idx_sales_store_invoice" ON "public"."sales" USING "btree" ("store_id", "invoice_number");



CREATE INDEX "idx_stock_adjustments_created_at" ON "public"."stock_adjustments" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_stock_adjustments_product" ON "public"."stock_adjustments" USING "btree" ("product_id");



CREATE INDEX "idx_stock_adjustments_product_id" ON "public"."stock_adjustments" USING "btree" ("product_id");



CREATE INDEX "idx_stock_adjustments_store" ON "public"."stock_adjustments" USING "btree" ("store_id");



CREATE INDEX "idx_stock_count_entries_product" ON "public"."stock_count_entries" USING "btree" ("product_id");



CREATE INDEX "idx_stock_count_entries_product_id" ON "public"."stock_count_entries" USING "btree" ("product_id");



CREATE INDEX "idx_stock_count_entries_session" ON "public"."stock_count_entries" USING "btree" ("session_id");



CREATE INDEX "idx_stock_count_sessions_created_at" ON "public"."stock_count_sessions" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_stock_count_sessions_status" ON "public"."stock_count_sessions" USING "btree" ("status");



CREATE INDEX "idx_stock_count_sessions_store" ON "public"."stock_count_sessions" USING "btree" ("store_id");



CREATE INDEX "idx_stock_notifications_created_at" ON "public"."stock_notifications" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_stock_notifications_is_read" ON "public"."stock_notifications" USING "btree" ("is_read");



CREATE INDEX "idx_stock_notifications_product" ON "public"."stock_notifications" USING "btree" ("product_id");



CREATE INDEX "idx_stock_notifications_product_id" ON "public"."stock_notifications" USING "btree" ("product_id");



CREATE INDEX "idx_stock_notifications_store" ON "public"."stock_notifications" USING "btree" ("store_id");



CREATE INDEX "idx_stock_transactions_product_id" ON "public"."stock_transactions" USING "btree" ("product_id");



CREATE INDEX "idx_stock_transactions_reference" ON "public"."stock_transactions" USING "btree" ("reference_number");



CREATE INDEX "idx_stock_transactions_store_id" ON "public"."stock_transactions" USING "btree" ("store_id");



CREATE INDEX "idx_stock_transfer_items_product" ON "public"."stock_transfer_items" USING "btree" ("product_id");



CREATE INDEX "idx_stock_transfer_items_product_id" ON "public"."stock_transfer_items" USING "btree" ("product_id");



CREATE INDEX "idx_stock_transfer_items_transfer" ON "public"."stock_transfer_items" USING "btree" ("transfer_id");



CREATE INDEX "idx_stock_transfers_created_at" ON "public"."stock_transfers" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_stock_transfers_from_store" ON "public"."stock_transfers" USING "btree" ("from_store_id");



CREATE INDEX "idx_stock_transfers_is_reviewed" ON "public"."stock_transfers" USING "btree" ("is_reviewed");



CREATE INDEX "idx_stock_transfers_reviewed_at" ON "public"."stock_transfers" USING "btree" ("reviewed_at");



CREATE INDEX "idx_stock_transfers_status" ON "public"."stock_transfers" USING "btree" ("status");



CREATE INDEX "idx_stock_transfers_to_store" ON "public"."stock_transfers" USING "btree" ("to_store_id");



CREATE INDEX "idx_stock_transfers_transfer_number" ON "public"."stock_transfers" USING "btree" ("transfer_number");



CREATE INDEX "idx_tasks_assigned_to" ON "public"."tasks" USING "btree" ("assigned_to");



CREATE INDEX "idx_tasks_created_at" ON "public"."tasks" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_tasks_status" ON "public"."tasks" USING "btree" ("status");



CREATE INDEX "idx_tax_transactions_tx" ON "public"."tax_transactions" USING "btree" ("transaction_type", "transaction_id");



CREATE INDEX "idx_user_profiles_email" ON "public"."user_profiles" USING "btree" ("email");



CREATE INDEX "idx_user_profiles_role" ON "public"."user_profiles" USING "btree" ("role");



CREATE INDEX "idx_user_profiles_store_id" ON "public"."user_profiles" USING "btree" ("store_id");



CREATE INDEX "idx_user_roles_store_id" ON "public"."user_roles" USING "btree" ("store_id");



CREATE INDEX "journal_entry_items_account_id_idx" ON "public"."journal_entry_items" USING "btree" ("account_id");



CREATE INDEX "journal_entry_items_journal_entry_id_idx" ON "public"."journal_entry_items" USING "btree" ("journal_entry_id");



CREATE INDEX "journal_entry_items_reference_id_reference_type_idx" ON "public"."journal_entry_items" USING "btree" ("reference_id", "reference_type");



CREATE OR REPLACE TRIGGER "journal_audit_trigger" AFTER INSERT OR DELETE OR UPDATE ON "public"."journal_entries" FOR EACH ROW EXECUTE FUNCTION "public"."trigger_journal_audit"();



CREATE OR REPLACE TRIGGER "journal_lines_audit_trigger" AFTER INSERT OR DELETE OR UPDATE ON "public"."journal_entry_lines" FOR EACH ROW EXECUTE FUNCTION "public"."trigger_journal_audit"();



CREATE OR REPLACE TRIGGER "trg_update_employee_performance" AFTER INSERT OR UPDATE OF "employee_id", "total_amount", "status" ON "public"."sales" FOR EACH ROW WHEN (("new"."employee_id" IS NOT NULL)) EXECUTE FUNCTION "public"."update_employee_performance"();



CREATE OR REPLACE TRIGGER "trigger_tasks_updated_at" BEFORE UPDATE ON "public"."tasks" FOR EACH ROW EXECUTE FUNCTION "public"."update_tasks_updated_at"();



CREATE OR REPLACE TRIGGER "trigger_validate_product_stock_store" BEFORE INSERT OR UPDATE OF "store_id" ON "public"."product_stock" FOR EACH ROW EXECUTE FUNCTION "public"."validate_product_stock_store"();



CREATE OR REPLACE TRIGGER "update_customers_timestamp" BEFORE UPDATE ON "public"."customers" FOR EACH ROW EXECUTE FUNCTION "public"."update_timestamp"();



CREATE OR REPLACE TRIGGER "update_products_timestamp" BEFORE UPDATE ON "public"."products" FOR EACH ROW EXECUTE FUNCTION "public"."update_timestamp"();



CREATE OR REPLACE TRIGGER "update_sales_timestamp" BEFORE UPDATE ON "public"."sales" FOR EACH ROW EXECUTE FUNCTION "public"."update_timestamp"();



CREATE OR REPLACE TRIGGER "update_stores_timestamp" BEFORE UPDATE ON "public"."stores" FOR EACH ROW EXECUTE FUNCTION "public"."update_timestamp"();



ALTER TABLE ONLY "public"."accounting_periods"
    ADD CONSTRAINT "accounting_periods_fiscal_year_id_fkey" FOREIGN KEY ("fiscal_year_id") REFERENCES "public"."fiscal_years"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."accounts"
    ADD CONSTRAINT "accounts_chart_of_account_id_fkey" FOREIGN KEY ("chart_of_account_id") REFERENCES "public"."chart_of_accounts"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."accounts"
    ADD CONSTRAINT "accounts_fiscal_year_id_fkey" FOREIGN KEY ("fiscal_year_id") REFERENCES "public"."fiscal_years"("id");



ALTER TABLE ONLY "public"."accounts"
    ADD CONSTRAINT "accounts_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "public"."accounting_periods"("id");



ALTER TABLE ONLY "public"."audit_log"
    ADD CONSTRAINT "audit_log_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."user_profiles"("id");



ALTER TABLE ONLY "public"."cash_handovers"
    ADD CONSTRAINT "cash_handovers_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "public"."user_roles"("id");



ALTER TABLE ONLY "public"."cash_handovers"
    ADD CONSTRAINT "cash_handovers_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "public"."user_roles"("id");



ALTER TABLE ONLY "public"."cash_surplus"
    ADD CONSTRAINT "cash_surplus_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."user_profiles"("id");



ALTER TABLE ONLY "public"."chart_of_accounts"
    ADD CONSTRAINT "chart_of_accounts_parent_account_id_fkey" FOREIGN KEY ("parent_account_id") REFERENCES "public"."chart_of_accounts"("id");



ALTER TABLE ONLY "public"."commission_periods"
    ADD CONSTRAINT "commission_periods_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."currency_rates"
    ADD CONSTRAINT "currency_rates_from_currency_id_fkey" FOREIGN KEY ("from_currency_id") REFERENCES "public"."currencies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."currency_rates"
    ADD CONSTRAINT "currency_rates_to_currency_id_fkey" FOREIGN KEY ("to_currency_id") REFERENCES "public"."currencies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."daily_cash"
    ADD CONSTRAINT "daily_cash_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id");



ALTER TABLE ONLY "public"."daily_collections"
    ADD CONSTRAINT "daily_collections_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."user_profiles"("id");



ALTER TABLE ONLY "public"."daily_collections"
    ADD CONSTRAINT "daily_collections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."user_profiles"("id");



ALTER TABLE ONLY "public"."daily_financial_summary"
    ADD CONSTRAINT "daily_financial_summary_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "public"."user_profiles"("id");



ALTER TABLE ONLY "public"."daily_financial_summary"
    ADD CONSTRAINT "daily_financial_summary_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id");



ALTER TABLE ONLY "public"."daily_reconciliation"
    ADD CONSTRAINT "daily_reconciliation_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."deposit_records"
    ADD CONSTRAINT "deposit_records_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."user_profiles"("id");



ALTER TABLE ONLY "public"."deposit_records"
    ADD CONSTRAINT "deposit_records_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "public"."user_profiles"("id");



ALTER TABLE ONLY "public"."deposit_records"
    ADD CONSTRAINT "deposit_records_verified_by_fkey" FOREIGN KEY ("verified_by") REFERENCES "public"."user_profiles"("id");



ALTER TABLE ONLY "public"."employee_attendance"
    ADD CONSTRAINT "employee_attendance_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."employee_attendance"
    ADD CONSTRAINT "employee_attendance_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id");



ALTER TABLE ONLY "public"."employee_audit_log"
    ADD CONSTRAINT "employee_audit_log_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."employee_bonuses"
    ADD CONSTRAINT "employee_bonuses_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."employee_daily_summary"
    ADD CONSTRAINT "employee_daily_summary_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "public"."user_profiles"("id");



ALTER TABLE ONLY "public"."employee_deductions"
    ADD CONSTRAINT "employee_deductions_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."employee_documents"
    ADD CONSTRAINT "employee_documents_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."employee_field_trips"
    ADD CONSTRAINT "employee_field_trips_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."employee_field_trips"
    ADD CONSTRAINT "employee_field_trips_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id");



ALTER TABLE ONLY "public"."employee_leave_requests"
    ADD CONSTRAINT "employee_leave_requests_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."employee_performance"
    ADD CONSTRAINT "employee_performance_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."employee_performance_reviews"
    ADD CONSTRAINT "employee_performance_reviews_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."employees"
    ADD CONSTRAINT "employees_position_id_fkey" FOREIGN KEY ("position_id") REFERENCES "public"."employee_positions"("id");



ALTER TABLE ONLY "public"."employees"
    ADD CONSTRAINT "employees_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."employees"
    ADD CONSTRAINT "employees_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."expenses"
    ADD CONSTRAINT "expenses_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id");



ALTER TABLE ONLY "public"."installments"
    ADD CONSTRAINT "installments_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id");



ALTER TABLE ONLY "public"."installments"
    ADD CONSTRAINT "installments_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."installments"
    ADD CONSTRAINT "installments_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id");



ALTER TABLE ONLY "public"."journal_entries"
    ADD CONSTRAINT "journal_entries_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "public"."user_profiles"("id");



ALTER TABLE ONLY "public"."journal_entries"
    ADD CONSTRAINT "journal_entries_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."user_profiles"("id");



ALTER TABLE ONLY "public"."journal_entries"
    ADD CONSTRAINT "journal_entries_fiscal_year_id_fkey" FOREIGN KEY ("fiscal_year_id") REFERENCES "public"."fiscal_years"("id");



ALTER TABLE ONLY "public"."journal_entries"
    ADD CONSTRAINT "journal_entries_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "public"."accounting_periods"("id");



ALTER TABLE ONLY "public"."journal_entries"
    ADD CONSTRAINT "journal_entries_reversed_by_fkey" FOREIGN KEY ("reversed_by") REFERENCES "public"."user_profiles"("id");



ALTER TABLE ONLY "public"."licensed_devices"
    ADD CONSTRAINT "licensed_devices_license_id_fkey" FOREIGN KEY ("license_id") REFERENCES "public"."licenses"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."order_requests"
    ADD CONSTRAINT "order_requests_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."order_requests"
    ADD CONSTRAINT "order_requests_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."payroll"
    ADD CONSTRAINT "payroll_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_offers"
    ADD CONSTRAINT "product_offers_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "public"."offers"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_offers"
    ADD CONSTRAINT "product_offers_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_offers"
    ADD CONSTRAINT "product_offers_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id");



ALTER TABLE ONLY "public"."product_prices"
    ADD CONSTRAINT "product_prices_price_type_id_fkey" FOREIGN KEY ("price_type_id") REFERENCES "public"."price_types"("id");



ALTER TABLE ONLY "public"."product_prices"
    ADD CONSTRAINT "product_prices_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_prices"
    ADD CONSTRAINT "product_prices_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id");



ALTER TABLE ONLY "public"."product_stock"
    ADD CONSTRAINT "product_stock_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON UPDATE CASCADE ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_stock"
    ADD CONSTRAINT "product_stock_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON UPDATE CASCADE ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."purchase_items"
    ADD CONSTRAINT "purchase_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."purchase_items"
    ADD CONSTRAINT "purchase_items_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "public"."purchases"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."purchases"
    ADD CONSTRAINT "purchases_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id");



ALTER TABLE ONLY "public"."purchases"
    ADD CONSTRAINT "purchases_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON UPDATE CASCADE ON DELETE SET NULL;



ALTER TABLE ONLY "public"."reconciliation_records"
    ADD CONSTRAINT "reconciliation_records_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "public"."user_profiles"("id");



ALTER TABLE ONLY "public"."reconciliation_records"
    ADD CONSTRAINT "reconciliation_records_cashier_id_fkey" FOREIGN KEY ("cashier_id") REFERENCES "public"."user_profiles"("id");



ALTER TABLE ONLY "public"."reconciliation_records"
    ADD CONSTRAINT "reconciliation_records_prepared_by_fkey" FOREIGN KEY ("prepared_by") REFERENCES "public"."user_profiles"("id");



ALTER TABLE ONLY "public"."reconciliation_records"
    ADD CONSTRAINT "reconciliation_records_supervisor_id_fkey" FOREIGN KEY ("supervisor_id") REFERENCES "public"."user_profiles"("id");



ALTER TABLE ONLY "public"."reconciliation_records"
    ADD CONSTRAINT "reconciliation_records_verified_by_fkey" FOREIGN KEY ("verified_by") REFERENCES "public"."user_profiles"("id");



ALTER TABLE ONLY "public"."salary_history"
    ADD CONSTRAINT "salary_history_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id");



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id");



ALTER TABLE ONLY "public"."sales_targets"
    ADD CONSTRAINT "sales_targets_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."sales_targets"
    ADD CONSTRAINT "sales_targets_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sales_targets"
    ADD CONSTRAINT "sales_targets_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "public"."commission_periods"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."stock_adjustments"
    ADD CONSTRAINT "stock_adjustments_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."stock_adjustments"
    ADD CONSTRAINT "stock_adjustments_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."stock_count_sessions"
    ADD CONSTRAINT "stock_count_sessions_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."stock_notifications"
    ADD CONSTRAINT "stock_notifications_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."stock_notifications"
    ADD CONSTRAINT "stock_notifications_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."stock_shortage_deductions"
    ADD CONSTRAINT "stock_shortage_deductions_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."stock_shortage_deductions"
    ADD CONSTRAINT "stock_shortage_deductions_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "public"."commission_periods"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."stock_shortage_deductions"
    ADD CONSTRAINT "stock_shortage_deductions_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."stock_transactions"
    ADD CONSTRAINT "stock_transactions_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."stock_transactions"
    ADD CONSTRAINT "stock_transactions_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."stock_transfers"
    ADD CONSTRAINT "stock_transfers_from_store_id_fkey" FOREIGN KEY ("from_store_id") REFERENCES "public"."stores"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."stock_transfers"
    ADD CONSTRAINT "stock_transfers_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "public"."user_profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."stock_transfers"
    ADD CONSTRAINT "stock_transfers_to_store_id_fkey" FOREIGN KEY ("to_store_id") REFERENCES "public"."stores"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."stores"
    ADD CONSTRAINT "stores_store_type_id_fkey" FOREIGN KEY ("store_type_id") REFERENCES "public"."store_types"("id");



ALTER TABLE ONLY "public"."tasks"
    ADD CONSTRAINT "tasks_assigned_to_fkey" FOREIGN KEY ("assigned_to") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."tasks"
    ADD CONSTRAINT "tasks_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."tax_transactions"
    ADD CONSTRAINT "tax_transactions_tax_rate_id_fkey" FOREIGN KEY ("tax_rate_id") REFERENCES "public"."tax_rates"("id");



ALTER TABLE ONLY "public"."user_roles"
    ADD CONSTRAINT "user_roles_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."user_roles"
    ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



CREATE POLICY "Admins can manage sales_targets" ON "public"."sales_targets" TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."user_roles"
  WHERE (("user_roles"."user_id" = "auth"."uid"()) AND (("user_roles"."role")::"text" = ANY ((ARRAY['admin'::character varying, 'super_admin'::character varying])::"text"[]))))));



CREATE POLICY "Admins can manage stock_shortage_deductions" ON "public"."stock_shortage_deductions" TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."user_roles"
  WHERE (("user_roles"."user_id" = "auth"."uid"()) AND (("user_roles"."role")::"text" = ANY ((ARRAY['admin'::character varying, 'super_admin'::character varying])::"text"[]))))));



CREATE POLICY "Authenticated users can read sales_targets" ON "public"."sales_targets" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "Authenticated users can read stock_shortage_deductions" ON "public"."stock_shortage_deductions" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "Users can insert reconciliation records" ON "public"."daily_reconciliation" FOR INSERT WITH CHECK (true);



CREATE POLICY "Users can update reconciliation records" ON "public"."daily_reconciliation" FOR UPDATE USING (true);



CREATE POLICY "Users can view reconciliation records" ON "public"."daily_reconciliation" FOR SELECT USING (true);



ALTER TABLE "public"."accounting_periods" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "accounting_periods_select" ON "public"."accounting_periods" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."accounts" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "accounts_select" ON "public"."accounts" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."activation_logs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."audit_log" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "audit_log_select" ON "public"."audit_log" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."cash_handovers" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "cash_handovers_delete_open" ON "public"."cash_handovers" FOR DELETE USING (true);



CREATE POLICY "cash_handovers_insert_open" ON "public"."cash_handovers" FOR INSERT WITH CHECK (true);



CREATE POLICY "cash_handovers_select_open" ON "public"."cash_handovers" FOR SELECT USING (true);



CREATE POLICY "cash_handovers_update_open" ON "public"."cash_handovers" FOR UPDATE USING (true);



ALTER TABLE "public"."cash_surplus" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "cash_surplus_insert" ON "public"."cash_surplus" FOR INSERT TO "authenticated" WITH CHECK (true);



CREATE POLICY "cash_surplus_select" ON "public"."cash_surplus" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "cash_surplus_update" ON "public"."cash_surplus" FOR UPDATE TO "authenticated" USING (true);



ALTER TABLE "public"."categories" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "categories_delete_open" ON "public"."categories" FOR DELETE USING (true);



CREATE POLICY "categories_insert_open" ON "public"."categories" FOR INSERT WITH CHECK (true);



CREATE POLICY "categories_select_open" ON "public"."categories" FOR SELECT USING (true);



CREATE POLICY "categories_update_open" ON "public"."categories" FOR UPDATE USING (true);



ALTER TABLE "public"."chart_of_accounts" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "chart_of_accounts_delete_open" ON "public"."chart_of_accounts" FOR DELETE USING (true);



CREATE POLICY "chart_of_accounts_insert_open" ON "public"."chart_of_accounts" FOR INSERT WITH CHECK (true);



CREATE POLICY "chart_of_accounts_select_open" ON "public"."chart_of_accounts" FOR SELECT USING (true);



CREATE POLICY "chart_of_accounts_update_open" ON "public"."chart_of_accounts" FOR UPDATE USING (true);



ALTER TABLE "public"."commission_calculations" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "commission_calculations_delete_open" ON "public"."commission_calculations" FOR DELETE USING (true);



CREATE POLICY "commission_calculations_insert_open" ON "public"."commission_calculations" FOR INSERT WITH CHECK (true);



CREATE POLICY "commission_calculations_select_open" ON "public"."commission_calculations" FOR SELECT USING (true);



CREATE POLICY "commission_calculations_update_open" ON "public"."commission_calculations" FOR UPDATE USING (true);



ALTER TABLE "public"."commission_periods" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "commission_periods_delete_open" ON "public"."commission_periods" FOR DELETE USING (true);



CREATE POLICY "commission_periods_insert_open" ON "public"."commission_periods" FOR INSERT WITH CHECK (true);



CREATE POLICY "commission_periods_select_open" ON "public"."commission_periods" FOR SELECT USING (true);



CREATE POLICY "commission_periods_update_open" ON "public"."commission_periods" FOR UPDATE USING (true);



ALTER TABLE "public"."company_settings" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "company_settings_delete_open" ON "public"."company_settings" FOR DELETE USING (true);



CREATE POLICY "company_settings_insert_open" ON "public"."company_settings" FOR INSERT WITH CHECK (true);



CREATE POLICY "company_settings_select_open" ON "public"."company_settings" FOR SELECT USING (true);



CREATE POLICY "company_settings_update_open" ON "public"."company_settings" FOR UPDATE USING (true);



ALTER TABLE "public"."currencies" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "currencies_select" ON "public"."currencies" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."currency_rates" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."customers" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "customers_delete_open" ON "public"."customers" FOR DELETE USING (true);



CREATE POLICY "customers_insert_open" ON "public"."customers" FOR INSERT WITH CHECK (true);



CREATE POLICY "customers_select_open" ON "public"."customers" FOR SELECT USING (true);



CREATE POLICY "customers_update_open" ON "public"."customers" FOR UPDATE USING (true);



ALTER TABLE "public"."daily_cash_register" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "daily_cash_register_insert" ON "public"."daily_cash_register" FOR INSERT TO "authenticated" WITH CHECK (true);



CREATE POLICY "daily_cash_register_select" ON "public"."daily_cash_register" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "daily_cash_register_update" ON "public"."daily_cash_register" FOR UPDATE TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."daily_collections" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "daily_collections_delete_all" ON "public"."daily_collections" FOR DELETE TO "authenticated" USING (true);



CREATE POLICY "daily_collections_insert" ON "public"."daily_collections" FOR INSERT TO "authenticated" WITH CHECK (true);



CREATE POLICY "daily_collections_select" ON "public"."daily_collections" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "daily_collections_update" ON "public"."daily_collections" FOR UPDATE TO "authenticated" USING (true);



ALTER TABLE "public"."daily_financial_summary" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "daily_financial_summary_all" ON "public"."daily_financial_summary" FOR UPDATE TO "authenticated" USING (true) WITH CHECK (true);



CREATE POLICY "daily_financial_summary_insert" ON "public"."daily_financial_summary" TO "authenticated" USING (true) WITH CHECK (true);



CREATE POLICY "daily_financial_summary_select" ON "public"."daily_financial_summary" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "daily_financial_summary_update" ON "public"."daily_financial_summary" FOR UPDATE TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."daily_reconciliation" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "daily_reconciliation_delete_all" ON "public"."daily_reconciliation" FOR DELETE TO "authenticated" USING (true);



CREATE POLICY "deposit_insert" ON "public"."deposit_records" FOR INSERT TO "authenticated" WITH CHECK (true);



ALTER TABLE "public"."deposit_records" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "deposit_select" ON "public"."deposit_records" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "deposit_update" ON "public"."deposit_records" FOR UPDATE TO "authenticated" USING (true);



CREATE POLICY "emp_documents_all" ON "public"."employee_documents" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."employee_attendance" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "employee_attendance_delete_open" ON "public"."employee_attendance" FOR DELETE USING (true);



CREATE POLICY "employee_attendance_insert_open" ON "public"."employee_attendance" FOR INSERT WITH CHECK (true);



CREATE POLICY "employee_attendance_select_open" ON "public"."employee_attendance" FOR SELECT USING (true);



CREATE POLICY "employee_attendance_update_open" ON "public"."employee_attendance" FOR UPDATE USING (true);



ALTER TABLE "public"."employee_audit_log" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "employee_audit_log_delete_open" ON "public"."employee_audit_log" FOR DELETE USING (true);



CREATE POLICY "employee_audit_log_insert_open" ON "public"."employee_audit_log" FOR INSERT WITH CHECK (true);



CREATE POLICY "employee_audit_log_select_open" ON "public"."employee_audit_log" FOR SELECT USING (true);



CREATE POLICY "employee_audit_log_update_open" ON "public"."employee_audit_log" FOR UPDATE USING (true);



ALTER TABLE "public"."employee_bonuses" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "employee_bonuses_delete_open" ON "public"."employee_bonuses" FOR DELETE USING (true);



CREATE POLICY "employee_bonuses_insert_open" ON "public"."employee_bonuses" FOR INSERT WITH CHECK (true);



CREATE POLICY "employee_bonuses_select_open" ON "public"."employee_bonuses" FOR SELECT USING (true);



CREATE POLICY "employee_bonuses_update_open" ON "public"."employee_bonuses" FOR UPDATE USING (true);



CREATE POLICY "employee_daily_insert" ON "public"."employee_daily_summary" FOR INSERT TO "authenticated" WITH CHECK (true);



CREATE POLICY "employee_daily_select" ON "public"."employee_daily_summary" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."employee_daily_summary" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "employee_daily_update" ON "public"."employee_daily_summary" FOR UPDATE TO "authenticated" USING (true);



ALTER TABLE "public"."employee_deductions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "employee_deductions_delete_open" ON "public"."employee_deductions" FOR DELETE USING (true);



CREATE POLICY "employee_deductions_insert_open" ON "public"."employee_deductions" FOR INSERT WITH CHECK (true);



CREATE POLICY "employee_deductions_select_open" ON "public"."employee_deductions" FOR SELECT USING (true);



CREATE POLICY "employee_deductions_update_open" ON "public"."employee_deductions" FOR UPDATE USING (true);



ALTER TABLE "public"."employee_documents" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."employee_field_trips" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "employee_field_trips_delete_open" ON "public"."employee_field_trips" FOR DELETE USING (true);



CREATE POLICY "employee_field_trips_insert_open" ON "public"."employee_field_trips" FOR INSERT WITH CHECK (true);



CREATE POLICY "employee_field_trips_select_open" ON "public"."employee_field_trips" FOR SELECT USING (true);



CREATE POLICY "employee_field_trips_update_open" ON "public"."employee_field_trips" FOR UPDATE USING (true);



ALTER TABLE "public"."employee_leave_requests" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "employee_leave_requests_delete_open" ON "public"."employee_leave_requests" FOR DELETE USING (true);



CREATE POLICY "employee_leave_requests_insert_open" ON "public"."employee_leave_requests" FOR INSERT WITH CHECK (true);



CREATE POLICY "employee_leave_requests_select_open" ON "public"."employee_leave_requests" FOR SELECT USING (true);



CREATE POLICY "employee_leave_requests_update_open" ON "public"."employee_leave_requests" FOR UPDATE USING (true);



ALTER TABLE "public"."employee_performance" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "employee_performance_delete_open" ON "public"."employee_performance" FOR DELETE USING (true);



CREATE POLICY "employee_performance_insert_open" ON "public"."employee_performance" FOR INSERT WITH CHECK (true);



ALTER TABLE "public"."employee_performance_reviews" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "employee_performance_reviews_delete_open" ON "public"."employee_performance_reviews" FOR DELETE USING (true);



CREATE POLICY "employee_performance_reviews_insert_open" ON "public"."employee_performance_reviews" FOR INSERT WITH CHECK (true);



CREATE POLICY "employee_performance_reviews_select_open" ON "public"."employee_performance_reviews" FOR SELECT USING (true);



CREATE POLICY "employee_performance_reviews_update_open" ON "public"."employee_performance_reviews" FOR UPDATE USING (true);



CREATE POLICY "employee_performance_select_open" ON "public"."employee_performance" FOR SELECT USING (true);



CREATE POLICY "employee_performance_update_open" ON "public"."employee_performance" FOR UPDATE USING (true) WITH CHECK (true);



ALTER TABLE "public"."employee_positions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "employee_positions_delete_open" ON "public"."employee_positions" FOR DELETE USING (true);



CREATE POLICY "employee_positions_insert_open" ON "public"."employee_positions" FOR INSERT WITH CHECK (true);



CREATE POLICY "employee_positions_select_open" ON "public"."employee_positions" FOR SELECT USING (true);



CREATE POLICY "employee_positions_update_open" ON "public"."employee_positions" FOR UPDATE USING (true);



ALTER TABLE "public"."employees" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "employees_delete_open" ON "public"."employees" FOR DELETE USING (true);



CREATE POLICY "employees_insert_open" ON "public"."employees" FOR INSERT WITH CHECK (true);



CREATE POLICY "employees_select_open" ON "public"."employees" FOR SELECT USING (true);



CREATE POLICY "employees_update_open" ON "public"."employees" FOR UPDATE USING (true);



ALTER TABLE "public"."expense_categories" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "expense_categories_delete_open" ON "public"."expense_categories" FOR DELETE USING (true);



CREATE POLICY "expense_categories_insert_open" ON "public"."expense_categories" FOR INSERT WITH CHECK (true);



CREATE POLICY "expense_categories_select_open" ON "public"."expense_categories" FOR SELECT USING (true);



CREATE POLICY "expense_categories_update_open" ON "public"."expense_categories" FOR UPDATE USING (true);



ALTER TABLE "public"."expense_types" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "expense_types_insert" ON "public"."expense_types" FOR INSERT TO "authenticated" WITH CHECK (true);



CREATE POLICY "expense_types_select" ON "public"."expense_types" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "expense_types_update" ON "public"."expense_types" FOR UPDATE TO "authenticated" USING (true);



ALTER TABLE "public"."expenses" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "expenses_delete_open" ON "public"."expenses" FOR DELETE USING (true);



CREATE POLICY "expenses_insert_open" ON "public"."expenses" FOR INSERT WITH CHECK (true);



CREATE POLICY "expenses_select_open" ON "public"."expenses" FOR SELECT USING (true);



CREATE POLICY "expenses_update_open" ON "public"."expenses" FOR UPDATE USING (true);



ALTER TABLE "public"."fiscal_years" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "fiscal_years_select" ON "public"."fiscal_years" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."installment_payments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "installment_payments_delete_open" ON "public"."installment_payments" FOR DELETE USING (true);



CREATE POLICY "installment_payments_insert_open" ON "public"."installment_payments" FOR INSERT WITH CHECK (true);



CREATE POLICY "installment_payments_select_open" ON "public"."installment_payments" FOR SELECT USING (true);



CREATE POLICY "installment_payments_update_open" ON "public"."installment_payments" FOR UPDATE USING (true);



ALTER TABLE "public"."installments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "installments_delete_open" ON "public"."installments" FOR DELETE USING (true);



CREATE POLICY "installments_insert_open" ON "public"."installments" FOR INSERT WITH CHECK (true);



CREATE POLICY "installments_select_open" ON "public"."installments" FOR SELECT USING (true);



CREATE POLICY "installments_update_open" ON "public"."installments" FOR UPDATE USING (true);



ALTER TABLE "public"."journal_entries" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "journal_entries_delete_open" ON "public"."journal_entries" FOR DELETE USING (true);



CREATE POLICY "journal_entries_insert_open" ON "public"."journal_entries" FOR INSERT WITH CHECK (true);



CREATE POLICY "journal_entries_select_open" ON "public"."journal_entries" FOR SELECT USING (true);



CREATE POLICY "journal_entries_update_open" ON "public"."journal_entries" FOR UPDATE USING (true);



CREATE POLICY "journal_entry_items_delete_all" ON "public"."journal_entry_items" FOR DELETE TO "authenticated" USING (true);



ALTER TABLE "public"."journal_entry_lines" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "journal_entry_lines_delete_open" ON "public"."journal_entry_lines" FOR DELETE USING (true);



CREATE POLICY "journal_entry_lines_insert_open" ON "public"."journal_entry_lines" FOR INSERT WITH CHECK (true);



CREATE POLICY "journal_entry_lines_select_open" ON "public"."journal_entry_lines" FOR SELECT USING (true);



CREATE POLICY "journal_entry_lines_update_open" ON "public"."journal_entry_lines" FOR UPDATE USING (true);



ALTER TABLE "public"."licensed_devices" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."licenses" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."order_request_items" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "order_request_items_delete_open" ON "public"."order_request_items" FOR DELETE USING (true);



CREATE POLICY "order_request_items_insert_open" ON "public"."order_request_items" FOR INSERT WITH CHECK (true);



CREATE POLICY "order_request_items_select_open" ON "public"."order_request_items" FOR SELECT USING (true);



CREATE POLICY "order_request_items_update_open" ON "public"."order_request_items" FOR UPDATE USING (true);



ALTER TABLE "public"."order_requests" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "order_requests_delete_open" ON "public"."order_requests" FOR DELETE USING (true);



CREATE POLICY "order_requests_insert_open" ON "public"."order_requests" FOR INSERT WITH CHECK (true);



CREATE POLICY "order_requests_select_open" ON "public"."order_requests" FOR SELECT USING (true);



CREATE POLICY "order_requests_update_open" ON "public"."order_requests" FOR UPDATE USING (true);



ALTER TABLE "public"."payment_methods" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "payment_methods_delete_open" ON "public"."payment_methods" FOR DELETE USING (true);



CREATE POLICY "payment_methods_insert_open" ON "public"."payment_methods" FOR INSERT WITH CHECK (true);



CREATE POLICY "payment_methods_select_open" ON "public"."payment_methods" FOR SELECT USING (true);



CREATE POLICY "payment_methods_update_open" ON "public"."payment_methods" FOR UPDATE USING (true);



ALTER TABLE "public"."payroll" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "payroll_delete_open" ON "public"."payroll" FOR DELETE USING (true);



CREATE POLICY "payroll_insert_open" ON "public"."payroll" FOR INSERT WITH CHECK (true);



CREATE POLICY "payroll_select_open" ON "public"."payroll" FOR SELECT USING (true);



CREATE POLICY "payroll_update_open" ON "public"."payroll" FOR UPDATE USING (true);



ALTER TABLE "public"."price_types" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "price_types_delete_open" ON "public"."price_types" FOR DELETE USING (true);



CREATE POLICY "price_types_insert_open" ON "public"."price_types" FOR INSERT WITH CHECK (true);



CREATE POLICY "price_types_select_open" ON "public"."price_types" FOR SELECT USING (true);



CREATE POLICY "price_types_update_open" ON "public"."price_types" FOR UPDATE USING (true);



ALTER TABLE "public"."product_prices" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "product_prices_delete_open" ON "public"."product_prices" FOR DELETE USING (true);



CREATE POLICY "product_prices_insert_open" ON "public"."product_prices" FOR INSERT WITH CHECK (true);



CREATE POLICY "product_prices_select_open" ON "public"."product_prices" FOR SELECT USING (true);



CREATE POLICY "product_prices_update_open" ON "public"."product_prices" FOR UPDATE USING (true);



ALTER TABLE "public"."product_stock" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "product_stock_delete_open" ON "public"."product_stock" FOR DELETE USING (true);



CREATE POLICY "product_stock_insert_open" ON "public"."product_stock" FOR INSERT WITH CHECK (true);



CREATE POLICY "product_stock_select_open" ON "public"."product_stock" FOR SELECT USING (true);



CREATE POLICY "product_stock_update_open" ON "public"."product_stock" FOR UPDATE USING (true);



ALTER TABLE "public"."products" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "products_delete_open" ON "public"."products" FOR DELETE USING (true);



CREATE POLICY "products_insert_open" ON "public"."products" FOR INSERT WITH CHECK (true);



CREATE POLICY "products_select_open" ON "public"."products" FOR SELECT USING (true);



CREATE POLICY "products_update_open" ON "public"."products" FOR UPDATE USING (true);



ALTER TABLE "public"."purchase_deliveries" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "purchase_deliveries_delete_open" ON "public"."purchase_deliveries" FOR DELETE USING (true);



CREATE POLICY "purchase_deliveries_insert_open" ON "public"."purchase_deliveries" FOR INSERT WITH CHECK (true);



CREATE POLICY "purchase_deliveries_select_open" ON "public"."purchase_deliveries" FOR SELECT USING (true);



CREATE POLICY "purchase_deliveries_update_open" ON "public"."purchase_deliveries" FOR UPDATE USING (true);



ALTER TABLE "public"."purchase_delivery_items" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "purchase_delivery_items_delete_open" ON "public"."purchase_delivery_items" FOR DELETE USING (true);



CREATE POLICY "purchase_delivery_items_insert_open" ON "public"."purchase_delivery_items" FOR INSERT WITH CHECK (true);



CREATE POLICY "purchase_delivery_items_select_open" ON "public"."purchase_delivery_items" FOR SELECT USING (true);



CREATE POLICY "purchase_delivery_items_update_open" ON "public"."purchase_delivery_items" FOR UPDATE USING (true);



ALTER TABLE "public"."purchase_notifications" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "purchase_notifications_delete_open" ON "public"."purchase_notifications" FOR DELETE USING (true);



CREATE POLICY "purchase_notifications_insert_open" ON "public"."purchase_notifications" FOR INSERT WITH CHECK (true);



CREATE POLICY "purchase_notifications_select_open" ON "public"."purchase_notifications" FOR SELECT USING (true);



CREATE POLICY "purchase_notifications_update_open" ON "public"."purchase_notifications" FOR UPDATE USING (true);



ALTER TABLE "public"."purchase_order_items" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "purchase_order_items_delete_open" ON "public"."purchase_order_items" FOR DELETE USING (true);



CREATE POLICY "purchase_order_items_insert_open" ON "public"."purchase_order_items" FOR INSERT WITH CHECK (true);



CREATE POLICY "purchase_order_items_select_open" ON "public"."purchase_order_items" FOR SELECT USING (true);



CREATE POLICY "purchase_order_items_update_open" ON "public"."purchase_order_items" FOR UPDATE USING (true);



ALTER TABLE "public"."purchase_orders" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "purchase_orders_delete_open" ON "public"."purchase_orders" FOR DELETE USING (true);



CREATE POLICY "purchase_orders_insert_open" ON "public"."purchase_orders" FOR INSERT WITH CHECK (true);



CREATE POLICY "purchase_orders_select_open" ON "public"."purchase_orders" FOR SELECT USING (true);



CREATE POLICY "purchase_orders_update_open" ON "public"."purchase_orders" FOR UPDATE USING (true);



CREATE POLICY "reconciliation_insert" ON "public"."reconciliation_records" FOR INSERT TO "authenticated" WITH CHECK (true);



ALTER TABLE "public"."reconciliation_records" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "reconciliation_records_delete_all" ON "public"."reconciliation_records" FOR DELETE TO "authenticated" USING (true);



CREATE POLICY "reconciliation_select" ON "public"."reconciliation_records" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "reconciliation_update" ON "public"."reconciliation_records" FOR UPDATE TO "authenticated" USING (true);



CREATE POLICY "rpc_licensed_devices" ON "public"."licensed_devices" USING (false);



CREATE POLICY "rpc_only_licensed_devices" ON "public"."licensed_devices" USING (false);



ALTER TABLE "public"."salary_history" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "salary_history_all" ON "public"."salary_history" TO "authenticated" USING (true) WITH CHECK (true);



ALTER TABLE "public"."sale_items" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "sale_items_delete_open" ON "public"."sale_items" FOR DELETE USING (true);



CREATE POLICY "sale_items_insert_open" ON "public"."sale_items" FOR INSERT WITH CHECK (true);



CREATE POLICY "sale_items_select_open" ON "public"."sale_items" FOR SELECT USING (true);



CREATE POLICY "sale_items_update_open" ON "public"."sale_items" FOR UPDATE USING (true);



ALTER TABLE "public"."sales" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "sales_delete_open" ON "public"."sales" FOR DELETE USING (true);



CREATE POLICY "sales_insert_open" ON "public"."sales" FOR INSERT WITH CHECK (true);



CREATE POLICY "sales_items_all_auth" ON "public"."sales_items" TO "authenticated" USING (true) WITH CHECK (true);



CREATE POLICY "sales_items_insert" ON "public"."sales_items" FOR INSERT TO "authenticated" WITH CHECK (true);



CREATE POLICY "sales_items_select" ON "public"."sales_items" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."sales_returns" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "sales_returns_delete_open" ON "public"."sales_returns" FOR DELETE USING (true);



CREATE POLICY "sales_returns_insert_open" ON "public"."sales_returns" FOR INSERT WITH CHECK (true);



CREATE POLICY "sales_returns_select_open" ON "public"."sales_returns" FOR SELECT USING (true);



CREATE POLICY "sales_returns_update_open" ON "public"."sales_returns" FOR UPDATE USING (true);



CREATE POLICY "sales_select_open" ON "public"."sales" FOR SELECT USING (true);



ALTER TABLE "public"."sales_targets" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "sales_update_open" ON "public"."sales" FOR UPDATE USING (true);



ALTER TABLE "public"."stock_adjustments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "stock_adjustments_delete_open" ON "public"."stock_adjustments" FOR DELETE USING (true);



CREATE POLICY "stock_adjustments_insert_open" ON "public"."stock_adjustments" FOR INSERT WITH CHECK (true);



CREATE POLICY "stock_adjustments_select_open" ON "public"."stock_adjustments" FOR SELECT USING (true);



CREATE POLICY "stock_adjustments_update_open" ON "public"."stock_adjustments" FOR UPDATE USING (true);



ALTER TABLE "public"."stock_count_entries" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "stock_count_entries_delete_open" ON "public"."stock_count_entries" FOR DELETE USING (true);



CREATE POLICY "stock_count_entries_insert_open" ON "public"."stock_count_entries" FOR INSERT WITH CHECK (true);



CREATE POLICY "stock_count_entries_select_open" ON "public"."stock_count_entries" FOR SELECT USING (true);



CREATE POLICY "stock_count_entries_update_open" ON "public"."stock_count_entries" FOR UPDATE USING (true);



ALTER TABLE "public"."stock_count_sessions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "stock_count_sessions_delete_open" ON "public"."stock_count_sessions" FOR DELETE USING (true);



CREATE POLICY "stock_count_sessions_insert_open" ON "public"."stock_count_sessions" FOR INSERT WITH CHECK (true);



CREATE POLICY "stock_count_sessions_select_open" ON "public"."stock_count_sessions" FOR SELECT USING (true);



CREATE POLICY "stock_count_sessions_update_open" ON "public"."stock_count_sessions" FOR UPDATE USING (true);



ALTER TABLE "public"."stock_notifications" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "stock_notifications_delete_open" ON "public"."stock_notifications" FOR DELETE USING (true);



CREATE POLICY "stock_notifications_insert_open" ON "public"."stock_notifications" FOR INSERT WITH CHECK (true);



CREATE POLICY "stock_notifications_select_open" ON "public"."stock_notifications" FOR SELECT USING (true);



CREATE POLICY "stock_notifications_update_open" ON "public"."stock_notifications" FOR UPDATE USING (true);



ALTER TABLE "public"."stock_shortage_deductions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."stock_transactions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "stock_transactions_delete_open" ON "public"."stock_transactions" FOR DELETE USING (true);



CREATE POLICY "stock_transactions_insert_open" ON "public"."stock_transactions" FOR INSERT WITH CHECK (true);



CREATE POLICY "stock_transactions_select_open" ON "public"."stock_transactions" FOR SELECT USING (true);



CREATE POLICY "stock_transactions_update_open" ON "public"."stock_transactions" FOR UPDATE USING (true);



ALTER TABLE "public"."stock_transfer_items" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "stock_transfer_items_delete_open" ON "public"."stock_transfer_items" FOR DELETE USING (true);



CREATE POLICY "stock_transfer_items_insert_open" ON "public"."stock_transfer_items" FOR INSERT WITH CHECK (true);



CREATE POLICY "stock_transfer_items_select_open" ON "public"."stock_transfer_items" FOR SELECT USING (true);



CREATE POLICY "stock_transfer_items_update_open" ON "public"."stock_transfer_items" FOR UPDATE USING (true);



ALTER TABLE "public"."stock_transfers" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "stock_transfers_delete_open" ON "public"."stock_transfers" FOR DELETE USING (true);



CREATE POLICY "stock_transfers_insert_open" ON "public"."stock_transfers" FOR INSERT WITH CHECK (true);



CREATE POLICY "stock_transfers_select_open" ON "public"."stock_transfers" FOR SELECT USING (true);



CREATE POLICY "stock_transfers_update_open" ON "public"."stock_transfers" FOR UPDATE USING (true);



ALTER TABLE "public"."stores" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "stores_delete_open" ON "public"."stores" FOR DELETE USING (true);



CREATE POLICY "stores_insert_open" ON "public"."stores" FOR INSERT WITH CHECK (true);



CREATE POLICY "stores_select_open" ON "public"."stores" FOR SELECT USING (true);



CREATE POLICY "stores_update_open" ON "public"."stores" FOR UPDATE USING (true);



CREATE POLICY "super_admin_activation_logs" ON "public"."activation_logs" FOR SELECT USING ("public"."is_super_admin"());



CREATE POLICY "super_admin_licenses" ON "public"."licenses" USING ("public"."is_super_admin"());



CREATE POLICY "super_admin_read_activation_logs" ON "public"."activation_logs" FOR SELECT USING ((("auth"."jwt"() ->> 'role'::"text") = 'super_admin'::"text"));



CREATE POLICY "super_admin_read_licenses" ON "public"."licenses" FOR SELECT USING ((("auth"."jwt"() ->> 'role'::"text") = 'super_admin'::"text"));



ALTER TABLE "public"."supplier_accounts" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "supplier_accounts_delete_open" ON "public"."supplier_accounts" FOR DELETE USING (true);



CREATE POLICY "supplier_accounts_insert_open" ON "public"."supplier_accounts" FOR INSERT WITH CHECK (true);



CREATE POLICY "supplier_accounts_select_open" ON "public"."supplier_accounts" FOR SELECT USING (true);



CREATE POLICY "supplier_accounts_update_open" ON "public"."supplier_accounts" FOR UPDATE USING (true);



ALTER TABLE "public"."supplier_invoices" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "supplier_invoices_delete_open" ON "public"."supplier_invoices" FOR DELETE USING (true);



CREATE POLICY "supplier_invoices_insert_open" ON "public"."supplier_invoices" FOR INSERT WITH CHECK (true);



CREATE POLICY "supplier_invoices_select_open" ON "public"."supplier_invoices" FOR SELECT USING (true);



CREATE POLICY "supplier_invoices_update_open" ON "public"."supplier_invoices" FOR UPDATE USING (true);



ALTER TABLE "public"."supplier_payments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "supplier_payments_delete_open" ON "public"."supplier_payments" FOR DELETE USING (true);



CREATE POLICY "supplier_payments_insert_open" ON "public"."supplier_payments" FOR INSERT WITH CHECK (true);



CREATE POLICY "supplier_payments_select_open" ON "public"."supplier_payments" FOR SELECT USING (true);



CREATE POLICY "supplier_payments_update_open" ON "public"."supplier_payments" FOR UPDATE USING (true);



ALTER TABLE "public"."suppliers" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "suppliers_delete_open" ON "public"."suppliers" FOR DELETE USING (true);



CREATE POLICY "suppliers_insert_open" ON "public"."suppliers" FOR INSERT WITH CHECK (true);



CREATE POLICY "suppliers_select_open" ON "public"."suppliers" FOR SELECT USING (true);



CREATE POLICY "suppliers_update_open" ON "public"."suppliers" FOR UPDATE USING (true);



ALTER TABLE "public"."tasks" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "tasks_delete_open" ON "public"."tasks" FOR DELETE USING (true);



CREATE POLICY "tasks_insert_open" ON "public"."tasks" FOR INSERT WITH CHECK (true);



CREATE POLICY "tasks_select_open" ON "public"."tasks" FOR SELECT USING (true);



CREATE POLICY "tasks_update_open" ON "public"."tasks" FOR UPDATE USING (true);



ALTER TABLE "public"."tax_rates" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "tax_rates_insert" ON "public"."tax_rates" FOR INSERT TO "authenticated" WITH CHECK (true);



CREATE POLICY "tax_rates_select" ON "public"."tax_rates" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "tax_rates_update" ON "public"."tax_rates" FOR UPDATE TO "authenticated" USING (true);



ALTER TABLE "public"."tax_transactions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "tax_transactions_insert" ON "public"."tax_transactions" FOR INSERT TO "authenticated" WITH CHECK (true);



CREATE POLICY "tax_transactions_select" ON "public"."tax_transactions" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."user_profiles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "user_profiles_delete_open" ON "public"."user_profiles" FOR DELETE USING (true);



CREATE POLICY "user_profiles_insert_open" ON "public"."user_profiles" FOR INSERT WITH CHECK (true);



CREATE POLICY "user_profiles_select_open" ON "public"."user_profiles" FOR SELECT USING (true);



CREATE POLICY "user_profiles_update_open" ON "public"."user_profiles" FOR UPDATE USING (true);



ALTER TABLE "public"."user_roles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "user_roles_delete_open" ON "public"."user_roles" FOR DELETE USING (true);



CREATE POLICY "user_roles_insert_open" ON "public"."user_roles" FOR INSERT WITH CHECK (true);



CREATE POLICY "user_roles_select_open" ON "public"."user_roles" FOR SELECT USING (true);



CREATE POLICY "user_roles_update_open" ON "public"."user_roles" FOR UPDATE USING (true);





ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";






GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT ALL ON SCHEMA "public" TO "anon";
GRANT ALL ON SCHEMA "public" TO "authenticated";
GRANT ALL ON SCHEMA "public" TO "service_role";






















































































































































GRANT ALL ON FUNCTION "public"."activate_device"("p_license_key" "text", "p_device_fingerprint" "text", "p_device_name" "text", "p_platform" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."activate_device"("p_license_key" "text", "p_device_fingerprint" "text", "p_device_name" "text", "p_platform" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."activate_device"("p_license_key" "text", "p_device_fingerprint" "text", "p_device_name" "text", "p_platform" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."admin_create_license"("p_customer_name" "text", "p_customer_email" "text", "p_max_devices" integer, "p_expiry_days" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."admin_create_license"("p_customer_name" "text", "p_customer_email" "text", "p_max_devices" integer, "p_expiry_days" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_create_license"("p_customer_name" "text", "p_customer_email" "text", "p_max_devices" integer, "p_expiry_days" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."admin_list_devices"("p_license_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."admin_list_devices"("p_license_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_list_devices"("p_license_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."admin_list_licenses"() TO "anon";
GRANT ALL ON FUNCTION "public"."admin_list_licenses"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_list_licenses"() TO "service_role";



GRANT ALL ON FUNCTION "public"."apply_sql_fix"("p_fix_name" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."apply_sql_fix"("p_fix_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."apply_sql_fix"("p_fix_name" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."approve_reconciliation"("p_reconciliation_id" "uuid", "p_approver_id" "uuid", "p_approval_level" character varying, "p_notes" "text", "p_rejection_reason" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."approve_reconciliation"("p_reconciliation_id" "uuid", "p_approver_id" "uuid", "p_approval_level" character varying, "p_notes" "text", "p_rejection_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."approve_reconciliation"("p_reconciliation_id" "uuid", "p_approver_id" "uuid", "p_approval_level" character varying, "p_notes" "text", "p_rejection_reason" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."approve_stock_count"("p_session_id" "uuid", "p_approved_by" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."approve_stock_count"("p_session_id" "uuid", "p_approved_by" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."approve_stock_count"("p_session_id" "uuid", "p_approved_by" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."calculate_commission_for_period"("p_period_id" "uuid", "p_calculated_by" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."calculate_commission_for_period"("p_period_id" "uuid", "p_calculated_by" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."calculate_commission_for_period"("p_period_id" "uuid", "p_calculated_by" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."calculate_daily_collections"("p_branch_id" "uuid", "p_collection_date" "date", "p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."calculate_daily_collections"("p_branch_id" "uuid", "p_collection_date" "date", "p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."calculate_daily_collections"("p_branch_id" "uuid", "p_collection_date" "date", "p_user_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."calculate_daily_reconciliation"("p_date" "date", "p_store_id" "uuid", "p_employee_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."calculate_daily_reconciliation"("p_date" "date", "p_store_id" "uuid", "p_employee_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."calculate_daily_reconciliation"("p_date" "date", "p_store_id" "uuid", "p_employee_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."calculate_employee_daily_summary"("p_employee_id" "uuid", "p_store_id" "uuid", "p_work_date" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."calculate_employee_daily_summary"("p_employee_id" "uuid", "p_store_id" "uuid", "p_work_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."calculate_employee_daily_summary"("p_employee_id" "uuid", "p_store_id" "uuid", "p_work_date" "date") TO "service_role";



GRANT ALL ON FUNCTION "public"."calculate_employee_payroll"("p_employee_id" "uuid", "p_period_start" "date", "p_period_end" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."calculate_employee_payroll"("p_employee_id" "uuid", "p_period_start" "date", "p_period_end" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."calculate_employee_payroll"("p_employee_id" "uuid", "p_period_start" "date", "p_period_end" "date") TO "service_role";



GRANT ALL ON FUNCTION "public"."calculate_financial_data"("p_store_id" "uuid", "p_date_from" "date", "p_date_to" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."calculate_financial_data"("p_store_id" "uuid", "p_date_from" "date", "p_date_to" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."calculate_financial_data"("p_store_id" "uuid", "p_date_from" "date", "p_date_to" "date") TO "service_role";



GRANT ALL ON FUNCTION "public"."check_license_status"("p_license_key" "text", "p_device_fingerprint" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."check_license_status"("p_license_key" "text", "p_device_fingerprint" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."check_license_status"("p_license_key" "text", "p_device_fingerprint" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."check_low_stock"() TO "anon";
GRANT ALL ON FUNCTION "public"."check_low_stock"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."check_low_stock"() TO "service_role";



GRANT ALL ON FUNCTION "public"."create_database_backup"() TO "anon";
GRANT ALL ON FUNCTION "public"."create_database_backup"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_database_backup"() TO "service_role";



GRANT ALL ON FUNCTION "public"."create_journal_entry"("p_entry_date" "date", "p_description" "text", "p_reference_number" character varying, "p_branch_id" "uuid", "p_created_by" "uuid", "p_items" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."create_journal_entry"("p_entry_date" "date", "p_description" "text", "p_reference_number" character varying, "p_branch_id" "uuid", "p_created_by" "uuid", "p_items" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_journal_entry"("p_entry_date" "date", "p_description" "text", "p_reference_number" character varying, "p_branch_id" "uuid", "p_created_by" "uuid", "p_items" "jsonb") TO "service_role";



GRANT ALL ON FUNCTION "public"."create_purchase_notification"("p_type" character varying, "p_title" character varying, "p_message" "text", "p_reference_id" character varying, "p_reference_type" character varying, "p_store_id" character varying) TO "anon";
GRANT ALL ON FUNCTION "public"."create_purchase_notification"("p_type" character varying, "p_title" character varying, "p_message" "text", "p_reference_id" character varying, "p_reference_type" character varying, "p_store_id" character varying) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_purchase_notification"("p_type" character varying, "p_title" character varying, "p_message" "text", "p_reference_id" character varying, "p_reference_type" character varying, "p_store_id" character varying) TO "service_role";



GRANT ALL ON FUNCTION "public"."create_reconciliation"("p_branch_id" "uuid", "p_reconciliation_date" "date", "p_cashier_id" "uuid", "p_system_cash_sales" numeric, "p_system_card_sales" numeric, "p_system_transfer_sales" numeric, "p_system_wallet_sales" numeric, "p_actual_cash_remitted" numeric, "p_actual_card_remitted" numeric, "p_actual_transfer_remitted" numeric, "p_actual_wallet_remitted" numeric, "p_notes" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."create_reconciliation"("p_branch_id" "uuid", "p_reconciliation_date" "date", "p_cashier_id" "uuid", "p_system_cash_sales" numeric, "p_system_card_sales" numeric, "p_system_transfer_sales" numeric, "p_system_wallet_sales" numeric, "p_actual_cash_remitted" numeric, "p_actual_card_remitted" numeric, "p_actual_transfer_remitted" numeric, "p_actual_wallet_remitted" numeric, "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_reconciliation"("p_branch_id" "uuid", "p_reconciliation_date" "date", "p_cashier_id" "uuid", "p_system_cash_sales" numeric, "p_system_card_sales" numeric, "p_system_transfer_sales" numeric, "p_system_wallet_sales" numeric, "p_actual_cash_remitted" numeric, "p_actual_card_remitted" numeric, "p_actual_transfer_remitted" numeric, "p_actual_wallet_remitted" numeric, "p_notes" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."create_sale"("p_sale_type" "text", "p_total_amount" numeric, "p_down_payment" numeric, "p_customer_id" "uuid", "p_customer_name" "text", "p_months" integer, "p_store_id" "uuid", "p_items" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."create_sale"("p_sale_type" "text", "p_total_amount" numeric, "p_down_payment" numeric, "p_customer_id" "uuid", "p_customer_name" "text", "p_months" integer, "p_store_id" "uuid", "p_items" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_sale"("p_sale_type" "text", "p_total_amount" numeric, "p_down_payment" numeric, "p_customer_id" "uuid", "p_customer_name" "text", "p_months" integer, "p_store_id" "uuid", "p_items" "jsonb") TO "service_role";



GRANT ALL ON FUNCTION "public"."create_stock_count_session"("p_store_id" "uuid", "p_notes" "text", "p_counted_by" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."create_stock_count_session"("p_store_id" "uuid", "p_notes" "text", "p_counted_by" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_stock_count_session"("p_store_id" "uuid", "p_notes" "text", "p_counted_by" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."decrement_stock"("p_product_id" "uuid", "p_store_id" "uuid", "p_quantity" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."decrement_stock"("p_product_id" "uuid", "p_store_id" "uuid", "p_quantity" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."decrement_stock"("p_product_id" "uuid", "p_store_id" "uuid", "p_quantity" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."execute_stock_adjustment"("p_product_id" "uuid", "p_store_id" "uuid", "p_adjustment_type" character varying, "p_quantity" integer, "p_reason" "text", "p_reference" character varying, "p_created_by" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."execute_stock_adjustment"("p_product_id" "uuid", "p_store_id" "uuid", "p_adjustment_type" character varying, "p_quantity" integer, "p_reason" "text", "p_reference" character varying, "p_created_by" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."execute_stock_adjustment"("p_product_id" "uuid", "p_store_id" "uuid", "p_adjustment_type" character varying, "p_quantity" integer, "p_reason" "text", "p_reference" character varying, "p_created_by" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."execute_stock_transfer"("p_transfer_id" "uuid", "p_completed_by" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."execute_stock_transfer"("p_transfer_id" "uuid", "p_completed_by" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."execute_stock_transfer"("p_transfer_id" "uuid", "p_completed_by" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."export_table_data"("p_table_name" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."export_table_data"("p_table_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."export_table_data"("p_table_name" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."generate_adjustment_number"() TO "anon";
GRANT ALL ON FUNCTION "public"."generate_adjustment_number"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."generate_adjustment_number"() TO "service_role";



GRANT ALL ON FUNCTION "public"."generate_invoice_from_sequence"("p_store_id" "uuid", "p_sale_type" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."generate_invoice_from_sequence"("p_store_id" "uuid", "p_sale_type" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."generate_invoice_from_sequence"("p_store_id" "uuid", "p_sale_type" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."generate_journal_entry_number"("p_branch_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."generate_journal_entry_number"("p_branch_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."generate_journal_entry_number"("p_branch_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."generate_product_id"() TO "anon";
GRANT ALL ON FUNCTION "public"."generate_product_id"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."generate_product_id"() TO "service_role";



GRANT ALL ON FUNCTION "public"."generate_sale_invoice_number"() TO "anon";
GRANT ALL ON FUNCTION "public"."generate_sale_invoice_number"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."generate_sale_invoice_number"() TO "service_role";



GRANT ALL ON FUNCTION "public"."generate_sale_invoice_number_trigger"() TO "anon";
GRANT ALL ON FUNCTION "public"."generate_sale_invoice_number_trigger"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."generate_sale_invoice_number_trigger"() TO "service_role";



GRANT ALL ON FUNCTION "public"."generate_stock_count_number"() TO "anon";
GRANT ALL ON FUNCTION "public"."generate_stock_count_number"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."generate_stock_count_number"() TO "service_role";



GRANT ALL ON FUNCTION "public"."generate_store_invoice_number"("p_store_id" "uuid", "p_sale_type" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."generate_store_invoice_number"("p_store_id" "uuid", "p_sale_type" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."generate_store_invoice_number"("p_store_id" "uuid", "p_sale_type" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."generate_transfer_number"() TO "anon";
GRANT ALL ON FUNCTION "public"."generate_transfer_number"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."generate_transfer_number"() TO "service_role";



GRANT ALL ON FUNCTION "public"."get_all_tables"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_all_tables"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_all_tables"() TO "service_role";



GRANT ALL ON FUNCTION "public"."get_daily_collections"("p_store_id" "uuid", "p_date" "date", "p_employee_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_daily_collections"("p_store_id" "uuid", "p_date" "date", "p_employee_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_daily_collections"("p_store_id" "uuid", "p_date" "date", "p_employee_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_daily_reconciliation_report"("p_branch_id" "uuid", "p_date_from" "date", "p_date_to" "date", "p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_daily_reconciliation_report"("p_branch_id" "uuid", "p_date_from" "date", "p_date_to" "date", "p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_daily_reconciliation_report"("p_branch_id" "uuid", "p_date_from" "date", "p_date_to" "date", "p_user_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_effective_price"("p_product_id" "uuid", "p_store_type" character varying) TO "anon";
GRANT ALL ON FUNCTION "public"."get_effective_price"("p_product_id" "uuid", "p_store_type" character varying) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_effective_price"("p_product_id" "uuid", "p_store_type" character varying) TO "service_role";



GRANT ALL ON FUNCTION "public"."get_employee_daily_report"("p_store_id" "uuid", "p_date_from" "date", "p_date_to" "date", "p_employee_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_employee_daily_report"("p_store_id" "uuid", "p_date_from" "date", "p_date_to" "date", "p_employee_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_employee_daily_report"("p_store_id" "uuid", "p_date_from" "date", "p_date_to" "date", "p_employee_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_employee_performance"("p_employee_id" "uuid", "p_store_id" "uuid", "p_period_type" character varying, "p_start_date" "date", "p_end_date" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."get_employee_performance"("p_employee_id" "uuid", "p_store_id" "uuid", "p_period_type" character varying, "p_start_date" "date", "p_end_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_employee_performance"("p_employee_id" "uuid", "p_store_id" "uuid", "p_period_type" character varying, "p_start_date" "date", "p_end_date" "date") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_financial_summary"("p_store_id" "uuid", "p_date_from" "date", "p_date_to" "date", "p_employee_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_financial_summary"("p_store_id" "uuid", "p_date_from" "date", "p_date_to" "date", "p_employee_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_financial_summary"("p_store_id" "uuid", "p_date_from" "date", "p_date_to" "date", "p_employee_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_invoice_number_preview"("p_sale_type" "text", "p_store_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_invoice_number_preview"("p_sale_type" "text", "p_store_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_invoice_number_preview"("p_sale_type" "text", "p_store_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_item_movement"("p_product_id" "uuid", "p_store_id" "uuid", "p_from_date" "date", "p_to_date" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."get_item_movement"("p_product_id" "uuid", "p_store_id" "uuid", "p_from_date" "date", "p_to_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_item_movement"("p_product_id" "uuid", "p_store_id" "uuid", "p_from_date" "date", "p_to_date" "date") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_item_movement_summary"("p_product_id" "uuid", "p_store_id" "uuid", "p_from_date" "date", "p_to_date" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."get_item_movement_summary"("p_product_id" "uuid", "p_store_id" "uuid", "p_from_date" "date", "p_to_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_item_movement_summary"("p_product_id" "uuid", "p_store_id" "uuid", "p_from_date" "date", "p_to_date" "date") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_low_stock_products"("p_store_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_low_stock_products"("p_store_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_low_stock_products"("p_store_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_next_invoice_number"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_next_invoice_number"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_next_invoice_number"() TO "service_role";



GRANT ALL ON FUNCTION "public"."get_next_invoice_number_preview"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_next_invoice_number_preview"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_next_invoice_number_preview"() TO "service_role";



GRANT ALL ON FUNCTION "public"."get_next_order_request_number"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_next_order_request_number"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_next_order_request_number"() TO "service_role";



GRANT ALL ON FUNCTION "public"."get_next_purchase_invoice_number"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_next_purchase_invoice_number"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_next_purchase_invoice_number"() TO "service_role";



GRANT ALL ON FUNCTION "public"."get_next_sale_invoice_number"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_next_sale_invoice_number"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_next_sale_invoice_number"() TO "service_role";



GRANT ALL ON FUNCTION "public"."get_payment_method_summary"("p_branch_id" "uuid", "p_date" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."get_payment_method_summary"("p_branch_id" "uuid", "p_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_payment_method_summary"("p_branch_id" "uuid", "p_date" "date") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_po_sequence"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_po_sequence"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_po_sequence"() TO "service_role";



GRANT ALL ON FUNCTION "public"."get_product_price"("p_product_id" "uuid", "p_store_id" "uuid", "p_customer_type" character varying) TO "anon";
GRANT ALL ON FUNCTION "public"."get_product_price"("p_product_id" "uuid", "p_store_id" "uuid", "p_customer_type" character varying) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_product_price"("p_product_id" "uuid", "p_store_id" "uuid", "p_customer_type" character varying) TO "service_role";



GRANT ALL ON FUNCTION "public"."get_reconciliation_approval"("p_reconciliation_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_reconciliation_approval"("p_reconciliation_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_reconciliation_approval"("p_reconciliation_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_reconciliation_transactions"("p_branch_id" "uuid", "p_date" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."get_reconciliation_transactions"("p_branch_id" "uuid", "p_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_reconciliation_transactions"("p_branch_id" "uuid", "p_date" "date") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_stock_count_summary"("p_session_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_stock_count_summary"("p_session_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_stock_count_summary"("p_session_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_store_opening_balance"("p_store_id" "uuid", "p_date" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."get_store_opening_balance"("p_store_id" "uuid", "p_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_store_opening_balance"("p_store_id" "uuid", "p_date" "date") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_table_statistics"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_table_statistics"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_table_statistics"() TO "service_role";



GRANT ALL ON FUNCTION "public"."get_user_role"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_user_role"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_user_role"() TO "service_role";



GRANT ALL ON FUNCTION "public"."get_user_store_id"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_user_store_id"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_user_store_id"() TO "service_role";



GRANT ALL ON FUNCTION "public"."get_variance_analysis"("p_branch_id" "uuid", "p_date" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."get_variance_analysis"("p_branch_id" "uuid", "p_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_variance_analysis"("p_branch_id" "uuid", "p_date" "date") TO "service_role";



GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "anon";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "service_role";



GRANT ALL ON FUNCTION "public"."import_table_data"("p_table_name" "text", "p_data" "jsonb", "p_truncate" boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."import_table_data"("p_table_name" "text", "p_data" "jsonb", "p_truncate" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."import_table_data"("p_table_name" "text", "p_data" "jsonb", "p_truncate" boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."is_admin"() TO "anon";
GRANT ALL ON FUNCTION "public"."is_admin"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_admin"() TO "service_role";



GRANT ALL ON FUNCTION "public"."is_super_admin"() TO "anon";
GRANT ALL ON FUNCTION "public"."is_super_admin"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_super_admin"() TO "service_role";



GRANT ALL ON FUNCTION "public"."log_audit"("p_table_name" character varying, "p_record_id" "uuid", "p_action" character varying, "p_old_values" "jsonb", "p_new_values" "jsonb", "p_user_id" "uuid", "p_description" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."log_audit"("p_table_name" character varying, "p_record_id" "uuid", "p_action" character varying, "p_old_values" "jsonb", "p_new_values" "jsonb", "p_user_id" "uuid", "p_description" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."log_audit"("p_table_name" character varying, "p_record_id" "uuid", "p_action" character varying, "p_old_values" "jsonb", "p_new_values" "jsonb", "p_user_id" "uuid", "p_description" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."log_employee_change"() TO "anon";
GRANT ALL ON FUNCTION "public"."log_employee_change"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."log_employee_change"() TO "service_role";



GRANT ALL ON FUNCTION "public"."process_cash_sale_with_excess"("p_sale_id" "uuid", "p_customer_id" "uuid", "p_total_amount" numeric, "p_amount_received" numeric, "p_payment_method" character varying, "p_payment_method_id" "uuid", "p_reference_number" character varying, "p_branch_id" "uuid", "p_created_by" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."process_cash_sale_with_excess"("p_sale_id" "uuid", "p_customer_id" "uuid", "p_total_amount" numeric, "p_amount_received" numeric, "p_payment_method" character varying, "p_payment_method_id" "uuid", "p_reference_number" character varying, "p_branch_id" "uuid", "p_created_by" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."process_cash_sale_with_excess"("p_sale_id" "uuid", "p_customer_id" "uuid", "p_total_amount" numeric, "p_amount_received" numeric, "p_payment_method" character varying, "p_payment_method_id" "uuid", "p_reference_number" character varying, "p_branch_id" "uuid", "p_created_by" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."process_sale_with_accounting"("p_sale_type" character varying, "p_total_amount" numeric, "p_down_payment" numeric, "p_amount_received" numeric, "p_customer_id" "uuid", "p_customer_name" character varying, "p_store_id" "uuid", "p_items" "jsonb", "p_payment_method" character varying, "p_created_by" "uuid", "p_due_date" "date", "p_months" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."process_sale_with_accounting"("p_sale_type" character varying, "p_total_amount" numeric, "p_down_payment" numeric, "p_amount_received" numeric, "p_customer_id" "uuid", "p_customer_name" character varying, "p_store_id" "uuid", "p_items" "jsonb", "p_payment_method" character varying, "p_created_by" "uuid", "p_due_date" "date", "p_months" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."process_sale_with_accounting"("p_sale_type" character varying, "p_total_amount" numeric, "p_down_payment" numeric, "p_amount_received" numeric, "p_customer_id" "uuid", "p_customer_name" character varying, "p_store_id" "uuid", "p_items" "jsonb", "p_payment_method" character varying, "p_created_by" "uuid", "p_due_date" "date", "p_months" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."receive_stock"("p_product_id" "uuid", "p_store_id" "uuid", "p_quantity" integer, "p_unit_cost" numeric, "p_reference" character varying, "p_supplier" character varying, "p_notes" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."receive_stock"("p_product_id" "uuid", "p_store_id" "uuid", "p_quantity" integer, "p_unit_cost" numeric, "p_reference" character varying, "p_supplier" character varying, "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."receive_stock"("p_product_id" "uuid", "p_store_id" "uuid", "p_quantity" integer, "p_unit_cost" numeric, "p_reference" character varying, "p_supplier" character varying, "p_notes" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."record_actual_cash"("p_store_id" "uuid", "p_register_date" "date", "p_actual_cash" numeric, "p_notes" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."record_actual_cash"("p_store_id" "uuid", "p_register_date" "date", "p_actual_cash" numeric, "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."record_actual_cash"("p_store_id" "uuid", "p_register_date" "date", "p_actual_cash" numeric, "p_notes" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."record_actual_deposit"("p_date" "date", "p_store_id" "uuid", "p_employee_id" "uuid", "p_actual_deposit" numeric, "p_notes" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."record_actual_deposit"("p_date" "date", "p_store_id" "uuid", "p_employee_id" "uuid", "p_actual_deposit" numeric, "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."record_actual_deposit"("p_date" "date", "p_store_id" "uuid", "p_employee_id" "uuid", "p_actual_deposit" numeric, "p_notes" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."record_daily_reconciliation"("p_branch_id" "uuid", "p_reconciliation_date" "date", "p_cashier_id" "uuid", "p_supervisor_id" "uuid", "p_system_cash_sales" numeric, "p_system_card_sales" numeric, "p_system_transfer_sales" numeric, "p_system_installment_collections" numeric, "p_actual_cash_remitted" numeric, "p_actual_card_remitted" numeric, "p_actual_transfer_remitted" numeric, "p_notes" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."record_daily_reconciliation"("p_branch_id" "uuid", "p_reconciliation_date" "date", "p_cashier_id" "uuid", "p_supervisor_id" "uuid", "p_system_cash_sales" numeric, "p_system_card_sales" numeric, "p_system_transfer_sales" numeric, "p_system_installment_collections" numeric, "p_actual_cash_remitted" numeric, "p_actual_card_remitted" numeric, "p_actual_transfer_remitted" numeric, "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."record_daily_reconciliation"("p_branch_id" "uuid", "p_reconciliation_date" "date", "p_cashier_id" "uuid", "p_supervisor_id" "uuid", "p_system_cash_sales" numeric, "p_system_card_sales" numeric, "p_system_transfer_sales" numeric, "p_system_installment_collections" numeric, "p_actual_cash_remitted" numeric, "p_actual_card_remitted" numeric, "p_actual_transfer_remitted" numeric, "p_notes" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."record_deposit"("p_employee_id" "uuid", "p_store_id" "uuid", "p_deposit_date" "date", "p_deposit_amount" numeric, "p_deposit_method" character varying, "p_reference_number" character varying, "p_bank_name" character varying, "p_notes" "text", "p_created_by" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."record_deposit"("p_employee_id" "uuid", "p_store_id" "uuid", "p_deposit_date" "date", "p_deposit_amount" numeric, "p_deposit_method" character varying, "p_reference_number" character varying, "p_bank_name" character varying, "p_notes" "text", "p_created_by" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."record_deposit"("p_employee_id" "uuid", "p_store_id" "uuid", "p_deposit_date" "date", "p_deposit_amount" numeric, "p_deposit_method" character varying, "p_reference_number" character varying, "p_bank_name" character varying, "p_notes" "text", "p_created_by" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."record_installment_payment"("p_installment_id" "uuid", "p_amount" numeric, "p_payment_method" character varying, "p_received_by_name" character varying, "p_reference" character varying, "p_notes" "text", "p_store_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."record_installment_payment"("p_installment_id" "uuid", "p_amount" numeric, "p_payment_method" character varying, "p_received_by_name" character varying, "p_reference" character varying, "p_notes" "text", "p_store_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."record_installment_payment"("p_installment_id" "uuid", "p_amount" numeric, "p_payment_method" character varying, "p_received_by_name" character varying, "p_reference" character varying, "p_notes" "text", "p_store_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."refresh_daily_financial_summary"("p_store_id" "uuid", "p_summary_date" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."refresh_daily_financial_summary"("p_store_id" "uuid", "p_summary_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."refresh_daily_financial_summary"("p_store_id" "uuid", "p_summary_date" "date") TO "service_role";



GRANT ALL ON FUNCTION "public"."reject_stock_count"("p_session_id" "uuid", "p_rejection_reason" "text", "p_rejected_by" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."reject_stock_count"("p_session_id" "uuid", "p_rejection_reason" "text", "p_rejected_by" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."reject_stock_count"("p_session_id" "uuid", "p_rejection_reason" "text", "p_rejected_by" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."reset_full_database"() TO "anon";
GRANT ALL ON FUNCTION "public"."reset_full_database"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."reset_full_database"() TO "service_role";



GRANT ALL ON FUNCTION "public"."reset_transaction_data"() TO "anon";
GRANT ALL ON FUNCTION "public"."reset_transaction_data"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."reset_transaction_data"() TO "service_role";



GRANT ALL ON FUNCTION "public"."resolve_notification"("p_notification_id" "uuid", "p_resolved_by" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."resolve_notification"("p_notification_id" "uuid", "p_resolved_by" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."resolve_notification"("p_notification_id" "uuid", "p_resolved_by" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."revoke_device"("p_device_id" "uuid", "p_revoke" boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."revoke_device"("p_device_id" "uuid", "p_revoke" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."revoke_device"("p_device_id" "uuid", "p_revoke" boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."revoke_license"("p_license_key" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."revoke_license"("p_license_key" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."revoke_license"("p_license_key" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."submit_stock_count_for_review"("p_session_id" "uuid", "p_counted_by" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."submit_stock_count_for_review"("p_session_id" "uuid", "p_counted_by" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."submit_stock_count_for_review"("p_session_id" "uuid", "p_counted_by" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."trigger_journal_audit"() TO "anon";
GRANT ALL ON FUNCTION "public"."trigger_journal_audit"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."trigger_journal_audit"() TO "service_role";



GRANT ALL ON FUNCTION "public"."unrevoke_license"("p_license_key" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."unrevoke_license"("p_license_key" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."unrevoke_license"("p_license_key" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."update_account_balances"("p_journal_entry_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."update_account_balances"("p_journal_entry_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_account_balances"("p_journal_entry_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."update_daily_cash_register"("p_store_id" "uuid", "p_register_date" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."update_daily_cash_register"("p_store_id" "uuid", "p_register_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_daily_cash_register"("p_store_id" "uuid", "p_register_date" "date") TO "service_role";



GRANT ALL ON FUNCTION "public"."update_daily_cash_register_enhanced"("p_store_id" "uuid", "p_register_date" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."update_daily_cash_register_enhanced"("p_store_id" "uuid", "p_register_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_daily_cash_register_enhanced"("p_store_id" "uuid", "p_register_date" "date") TO "service_role";



GRANT ALL ON FUNCTION "public"."update_employee_performance"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_employee_performance"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_employee_performance"() TO "service_role";



GRANT ALL ON FUNCTION "public"."update_installment_due_dates"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_installment_due_dates"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_installment_due_dates"() TO "service_role";



GRANT ALL ON FUNCTION "public"."update_overdue_status"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_overdue_status"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_overdue_status"() TO "service_role";



GRANT ALL ON FUNCTION "public"."update_tasks_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_tasks_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_tasks_updated_at"() TO "service_role";



GRANT ALL ON FUNCTION "public"."update_timestamp"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_timestamp"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_timestamp"() TO "service_role";



GRANT ALL ON FUNCTION "public"."validate_product_stock_store"() TO "anon";
GRANT ALL ON FUNCTION "public"."validate_product_stock_store"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."validate_product_stock_store"() TO "service_role";



GRANT ALL ON FUNCTION "public"."verify_deposit"("p_deposit_id" "uuid", "p_verified_by" "uuid", "p_status" character varying, "p_notes" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."verify_deposit"("p_deposit_id" "uuid", "p_verified_by" "uuid", "p_status" character varying, "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."verify_deposit"("p_deposit_id" "uuid", "p_verified_by" "uuid", "p_status" character varying, "p_notes" "text") TO "service_role";


















GRANT ALL ON TABLE "public"."accounting_periods" TO "anon";
GRANT ALL ON TABLE "public"."accounting_periods" TO "authenticated";
GRANT ALL ON TABLE "public"."accounting_periods" TO "service_role";



GRANT ALL ON TABLE "public"."accounts" TO "anon";
GRANT ALL ON TABLE "public"."accounts" TO "authenticated";
GRANT ALL ON TABLE "public"."accounts" TO "service_role";



GRANT ALL ON TABLE "public"."activation_logs" TO "anon";
GRANT ALL ON TABLE "public"."activation_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."activation_logs" TO "service_role";



GRANT ALL ON TABLE "public"."audit_log" TO "anon";
GRANT ALL ON TABLE "public"."audit_log" TO "authenticated";
GRANT ALL ON TABLE "public"."audit_log" TO "service_role";



GRANT ALL ON TABLE "public"."cash_handovers" TO "anon";
GRANT ALL ON TABLE "public"."cash_handovers" TO "authenticated";
GRANT ALL ON TABLE "public"."cash_handovers" TO "service_role";



GRANT ALL ON TABLE "public"."cash_surplus" TO "anon";
GRANT ALL ON TABLE "public"."cash_surplus" TO "authenticated";
GRANT ALL ON TABLE "public"."cash_surplus" TO "service_role";



GRANT ALL ON TABLE "public"."categories" TO "anon";
GRANT ALL ON TABLE "public"."categories" TO "authenticated";
GRANT ALL ON TABLE "public"."categories" TO "service_role";



GRANT ALL ON TABLE "public"."chart_of_accounts" TO "anon";
GRANT ALL ON TABLE "public"."chart_of_accounts" TO "authenticated";
GRANT ALL ON TABLE "public"."chart_of_accounts" TO "service_role";



GRANT ALL ON TABLE "public"."commission_calculations" TO "anon";
GRANT ALL ON TABLE "public"."commission_calculations" TO "authenticated";
GRANT ALL ON TABLE "public"."commission_calculations" TO "service_role";



GRANT ALL ON TABLE "public"."commission_periods" TO "anon";
GRANT ALL ON TABLE "public"."commission_periods" TO "authenticated";
GRANT ALL ON TABLE "public"."commission_periods" TO "service_role";



GRANT ALL ON TABLE "public"."company_settings" TO "anon";
GRANT ALL ON TABLE "public"."company_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."company_settings" TO "service_role";



GRANT ALL ON TABLE "public"."currencies" TO "anon";
GRANT ALL ON TABLE "public"."currencies" TO "authenticated";
GRANT ALL ON TABLE "public"."currencies" TO "service_role";



GRANT ALL ON TABLE "public"."currency_rates" TO "anon";
GRANT ALL ON TABLE "public"."currency_rates" TO "authenticated";
GRANT ALL ON TABLE "public"."currency_rates" TO "service_role";



GRANT ALL ON TABLE "public"."customers" TO "anon";
GRANT ALL ON TABLE "public"."customers" TO "authenticated";
GRANT ALL ON TABLE "public"."customers" TO "service_role";



GRANT ALL ON TABLE "public"."daily_cash" TO "anon";
GRANT ALL ON TABLE "public"."daily_cash" TO "authenticated";
GRANT ALL ON TABLE "public"."daily_cash" TO "service_role";



GRANT ALL ON TABLE "public"."daily_cash_register" TO "anon";
GRANT ALL ON TABLE "public"."daily_cash_register" TO "authenticated";
GRANT ALL ON TABLE "public"."daily_cash_register" TO "service_role";



GRANT ALL ON TABLE "public"."daily_collections" TO "anon";
GRANT ALL ON TABLE "public"."daily_collections" TO "authenticated";
GRANT ALL ON TABLE "public"."daily_collections" TO "service_role";



GRANT ALL ON TABLE "public"."daily_financial_summary" TO "anon";
GRANT ALL ON TABLE "public"."daily_financial_summary" TO "authenticated";
GRANT ALL ON TABLE "public"."daily_financial_summary" TO "service_role";



GRANT ALL ON TABLE "public"."stores" TO "anon";
GRANT ALL ON TABLE "public"."stores" TO "authenticated";
GRANT ALL ON TABLE "public"."stores" TO "service_role";



GRANT ALL ON TABLE "public"."daily_financial_report" TO "anon";
GRANT ALL ON TABLE "public"."daily_financial_report" TO "authenticated";
GRANT ALL ON TABLE "public"."daily_financial_report" TO "service_role";



GRANT ALL ON TABLE "public"."daily_reconciliation" TO "anon";
GRANT ALL ON TABLE "public"."daily_reconciliation" TO "authenticated";
GRANT ALL ON TABLE "public"."daily_reconciliation" TO "service_role";



GRANT ALL ON TABLE "public"."deposit_records" TO "anon";
GRANT ALL ON TABLE "public"."deposit_records" TO "authenticated";
GRANT ALL ON TABLE "public"."deposit_records" TO "service_role";



GRANT ALL ON TABLE "public"."employee_attendance" TO "anon";
GRANT ALL ON TABLE "public"."employee_attendance" TO "authenticated";
GRANT ALL ON TABLE "public"."employee_attendance" TO "service_role";



GRANT ALL ON TABLE "public"."employee_audit_log" TO "anon";
GRANT ALL ON TABLE "public"."employee_audit_log" TO "authenticated";
GRANT ALL ON TABLE "public"."employee_audit_log" TO "service_role";



GRANT ALL ON TABLE "public"."employee_bonuses" TO "anon";
GRANT ALL ON TABLE "public"."employee_bonuses" TO "authenticated";
GRANT ALL ON TABLE "public"."employee_bonuses" TO "service_role";



GRANT ALL ON TABLE "public"."user_profiles" TO "anon";
GRANT ALL ON TABLE "public"."user_profiles" TO "authenticated";
GRANT ALL ON TABLE "public"."user_profiles" TO "service_role";



GRANT ALL ON TABLE "public"."employee_daily_report" TO "anon";
GRANT ALL ON TABLE "public"."employee_daily_report" TO "authenticated";
GRANT ALL ON TABLE "public"."employee_daily_report" TO "service_role";



GRANT ALL ON TABLE "public"."employee_daily_summary" TO "anon";
GRANT ALL ON TABLE "public"."employee_daily_summary" TO "authenticated";
GRANT ALL ON TABLE "public"."employee_daily_summary" TO "service_role";



GRANT ALL ON TABLE "public"."employee_deductions" TO "anon";
GRANT ALL ON TABLE "public"."employee_deductions" TO "authenticated";
GRANT ALL ON TABLE "public"."employee_deductions" TO "service_role";



GRANT ALL ON TABLE "public"."employee_documents" TO "anon";
GRANT ALL ON TABLE "public"."employee_documents" TO "authenticated";
GRANT ALL ON TABLE "public"."employee_documents" TO "service_role";



GRANT ALL ON TABLE "public"."employee_field_trips" TO "anon";
GRANT ALL ON TABLE "public"."employee_field_trips" TO "authenticated";
GRANT ALL ON TABLE "public"."employee_field_trips" TO "service_role";



GRANT ALL ON TABLE "public"."employee_leave_requests" TO "anon";
GRANT ALL ON TABLE "public"."employee_leave_requests" TO "authenticated";
GRANT ALL ON TABLE "public"."employee_leave_requests" TO "service_role";



GRANT ALL ON TABLE "public"."employee_performance" TO "anon";
GRANT ALL ON TABLE "public"."employee_performance" TO "authenticated";
GRANT ALL ON TABLE "public"."employee_performance" TO "service_role";



GRANT ALL ON TABLE "public"."employee_performance_reviews" TO "anon";
GRANT ALL ON TABLE "public"."employee_performance_reviews" TO "authenticated";
GRANT ALL ON TABLE "public"."employee_performance_reviews" TO "service_role";



GRANT ALL ON TABLE "public"."employee_positions" TO "anon";
GRANT ALL ON TABLE "public"."employee_positions" TO "authenticated";
GRANT ALL ON TABLE "public"."employee_positions" TO "service_role";



GRANT ALL ON TABLE "public"."employees" TO "anon";
GRANT ALL ON TABLE "public"."employees" TO "authenticated";
GRANT ALL ON TABLE "public"."employees" TO "service_role";



GRANT ALL ON TABLE "public"."expense_categories" TO "anon";
GRANT ALL ON TABLE "public"."expense_categories" TO "authenticated";
GRANT ALL ON TABLE "public"."expense_categories" TO "service_role";



GRANT ALL ON TABLE "public"."expense_types" TO "anon";
GRANT ALL ON TABLE "public"."expense_types" TO "authenticated";
GRANT ALL ON TABLE "public"."expense_types" TO "service_role";



GRANT ALL ON TABLE "public"."expenses" TO "anon";
GRANT ALL ON TABLE "public"."expenses" TO "authenticated";
GRANT ALL ON TABLE "public"."expenses" TO "service_role";



GRANT ALL ON TABLE "public"."financial_audit_report" TO "anon";
GRANT ALL ON TABLE "public"."financial_audit_report" TO "authenticated";
GRANT ALL ON TABLE "public"."financial_audit_report" TO "service_role";



GRANT ALL ON TABLE "public"."financial_audit_trail" TO "anon";
GRANT ALL ON TABLE "public"."financial_audit_trail" TO "authenticated";
GRANT ALL ON TABLE "public"."financial_audit_trail" TO "service_role";



GRANT ALL ON TABLE "public"."financial_summary_view" TO "anon";
GRANT ALL ON TABLE "public"."financial_summary_view" TO "authenticated";
GRANT ALL ON TABLE "public"."financial_summary_view" TO "service_role";



GRANT ALL ON TABLE "public"."fiscal_years" TO "anon";
GRANT ALL ON TABLE "public"."fiscal_years" TO "authenticated";
GRANT ALL ON TABLE "public"."fiscal_years" TO "service_role";



GRANT ALL ON TABLE "public"."global_settings" TO "anon";
GRANT ALL ON TABLE "public"."global_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."global_settings" TO "service_role";



GRANT ALL ON TABLE "public"."installment_payments" TO "anon";
GRANT ALL ON TABLE "public"."installment_payments" TO "authenticated";
GRANT ALL ON TABLE "public"."installment_payments" TO "service_role";



GRANT ALL ON TABLE "public"."installments" TO "anon";
GRANT ALL ON TABLE "public"."installments" TO "authenticated";
GRANT ALL ON TABLE "public"."installments" TO "service_role";



GRANT ALL ON TABLE "public"."installment_status" TO "anon";
GRANT ALL ON TABLE "public"."installment_status" TO "authenticated";
GRANT ALL ON TABLE "public"."installment_status" TO "service_role";



GRANT ALL ON TABLE "public"."journal_entries" TO "anon";
GRANT ALL ON TABLE "public"."journal_entries" TO "authenticated";
GRANT ALL ON TABLE "public"."journal_entries" TO "service_role";



GRANT ALL ON SEQUENCE "public"."journal_entries_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."journal_entries_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."journal_entries_seq" TO "service_role";



GRANT ALL ON TABLE "public"."journal_entry_items" TO "anon";
GRANT ALL ON TABLE "public"."journal_entry_items" TO "authenticated";
GRANT ALL ON TABLE "public"."journal_entry_items" TO "service_role";



GRANT ALL ON TABLE "public"."journal_entry_lines" TO "anon";
GRANT ALL ON TABLE "public"."journal_entry_lines" TO "authenticated";
GRANT ALL ON TABLE "public"."journal_entry_lines" TO "service_role";



GRANT ALL ON TABLE "public"."licensed_devices" TO "anon";
GRANT ALL ON TABLE "public"."licensed_devices" TO "authenticated";
GRANT ALL ON TABLE "public"."licensed_devices" TO "service_role";



GRANT ALL ON TABLE "public"."licenses" TO "anon";
GRANT ALL ON TABLE "public"."licenses" TO "authenticated";
GRANT ALL ON TABLE "public"."licenses" TO "service_role";



GRANT ALL ON TABLE "public"."product_stock" TO "anon";
GRANT ALL ON TABLE "public"."product_stock" TO "authenticated";
GRANT ALL ON TABLE "public"."product_stock" TO "service_role";



GRANT ALL ON TABLE "public"."products" TO "anon";
GRANT ALL ON TABLE "public"."products" TO "authenticated";
GRANT ALL ON TABLE "public"."products" TO "service_role";



GRANT ALL ON TABLE "public"."low_stock_products" TO "anon";
GRANT ALL ON TABLE "public"."low_stock_products" TO "authenticated";
GRANT ALL ON TABLE "public"."low_stock_products" TO "service_role";



GRANT ALL ON TABLE "public"."offers" TO "anon";
GRANT ALL ON TABLE "public"."offers" TO "authenticated";
GRANT ALL ON TABLE "public"."offers" TO "service_role";



GRANT ALL ON TABLE "public"."order_request_items" TO "anon";
GRANT ALL ON TABLE "public"."order_request_items" TO "authenticated";
GRANT ALL ON TABLE "public"."order_request_items" TO "service_role";



GRANT ALL ON TABLE "public"."order_requests" TO "anon";
GRANT ALL ON TABLE "public"."order_requests" TO "authenticated";
GRANT ALL ON TABLE "public"."order_requests" TO "service_role";



GRANT ALL ON TABLE "public"."payment_methods" TO "anon";
GRANT ALL ON TABLE "public"."payment_methods" TO "authenticated";
GRANT ALL ON TABLE "public"."payment_methods" TO "service_role";



GRANT ALL ON TABLE "public"."payroll" TO "anon";
GRANT ALL ON TABLE "public"."payroll" TO "authenticated";
GRANT ALL ON TABLE "public"."payroll" TO "service_role";



GRANT ALL ON TABLE "public"."price_types" TO "anon";
GRANT ALL ON TABLE "public"."price_types" TO "authenticated";
GRANT ALL ON TABLE "public"."price_types" TO "service_role";



GRANT ALL ON SEQUENCE "public"."price_types_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."price_types_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."price_types_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."product_offers" TO "anon";
GRANT ALL ON TABLE "public"."product_offers" TO "authenticated";
GRANT ALL ON TABLE "public"."product_offers" TO "service_role";



GRANT ALL ON TABLE "public"."product_prices" TO "anon";
GRANT ALL ON TABLE "public"."product_prices" TO "authenticated";
GRANT ALL ON TABLE "public"."product_prices" TO "service_role";



GRANT ALL ON TABLE "public"."sale_items" TO "anon";
GRANT ALL ON TABLE "public"."sale_items" TO "authenticated";
GRANT ALL ON TABLE "public"."sale_items" TO "service_role";



GRANT ALL ON TABLE "public"."sales" TO "anon";
GRANT ALL ON TABLE "public"."sales" TO "authenticated";
GRANT ALL ON TABLE "public"."sales" TO "service_role";



GRANT ALL ON TABLE "public"."product_sales_analysis" TO "anon";
GRANT ALL ON TABLE "public"."product_sales_analysis" TO "authenticated";
GRANT ALL ON TABLE "public"."product_sales_analysis" TO "service_role";



GRANT ALL ON TABLE "public"."purchase_deliveries" TO "anon";
GRANT ALL ON TABLE "public"."purchase_deliveries" TO "authenticated";
GRANT ALL ON TABLE "public"."purchase_deliveries" TO "service_role";



GRANT ALL ON TABLE "public"."purchase_delivery_items" TO "anon";
GRANT ALL ON TABLE "public"."purchase_delivery_items" TO "authenticated";
GRANT ALL ON TABLE "public"."purchase_delivery_items" TO "service_role";



GRANT ALL ON TABLE "public"."purchase_items" TO "anon";
GRANT ALL ON TABLE "public"."purchase_items" TO "authenticated";
GRANT ALL ON TABLE "public"."purchase_items" TO "service_role";



GRANT ALL ON TABLE "public"."purchase_notifications" TO "anon";
GRANT ALL ON TABLE "public"."purchase_notifications" TO "authenticated";
GRANT ALL ON TABLE "public"."purchase_notifications" TO "service_role";



GRANT ALL ON TABLE "public"."purchase_order_items" TO "anon";
GRANT ALL ON TABLE "public"."purchase_order_items" TO "authenticated";
GRANT ALL ON TABLE "public"."purchase_order_items" TO "service_role";



GRANT ALL ON TABLE "public"."purchase_orders" TO "anon";
GRANT ALL ON TABLE "public"."purchase_orders" TO "authenticated";
GRANT ALL ON TABLE "public"."purchase_orders" TO "service_role";



GRANT ALL ON TABLE "public"."purchases" TO "anon";
GRANT ALL ON TABLE "public"."purchases" TO "authenticated";
GRANT ALL ON TABLE "public"."purchases" TO "service_role";



GRANT ALL ON SEQUENCE "public"."purchases_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."purchases_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."purchases_seq" TO "service_role";



GRANT ALL ON TABLE "public"."reconciliation_records" TO "anon";
GRANT ALL ON TABLE "public"."reconciliation_records" TO "authenticated";
GRANT ALL ON TABLE "public"."reconciliation_records" TO "service_role";



GRANT ALL ON TABLE "public"."salary_history" TO "anon";
GRANT ALL ON TABLE "public"."salary_history" TO "authenticated";
GRANT ALL ON TABLE "public"."salary_history" TO "service_role";



GRANT ALL ON TABLE "public"."sales_daily_summary" TO "anon";
GRANT ALL ON TABLE "public"."sales_daily_summary" TO "authenticated";
GRANT ALL ON TABLE "public"."sales_daily_summary" TO "service_role";



GRANT ALL ON TABLE "public"."sales_items" TO "anon";
GRANT ALL ON TABLE "public"."sales_items" TO "authenticated";
GRANT ALL ON TABLE "public"."sales_items" TO "service_role";



GRANT ALL ON TABLE "public"."sales_returns" TO "anon";
GRANT ALL ON TABLE "public"."sales_returns" TO "authenticated";
GRANT ALL ON TABLE "public"."sales_returns" TO "service_role";



GRANT ALL ON SEQUENCE "public"."sales_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."sales_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."sales_seq" TO "service_role";



GRANT ALL ON TABLE "public"."sales_targets" TO "anon";
GRANT ALL ON TABLE "public"."sales_targets" TO "authenticated";
GRANT ALL ON TABLE "public"."sales_targets" TO "service_role";



GRANT ALL ON SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash" TO "anon";
GRANT ALL ON SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash" TO "service_role";



GRANT ALL ON SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash_16032026" TO "anon";
GRANT ALL ON SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash_16032026" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash_16032026" TO "service_role";



GRANT ALL ON SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash_17032026" TO "anon";
GRANT ALL ON SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash_17032026" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash_17032026" TO "service_role";



GRANT ALL ON SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash_18032026" TO "anon";
GRANT ALL ON SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash_18032026" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash_18032026" TO "service_role";



GRANT ALL ON SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash_19032026" TO "anon";
GRANT ALL ON SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash_19032026" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_cash_19032026" TO "service_role";



GRANT ALL ON SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_installment" TO "anon";
GRANT ALL ON SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_installment" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."seq_3db62bff_9a37_4d5f_9ff4_fd6a6454201a_installment" TO "service_role";



GRANT ALL ON SEQUENCE "public"."seq_e164947b_b8a2_4510_a86a_bd58ec3dabe3_cash" TO "anon";
GRANT ALL ON SEQUENCE "public"."seq_e164947b_b8a2_4510_a86a_bd58ec3dabe3_cash" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."seq_e164947b_b8a2_4510_a86a_bd58ec3dabe3_cash" TO "service_role";



GRANT ALL ON SEQUENCE "public"."seq_e164947b_b8a2_4510_a86a_bd58ec3dabe3_installment" TO "anon";
GRANT ALL ON SEQUENCE "public"."seq_e164947b_b8a2_4510_a86a_bd58ec3dabe3_installment" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."seq_e164947b_b8a2_4510_a86a_bd58ec3dabe3_installment" TO "service_role";



GRANT ALL ON TABLE "public"."stock_adjustments" TO "anon";
GRANT ALL ON TABLE "public"."stock_adjustments" TO "authenticated";
GRANT ALL ON TABLE "public"."stock_adjustments" TO "service_role";



GRANT ALL ON SEQUENCE "public"."stock_adjustments_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."stock_adjustments_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."stock_adjustments_seq" TO "service_role";



GRANT ALL ON TABLE "public"."stock_count_entries" TO "anon";
GRANT ALL ON TABLE "public"."stock_count_entries" TO "authenticated";
GRANT ALL ON TABLE "public"."stock_count_entries" TO "service_role";



GRANT ALL ON TABLE "public"."stock_count_sessions" TO "anon";
GRANT ALL ON TABLE "public"."stock_count_sessions" TO "authenticated";
GRANT ALL ON TABLE "public"."stock_count_sessions" TO "service_role";



GRANT ALL ON TABLE "public"."stock_notifications" TO "anon";
GRANT ALL ON TABLE "public"."stock_notifications" TO "authenticated";
GRANT ALL ON TABLE "public"."stock_notifications" TO "service_role";



GRANT ALL ON TABLE "public"."stock_shortage_deductions" TO "anon";
GRANT ALL ON TABLE "public"."stock_shortage_deductions" TO "authenticated";
GRANT ALL ON TABLE "public"."stock_shortage_deductions" TO "service_role";



GRANT ALL ON TABLE "public"."stock_transactions" TO "anon";
GRANT ALL ON TABLE "public"."stock_transactions" TO "authenticated";
GRANT ALL ON TABLE "public"."stock_transactions" TO "service_role";



GRANT ALL ON TABLE "public"."stock_transfer_items" TO "anon";
GRANT ALL ON TABLE "public"."stock_transfer_items" TO "authenticated";
GRANT ALL ON TABLE "public"."stock_transfer_items" TO "service_role";



GRANT ALL ON TABLE "public"."stock_transfers" TO "anon";
GRANT ALL ON TABLE "public"."stock_transfers" TO "authenticated";
GRANT ALL ON TABLE "public"."stock_transfers" TO "service_role";



GRANT ALL ON SEQUENCE "public"."stock_transfers_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."stock_transfers_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."stock_transfers_seq" TO "service_role";



GRANT ALL ON SEQUENCE "public"."store_cash_invoice_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."store_cash_invoice_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."store_cash_invoice_seq" TO "service_role";



GRANT ALL ON SEQUENCE "public"."store_invoice_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."store_invoice_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."store_invoice_seq" TO "service_role";



GRANT ALL ON SEQUENCE "public"."store_laybuy_invoice_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."store_laybuy_invoice_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."store_laybuy_invoice_seq" TO "service_role";



GRANT ALL ON TABLE "public"."store_types" TO "anon";
GRANT ALL ON TABLE "public"."store_types" TO "authenticated";
GRANT ALL ON TABLE "public"."store_types" TO "service_role";



GRANT ALL ON TABLE "public"."supplier_accounts" TO "anon";
GRANT ALL ON TABLE "public"."supplier_accounts" TO "authenticated";
GRANT ALL ON TABLE "public"."supplier_accounts" TO "service_role";



GRANT ALL ON TABLE "public"."supplier_invoices" TO "anon";
GRANT ALL ON TABLE "public"."supplier_invoices" TO "authenticated";
GRANT ALL ON TABLE "public"."supplier_invoices" TO "service_role";



GRANT ALL ON TABLE "public"."supplier_payments" TO "anon";
GRANT ALL ON TABLE "public"."supplier_payments" TO "authenticated";
GRANT ALL ON TABLE "public"."supplier_payments" TO "service_role";



GRANT ALL ON TABLE "public"."suppliers" TO "anon";
GRANT ALL ON TABLE "public"."suppliers" TO "authenticated";
GRANT ALL ON TABLE "public"."suppliers" TO "service_role";



GRANT ALL ON TABLE "public"."tasks" TO "anon";
GRANT ALL ON TABLE "public"."tasks" TO "authenticated";
GRANT ALL ON TABLE "public"."tasks" TO "service_role";



GRANT ALL ON TABLE "public"."tax_rates" TO "anon";
GRANT ALL ON TABLE "public"."tax_rates" TO "authenticated";
GRANT ALL ON TABLE "public"."tax_rates" TO "service_role";



GRANT ALL ON TABLE "public"."tax_transactions" TO "anon";
GRANT ALL ON TABLE "public"."tax_transactions" TO "authenticated";
GRANT ALL ON TABLE "public"."tax_transactions" TO "service_role";



GRANT ALL ON TABLE "public"."transaction_summary_view" TO "anon";
GRANT ALL ON TABLE "public"."transaction_summary_view" TO "authenticated";
GRANT ALL ON TABLE "public"."transaction_summary_view" TO "service_role";



GRANT ALL ON TABLE "public"."user_roles" TO "anon";
GRANT ALL ON TABLE "public"."user_roles" TO "authenticated";
GRANT ALL ON TABLE "public"."user_roles" TO "service_role";



GRANT ALL ON TABLE "public"."v_purchase_orders" TO "anon";
GRANT ALL ON TABLE "public"."v_purchase_orders" TO "authenticated";
GRANT ALL ON TABLE "public"."v_purchase_orders" TO "service_role";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";































