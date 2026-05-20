-- =============================================
-- Fix Import Function for UUID columns
-- Run this in Supabase SQL Editor
-- =============================================

DROP FUNCTION IF EXISTS import_table_data(TEXT, JSONB, BOOLEAN);

CREATE OR REPLACE FUNCTION import_table_data(
    p_table_name TEXT,
    p_data JSONB,
    p_truncate BOOLEAN DEFAULT false
)
RETURNS JSONB AS $$
DECLARE
    result JSONB;
    row_count INTEGER := 0;
    row_data JSONB;
    col TEXT;
    columns TEXT := '';
    value_sql TEXT := '';
    col_type TEXT;
BEGIN
    -- Validate table exists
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

    -- Check if data is array
    IF jsonb_typeof(p_data) != 'array' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'Data must be a JSON array'
        );
    END IF;

    -- Truncate if requested
    IF p_truncate THEN
        EXECUTE format('TRUNCATE %I CASCADE', p_table_name);
    END IF;

    -- Process each row
    FOR row_data IN SELECT * FROM jsonb_array_elements(p_data)
    LOOP
        columns := '';
        value_sql := '';

        -- Build column list and values
        FOR col IN SELECT jsonb_object_keys(row_data)
        LOOP
            columns := columns || col || ',';

            -- Get column type from schema
            SELECT data_type INTO col_type
            FROM information_schema.columns
            WHERE table_name = p_table_name
            AND column_name = col
            AND table_schema = 'public'
            LIMIT 1;

            -- Handle NULL values
            IF jsonb_typeof(row_data->col) IS NULL OR jsonb_typeof(row_data->col)::text = 'null' THEN
                value_sql := value_sql || 'NULL,';

            -- Handle UUID types - remove any extra quotes
            ELSIF col_type = 'uuid' THEN
                -- Clean the UUID value: remove extra quotes if present
                value_sql := value_sql || format('%L', regexp_replace((row_data->col)::text, '^["'']|["'']$', '', 'g')) || ',';

            -- Handle BOOLEAN types
            ELSIF col_type = 'boolean' THEN
                IF (row_data->col)::boolean THEN
                    value_sql := value_sql || 'true,';
                ELSE
                    value_sql := value_sql || 'false,';
                END IF;

            -- Handle INTEGER types
            ELSIF col_type = 'integer' OR col_type = 'bigint' OR col_type = 'smallint' THEN
                value_sql := value_sql || COALESCE((row_data->col)::text, 'NULL') || ',';

            -- Handle NUMERIC/DECIMAL types
            ELSIF col_type = 'numeric' OR col_type = 'decimal' OR col_type = 'real' OR col_type = 'double precision' THEN
                value_sql := value_sql || COALESCE((row_data->col)::text, 'NULL') || ',';

            -- Handle JSON/JSONB types
            ELSIF col_type = 'json' OR col_type = 'jsonb' THEN
                value_sql := value_sql || format('%L', row_data->col) || ',';

            -- Handle ARRAY types
            ELSIF col_type = 'array' THEN
                value_sql := value_sql || format('%L', (row_data->col)::text) || ',';

            -- Handle all other types (VARCHAR, TEXT, DATE, TIMESTAMP, etc.)
            ELSE
                value_sql := value_sql || format('%L', row_data->col) || ',';
            END IF;
        END LOOP;

        -- Remove trailing comma
        IF length(columns) > 0 THEN
            columns := RTRIM(columns, ',');
            value_sql := RTRIM(value_sql, ',');

            -- Insert row
            EXECUTE format('INSERT INTO %I (%s) VALUES (%s)', p_table_name, columns, value_sql);
            row_count := row_count + 1;
        END IF;
    END LOOP;

    result := jsonb_build_object(
        'success', true,
        'table_name', p_table_name,
        'rows_imported', row_count,
        'imported_at', NOW()::text
    );

    RETURN result;
EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object(
        'success', false,
        'error', 'Import failed: ' || SQLERRM
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION import_table_data TO authenticated;
GRANT EXECUTE ON FUNCTION import_table_data TO anon;
GRANT EXECUTE ON FUNCTION import_table_data TO service_role;

NOTIFY pgrst, 'reload schema';

SELECT 'Import function fixed for UUID columns!' as status;