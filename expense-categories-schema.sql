CREATE TABLE IF NOT EXISTS expense_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL UNIQUE,
    description TEXT,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Basic Default Options
INSERT INTO expense_categories (name, description) VALUES 
    ('Rent', 'Monthly shop rental'),
    ('Utilities', 'Electricity, Water, Internet, etc.'),
    ('Salaries', 'Employee salaries and wages'),
    ('Marketing', 'Advertising and promotions'),
    ('Maintenance', 'Shop repairs and upkeep'),
    ('Supplies', 'Office and cleaning supplies'),
    ('Logistics', 'Shipping and transportation'),
    ('Other', 'Miscellaneous expenses')
ON CONFLICT (name) DO NOTHING;

ALTER TABLE expense_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "expense_categories_select" ON expense_categories FOR SELECT TO authenticated USING (true);
CREATE POLICY "expense_categories_insert" ON expense_categories FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "expense_categories_update" ON expense_categories FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "expense_categories_delete" ON expense_categories FOR DELETE TO authenticated USING (true);
