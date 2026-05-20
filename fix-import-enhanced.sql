-- =============================================
-- Enhanced Import Function with UUID Validation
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
    skipped_count INTEGER := 0;
    row_data JSONB;
    col TEXT;
    columns TEXT := '';
    value_sql TEXT := '';
    col_type TEXT;
    clean_value TEXT;
    is_valid_uuid BOOLEAN;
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

            -- Handle UUID types with validation
            ELSIF col_type = 'uuid' THEN
                clean_value := regexp_replace(trim(both '"' from (row_data->col)::text), '''', '', 'g');

                -- Validate UUID format
                is_valid_uuid := (
                    clean_value ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                    OR clean_value ~ '^[0-9a-f]{8}[0-9a-f]{4}[0-9a-f]{4}[0-9a-f]{4}[0-9a-f]{12}$'
                );

                IF is_valid_uuid THEN
                    -- Convert to lowercase for consistency
                    value_sql := value_sql || format('%L', lower(clean_value)) || ',';
                ELSE
                    -- Invalid UUID - set to NULL or skip
                    value_sql := value_sql || 'NULL,';
                    skipped_count := skipped_count + 1;
                END IF;

            -- Handle BOOLEAN types
            ELSIF col_type = 'boolean' THEN
                IF lower(trim(both '"' from (row_data->col)::text)) IN ('true', '1', 'yes', 'on') THEN
                    value_sql := value_sql || 'true,';
                ELSIF lower(trim(both '"' from (row_data->col)::text)) IN ('false', '0', 'no', 'off') THEN
                    value_sql := value_sql || 'false,';
                ELSE
                    value_sql := value_sql || 'NULL,';
                END IF;

            -- Handle INTEGER types
            ELSIF col_type = 'integer' OR col_type = 'bigint' OR col_type = 'smallint' THEN
                clean_value := regexp_replace(trim(both '"' from (row_data->col)::text), '[^0-9-]', '', 'g');
                IF clean_value ~ '^-?[0-9]+$' THEN
                    value_sql := value_sql || clean_value || ',';
                ELSE
                    value_sql := value_sql || 'NULL,';
                END IF;

            -- Handle NUMERIC/DECIMAL types
            ELSIF col_type = 'numeric' OR col_type = 'decimal' OR col_type = 'real' OR col_type = 'double precision' THEN
                clean_value := regexp_replace(trim(both '"' from (row_data->col)::text), '[^0-9.-]', '', 'g');
                IF clean_value ~ '^-?[0-9]*\.?[0-9]+$' THEN
                    value_sql := value_sql || clean_value || ',';
                ELSE
                    value_sql := value_sql || 'NULL,';
                END IF;

            -- Handle JSON/JSONB types
            ELSIF col_type = 'json' OR col_type = 'jsonb' THEN
                value_sql := value_sql || format('%L', row_data->col) || ',';

            -- Handle DATE types - convert common formats
            ELSIF col_type = 'date' OR col_type = 'timestamp' OR col_type = 'timestamp without time zone' OR col_type = 'timestamp with time zone' THEN
                clean_value := trim(both '"' from (row_data->col)::text);
                -- Try to parse as date
                BEGIN
                    IF clean_value ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN
                        value_sql := value_sql || format('%L', clean_value) || ',';
                    ELSE
                        -- Try to cast directly
                        value_sql := value_sql || format('%L', clean_value::date) || ',';
                    END IF;
                EXCEPTION WHEN OTHERS THEN
                    value_sql := value_sql || 'NULL,';
                END;

            -- Handle all other types (VARCHAR, TEXT, etc.)
            ELSE
                clean_value := trim(both '"' from (row_data->col)::text);
                value_sql := value_sql || format('%L', clean_value) || ',';
            END IF;
        END LOOP;

        -- Remove trailing comma
        IF length(columns) > 0 THEN
            columns := RTRIM(columns, ',');
            value_sql := RTRIM(value_sql, ',');

            -- Insert row
            BEGIN
                EXECUTE format('INSERT INTO %I (%s) VALUES (%s)', p_table_name, columns, value_sql);
                row_count := row_count + 1;
            EXCEPTION WHEN OTHERS THEN
                -- Skip problematic rows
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
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION import_table_data TO authenticated;
GRANT EXECUTE ON FUNCTION import_table_data TO anon;
GRANT EXECUTE ON FUNCTION import_table_data TO service_role;

NOTIFY pgrst, 'reload schema';

SELECT 'Enhanced import function installed!' as status;