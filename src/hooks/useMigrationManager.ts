import { supabase } from '../supabaseClient';

export interface Migration {
  id?: number;
  version: string;
  name: string;
  description?: string;
  dependencies?: string[];
  created_at?: string;
}

export interface MigrationRecord {
  id?: number;
  migration_name: string;
  migration_version: string;
  applied_at: string;
  checksum: string;
  status: 'applied' | 'rolled_back' | 'failed';
}

export interface SchemaVersion {
  major: number;
  minor: number;
  patch: number;
  version: string;
  last_migration: string | null;
  pending_migrations: number;
}

export interface MigrationResult {
  success: boolean;
  applied_count: number;
  results: Array<{
    name: string;
    version?: string;
    success: boolean;
    error?: string;
  }>;
  current_version: SchemaVersion;
  message: string;
}

export interface MigrationStatus {
  applied: number;
  pending: number;
  rolled_back: number;
  current_version: SchemaVersion;
}

class MigrationManager {
  private migrationFiles: Record<string, string> = {
    '00_framework': `
      -- Framework is initialized via master_runner
    `,
    '001_initial_schema': `
      -- Base tables created in 001_initial_schema.sql
    `,
    '002_accounting_system': `
      -- Accounting tables created in 002_accounting_system.sql
    `,
    '003_purchase_system': `
      -- Purchase system tables created in 003_purchase_system.sql
    `,
    '004_employee_tracking': `
      -- Employee tracking tables created in 004_employee_tracking.sql
    `,
    '005_settings_and_policies': `
      -- Settings and policies created in 005_settings_and_policies.sql
    `,
  };

  async initialize(): Promise<void> {
    try {
      const { error } = await supabase.rpc('run_all_migrations');
      if (error) throw error;
      console.log('Migrations initialized successfully');
    } catch (err) {
      if ((err as any)?.code !== 'PGRST202') console.error('Failed to initialize migrations:', err);
      throw err;
    }
  }

  async getCurrentVersion(): Promise<SchemaVersion | null> {
    try {
      const { data, error } = await supabase.rpc('get_current_schema_version');
      if (error) throw error;
      return data as SchemaVersion;
    } catch (err) {
      if ((err as any)?.code !== 'PGRST202') console.error('Failed to get schema version:', err);
      return null;
    }
  }

  async getMigrationStatus(): Promise<MigrationStatus | null> {
    try {
      const { data, error } = await supabase.rpc('get_migration_status');
      if (error) throw error;
      return data as MigrationStatus;
    } catch (err: any) {
      if (err?.code !== 'PGRST116' && err?.code !== 'PGRST202' && err?.status !== 404) console.error('Failed to get migration status:', err);
      return null;
    }
  }

  async getDetailedStatus(): Promise<{
    applied: MigrationRecord[];
    pending: Migration[];
    rolled_back: MigrationRecord[];
  } | null> {
    try {
      const { data, error } = await supabase.rpc('get_detailed_migration_status');
      if (error) throw error;
      return data;
    } catch (err) {
      if ((err as any)?.code !== 'PGRST202') console.error('Failed to get detailed migration status:', err);
      return null;
    }
  }

  async runPendingMigrations(): Promise<MigrationResult> {
    try {
      const { data, error } = await supabase.rpc('run_all_migrations');
      if (error) throw error;
      return data as MigrationResult;
    } catch (err: any) {
      if ((err as any)?.code !== 'PGRST202') console.error('Failed to run migrations:', err);
      return {
        success: false,
        applied_count: 0,
        results: [],
        current_version: { major: 0, minor: 0, patch: 0, version: '0.0.0', last_migration: null, pending_migrations: 0 },
        message: err.message || 'Migration failed'
      };
    }
  }

  async recordMigration(
    migrationName: string,
    version: string,
    checksum: string
  ): Promise<boolean> {
    try {
      const { error } = await supabase.rpc('record_migration', {
        p_migration_name: migrationName,
        p_version: version,
        p_checksum: checksum
      });
      if (error) throw error;
      return true;
    } catch (err) {
      if ((err as any)?.code !== 'PGRST202') console.error('Failed to record migration:', err);
      return false;
    }
  }

  async isMigrationApplied(migrationName: string): Promise<boolean> {
    try {
      const { data, error } = await supabase.rpc('is_migration_applied', {
        p_migration_name: migrationName
      });
      if (error) throw error;
      return data || false;
    } catch (err) {
      if ((err as any)?.code !== 'PGRST202') console.error('Failed to check migration:', err);
      return false;
    }
  }

  async getMigrationHistory(): Promise<MigrationRecord[]> {
    try {
      const { data, error } = await supabase.rpc('get_migration_history');
      if (error) throw error;
      return data || [];
    } catch (err) {
      if ((err as any)?.code !== 'PGRST202') console.error('Failed to get migration history:', err);
      return [];
    }
  }

  async resetForDevelopment(): Promise<boolean> {
    try {
      const { error } = await supabase.rpc('reset_migrations_for_development');
      if (error) throw error;
      return true;
    } catch (err) {
      if ((err as any)?.code !== 'PGRST202') console.error('Failed to reset migrations:', err);
      return false;
    }
  }

  getMigrationList(): Migration[] {
    return Object.entries(this.migrationFiles).map(([name, _]) => {
      const parts = name.split('_');
      const version = parts[0];
      const migrationName = name;
      return {
        name: migrationName,
        version: version,
        description: this.getMigrationDescription(migrationName)
      };
    });
  }

  private getMigrationDescription(name: string): string {
    const descriptions: Record<string, string> = {
      '00_framework': 'Migration framework initialization',
      '001_initial_schema': 'Create all base tables for ERP system',
      '002_accounting_system': 'Add accounting and financial tables',
      '003_purchase_system': 'Add purchase orders and supplier management',
      '004_employee_tracking': 'Add employee tracking and cash handovers',
      '005_settings_and_policies': 'Add company settings and RLS policies',
    };
    return descriptions[name] || 'Migration';
  }

  async forceRecreateTables(): Promise<boolean> {
    try {
      const tables = [
        'schema_migrations',
        'migrations_registry',
        'schema_version',
      ];

      for (const table of tables) {
        const { error } = await supabase.from(table).delete().neq('id', '00000000-0000-0000-0000-000000000000');
        if (error && error.code !== 'PGRST116') {
          console.error(`Error clearing ${table}:`, error);
        }
      }

      console.log('Migration tables cleared. Re-run master_runner to reinitialize.');
      return true;
    } catch (err) {
      console.error('Failed to reset migration tables:', err);
      return false;
    }
  }
}

export const migrationManager = new MigrationManager();
export default migrationManager;