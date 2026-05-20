-- =============================================
-- Part 1: Order Requests Table Fix
-- Run this first
-- =============================================

DROP TABLE IF EXISTS order_request_items CASCADE;
DROP TABLE IF EXISTS order_requests CASCADE;

CREATE TABLE IF NOT EXISTS order_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_number VARCHAR(50) UNIQUE NOT NULL,
    store_id UUID REFERENCES stores(id) ON DELETE CASCADE,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    notes TEXT,
    requested_by UUID,
    approved_by UUID REFERENCES auth.users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    approved_at TIMESTAMP WITH TIME ZONE
);

CREATE TABLE IF NOT EXISTS order_request_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_request_id UUID REFERENCES order_requests(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id) ON DELETE CASCADE,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_cost DECIMAL(10,2) DEFAULT 0
);

ALTER TABLE order_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_request_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Order requests view policy" ON order_requests;
DROP POLICY IF EXISTS "Order requests insert policy" ON order_requests;
DROP POLICY IF EXISTS "Order requests update policy" ON order_requests;

CREATE POLICY "Order requests view policy" ON order_requests
    FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Order requests insert policy" ON order_requests
    FOR INSERT WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Order requests update policy" ON order_requests
    FOR UPDATE USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Order request items view policy" ON order_request_items;
DROP POLICY IF EXISTS "Order request items insert policy" ON order_request_items;
DROP POLICY IF EXISTS "Order request items update policy" ON order_request_items;
DROP POLICY IF EXISTS "Order request items delete policy" ON order_request_items;

CREATE POLICY "Order request items view policy" ON order_request_items
    FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Order request items insert policy" ON order_request_items
    FOR INSERT WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Order request items update policy" ON order_request_items
    FOR UPDATE USING (auth.role() = 'authenticated');

CREATE POLICY "Order request items delete policy" ON order_request_items
    FOR DELETE USING (auth.role() = 'authenticated');

DROP INDEX IF EXISTS idx_order_requests_store_id;
DROP INDEX IF EXISTS idx_order_requests_status;
DROP INDEX IF EXISTS idx_order_requests_requested_by;
DROP INDEX IF EXISTS idx_order_request_items_order_request_id;
DROP INDEX IF EXISTS idx_order_request_items_product_id;

CREATE INDEX idx_order_requests_store_id ON order_requests(store_id);
CREATE INDEX idx_order_requests_status ON order_requests(status);
CREATE INDEX idx_order_requests_requested_by ON order_requests(requested_by);
CREATE INDEX idx_order_request_items_order_request_id ON order_request_items(order_request_id);
CREATE INDEX idx_order_request_items_product_id ON order_request_items(product_id);

SELECT 'Part 1 complete: Order Requests table created' as status;