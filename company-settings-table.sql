-- Company Settings Table
-- Stores company information for invoices and receipts

CREATE TABLE IF NOT EXISTS company_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name VARCHAR(255) NOT NULL DEFAULT 'My Company',
  company_address TEXT,
  company_phone VARCHAR(50),
  company_email VARCHAR(255),
  company_tax_number VARCHAR(100),
  receipt_footer TEXT,
  default_print_format VARCHAR(20) DEFAULT 'normal', -- 'normal' or 'thermal'
  logo_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Insert default settings if not exists
INSERT INTO company_settings (company_name)
SELECT 'My Company'
WHERE NOT EXISTS (SELECT 1 FROM company_settings);

-- Enable RLS
ALTER TABLE company_settings ENABLE ROW LEVEL SECURITY;

-- RLS Policies - everyone can read, only authenticated can update
CREATE POLICY "Allow all to view company settings" ON company_settings
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Allow all to update company settings" ON company_settings
  FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Allow all to insert company settings" ON company_settings
  FOR INSERT TO authenticated WITH CHECK (true);

COMMENT ON TABLE company_settings IS 'Stores company information for invoices and receipts';
