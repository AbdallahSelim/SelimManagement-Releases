-- =============================================
-- Stock Counting / Physical Inventory System
-- =============================================

-- =============================================
-- 1. Stock Count Sessions Table
-- =============================================
CREATE TABLE IF NOT EXISTS stock_count_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_number VARCHAR(50) UNIQUE NOT NULL,
    store_id UUID REFERENCES stores(id) ON DELETE RESTRICT,
    status VARCHAR(20) CHECK (status IN ('draft', 'in_progress', 'pending_approval', 'approved', 'rejected', 'completed')) DEFAULT 'draft',
    notes TEXT,
    counted_by UUID,
    counted_at TIMESTAMP WITH TIME ZONE,
    reviewed_by UUID,
    reviewed_at TIMESTAMP WITH TIME ZONE,
    rejection_reason TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- =============================================
-- 2. Stock Count Entries Table
-- =============================================
CREATE TABLE IF NOT EXISTS stock_count_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID REFERENCES stock_count_sessions(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id) ON DELETE CASCADE,
    system_quantity INTEGER NOT NULL DEFAULT 0,
    counted_quantity INTEGER,
    variance INTEGER,
    variance_reason TEXT,
    is_counted BOOLEAN DEFAULT FALSE,
    counted_notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(session_id, product_id)
);

-- =============================================
-- 3. Stock Count Variances View
-- =============================================
CREATE OR REPLACE VIEW stock_count_variance_report AS
SELECT 
    scs.session_number,
    scs.store_id,
    s.name_en as store_name,
    scs.status,
    scs.counted_at,
    scs.reviewed_at,
    sce.product_id,
    p.name as product_name,
    p.barcode,
    p.category,
    sce.system_quantity,
    sce.counted_quantity,
    sce.variance,
    sce.variance_reason,
    CASE 
        WHEN sce.variance > 0 THEN 'Surplus'
        WHEN sce.variance < 0 THEN 'Missing'
        ELSE 'Matched'
    END as variance_type
FROM stock_count_entries sce
JOIN stock_count_sessions scs ON scs.id = sce.session_id
JOIN products p ON p.id = sce.product_id
JOIN stores s ON s.id = scs.store_id
WHERE sce.is_counted = TRUE
ORDER BY scs.created_at DESC, ABS(sce.variance) DESC;

-- =============================================
-- Function: Generate Stock Count Session Number
-- =============================================
DROP FUNCTION IF EXISTS generate_stock_count_number();
CREATE OR REPLACE FUNCTION generate_stock_count_number()
RETURNS VARCHAR AS $$
DECLARE
    new_number VARCHAR;
    seq_num INTEGER;
BEGIN
    seq_num := nextval('stock_transfers_seq');
    new_number := 'SC-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || LPAD(seq_num::TEXT, 4, '0');
    RETURN new_number;
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- Function: Create Stock Count Session
-- =============================================
DROP FUNCTION IF EXISTS create_stock_count_session(UUID, TEXT, UUID);
CREATE OR REPLACE FUNCTION create_stock_count_session(
    p_store_id UUID,
    p_notes TEXT DEFAULT NULL,
    p_counted_by UUID DEFAULT NULL
)
RETURNS UUID AS $$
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
$$ LANGUAGE plpgsql;

-- =============================================
-- Function: Submit Stock Count for Approval
-- =============================================
DROP FUNCTION IF EXISTS submit_stock_count_for_review(UUID, UUID);
CREATE OR REPLACE FUNCTION submit_stock_count_for_review(
    p_session_id UUID,
    p_counted_by UUID DEFAULT NULL
)
RETURNS VOID AS $$
BEGIN
    UPDATE stock_count_sessions
    SET status = 'pending_approval',
        counted_at = NOW(),
        counted_by = p_counted_by,
        updated_at = NOW()
    WHERE id = p_session_id;
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- Function: Approve Stock Count (Applies adjustments)
-- =============================================
DROP FUNCTION IF EXISTS approve_stock_count(UUID, UUID);
CREATE OR REPLACE FUNCTION approve_stock_count(
    p_session_id UUID,
    p_approved_by UUID DEFAULT NULL
)
RETURNS VOID AS $$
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
$$ LANGUAGE plpgsql;

-- =============================================
-- Function: Reject Stock Count
-- =============================================
DROP FUNCTION IF EXISTS reject_stock_count(UUID, TEXT, UUID);
CREATE OR REPLACE FUNCTION reject_stock_count(
    p_session_id UUID,
    p_rejection_reason TEXT,
    p_rejected_by UUID DEFAULT NULL
)
RETURNS VOID AS $$
BEGIN
    UPDATE stock_count_sessions
    SET status = 'rejected',
        reviewed_by = p_rejected_by,
        reviewed_at = NOW(),
        rejection_reason = p_rejection_reason,
        updated_at = NOW()
    WHERE id = p_session_id;
END;
$$ LANGUAGE plpgsql;

-- =============================================
-- Function: Get Stock Count Summary
-- =============================================
DROP FUNCTION IF EXISTS get_stock_count_summary(UUID);
CREATE OR REPLACE FUNCTION get_stock_count_summary(p_session_id UUID)
RETURNS TABLE(
    total_products INTEGER,
    counted_products INTEGER,
    unmatched_products INTEGER,
    total_system_value DECIMAL,
    total_counted_value DECIMAL,
    total_variance INTEGER,
    missing_count INTEGER,
    surplus_count INTEGER,
    matched_count INTEGER
) AS $$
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
$$ LANGUAGE plpgsql;

-- =============================================
-- RLS Policies
-- =============================================
ALTER TABLE stock_count_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_count_entries ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if they exist
DROP POLICY IF EXISTS "stock_count_sessions_full_access" ON stock_count_sessions;
DROP POLICY IF EXISTS "stock_count_entries_full_access" ON stock_count_entries;

CREATE POLICY "stock_count_sessions_full_access" ON stock_count_sessions FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "stock_count_entries_full_access" ON stock_count_entries FOR ALL TO authenticated USING (true) WITH CHECK (true);

SELECT 'Stock counting system setup completed!' as status;
