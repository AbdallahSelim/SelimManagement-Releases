-- Create order_requests table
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

-- Create order_request_items table
CREATE TABLE IF NOT EXISTS order_request_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_request_id UUID REFERENCES order_requests(id) ON DELETE CASCADE,
  product_id UUID REFERENCES products(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_cost DECIMAL(10,2) DEFAULT 0
);

-- Enable RLS
ALTER TABLE order_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_request_items ENABLE ROW LEVEL SECURITY;

-- RLS Policies for order_requests
CREATE POLICY "Anyone can view order_requests" ON order_requests
  FOR SELECT USING (true);

CREATE POLICY "Anyone can insert order_requests" ON order_requests
  FOR INSERT WITH CHECK (true);

CREATE POLICY "Anyone can update order_requests" ON order_requests
  FOR UPDATE USING (true);

-- RLS Policies for order_request_items
CREATE POLICY "Anyone can view order_request_items" ON order_request_items
  FOR SELECT USING (true);

CREATE POLICY "Anyone can insert order_request_items" ON order_request_items
  FOR INSERT WITH CHECK (true);

CREATE POLICY "Anyone can update order_request_items" ON order_request_items
  FOR UPDATE USING (true);

CREATE POLICY "Anyone can delete order_request_items" ON order_request_items
  FOR DELETE USING (true);

-- Add indexes
CREATE INDEX IF NOT EXISTS idx_order_requests_store_id ON order_requests(store_id);
CREATE INDEX IF NOT EXISTS idx_order_requests_status ON order_requests(status);
CREATE INDEX IF NOT EXISTS idx_order_requests_requested_by ON order_requests(requested_by);
CREATE INDEX IF NOT EXISTS idx_order_request_items_order_request_id ON order_request_items(order_request_id);
CREATE INDEX IF NOT EXISTS idx_order_request_items_product_id ON order_request_items(product_id);

-- Comments
COMMENT ON TABLE order_requests IS 'Stock order requests from stores to admin';
COMMENT ON TABLE order_request_items IS 'Items in order requests';

-- Drop foreign key constraint if it exists (run separately if needed)
-- ALTER TABLE order_requests DROP CONSTRAINT IF EXISTS order_requests_requested_by_fkey;

-- Make requested_by nullable
ALTER TABLE order_requests ALTER COLUMN requested_by DROP NOT NULL;
