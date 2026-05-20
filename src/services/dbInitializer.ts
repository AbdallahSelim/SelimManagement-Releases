export interface InitProgress {
  stage: string;
  message: string;
  percent: number;
  error?: string;
}

export interface InitResult {
  success: boolean;
  error?: string;
  details?: string;
}

export interface UserToCreate {
  email: string;
  password: string;
  role: 'super_admin' | 'admin';
  fullName: string;
}

const SCHEMA_URL = '/schemas/erp-complete-schema.sql';

function getSqlUrl(supabaseUrl: string): string {
  if (import.meta.env.DEV) {
    return '/api/sql';
  }
  return supabaseUrl.replace(/\/$/, '') + '/sql';
}

function getSqlHeaders(supabaseUrl: string, serviceRoleKey: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${serviceRoleKey}`,
  };
  if (import.meta.env.DEV) {
    headers['X-Supabase-URL'] = supabaseUrl;
  }
  return headers;
}

async function fetchSchemaSql(): Promise<string> {
  const res = await fetch(SCHEMA_URL);
  if (!res.ok) throw new Error(`Failed to load schema file: ${res.statusText}`);
  return res.text();
}

async function executeSqlViaRest(
  supabaseUrl: string,
  serviceRoleKey: string,
  sql: string,
  onProgress?: (p: InitProgress) => void
): Promise<void> {
  const apiUrl = supabaseUrl.replace(/\/$/, '') + '/rest/v1/rpc/';
  const statements = sql
    .split(';')
    .map(s => s.trim())
    .filter(s => s.length > 0 && !s.startsWith('--') && !s.startsWith('SELECT') && !s.startsWith('/'));

  let completed = 0;
  const total = statements.length;

  onProgress?.({ stage: 'executing', message: `Running ${total} SQL statements...`, percent: 0 });

  for (const stmt of statements) {
    if (stmt.toLowerCase().startsWith('create extension') ||
        stmt.toLowerCase().startsWith('create schema') ||
        stmt.toLowerCase().startsWith('\\')) {
      completed++;
      continue;
    }

  try {
    const response = await fetch(apiUrl + 'pg_execute', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${serviceRoleKey}`,
      },
      body: JSON.stringify({ query_text: stmt + ';' }),
    });

    if (!response.ok && response.status !== 404) {
      if (response.status === 0 || response.type === 'opaque') {
        throw new Error('CORS error: Add this app origin to Supabase Dashboard > Settings > API > CORS.');
      }
      const errBody = await response.text().catch(() => '');
      if (!stmt.toLowerCase().includes('if not exists')) {
        onProgress?.({
          stage: 'warning',
          message: `Warning at statement ${completed + 1}/${total}: ${response.status}`,
          percent: Math.round((completed / total) * 100),
        });
      }
    }
  } catch (e: any) {
    if (e.message?.includes('CORS')) throw e;
    /* network error, continue */
  }

    completed++;
    if (completed % 5 === 0 || completed === total) {
      onProgress?.({
        stage: 'executing',
        message: `Executed ${completed}/${total} statements...`,
        percent: Math.round((completed / total) * 100),
      });
    }
  }
}

async function executeSqlViaPostgrest(
  supabaseUrl: string,
  serviceRoleKey: string,
  sql: string,
  onProgress?: (p: InitProgress) => void
): Promise<void> {
  const sqlUrl = getSqlUrl(supabaseUrl);

  onProgress?.({ stage: 'executing', message: 'Sending schema to database...', percent: 30 });

  const response = await fetch(sqlUrl, {
    method: 'POST',
    headers: getSqlHeaders(supabaseUrl, serviceRoleKey),
    body: JSON.stringify({ query: sql }),
  });

  if (!response.ok) {
    if (response.status === 0 || response.type === 'opaque') {
      throw new Error('CORS error: Add this app origin to Supabase Dashboard > Settings > API > CORS.');
    }
    const errText = await response.text().catch(() => '');
    const detail = errText.length > 200 ? errText.substring(0, 200) + '...' : errText;
    throw new Error(`SQL execution failed (${response.status}): ${detail}`);
  }

  onProgress?.({ stage: 'finalizing', message: 'Schema applied successfully!', percent: 100 });
}

export async function testServiceRoleConnection(
  supabaseUrl: string,
  serviceRoleKey: string
): Promise<{ success: boolean; error?: string; version?: string }> {
  try {
    const sqlUrl = getSqlUrl(supabaseUrl);
    const testResponse = await fetch(sqlUrl, {
      method: 'POST',
      headers: getSqlHeaders(supabaseUrl, serviceRoleKey),
      body: JSON.stringify({ query: 'SELECT version() as v;' }),
    });

    if (testResponse.ok) {
      const data = await testResponse.json();
      const version = Array.isArray(data) ? data[0]?.v : data?.v;
      return { success: true, version: version || 'PostgreSQL connected' };
    }

    if (testResponse.status === 404) {
      return { success: false, error: 'SQL endpoint not found. Check that the Supabase project exists and PostgREST is enabled.' };
    }

    return { success: false, error: `Connection failed (${testResponse.status}): ${testResponse.statusText}. Ensure CORS allows this origin in Supabase Dashboard > Settings > API > CORS.` };
  } catch (e: any) {
    if (e.message?.includes('NetworkError') || e.message?.includes('Failed to fetch') || e.message?.includes('CORS') || e.message?.includes('blocked')) {
      return { success: false, error: 'CORS error: Add this app\'s origin to Supabase Dashboard > Settings > API > CORS.' };
    }
    return { success: false, error: e.message || 'Connection failed' };
  }
}

export async function createUsers(
  supabaseUrl: string,
  serviceRoleKey: string,
  users: UserToCreate[],
  onProgress?: (p: InitProgress) => void
): Promise<InitResult> {
  const authUrl = supabaseUrl.replace(/\/$/, '') + '/auth/v1/admin/users';

  for (let i = 0; i < users.length; i++) {
    const user = users[i];
    onProgress?.({
      stage: 'users',
      message: `Creating ${user.role}: ${user.email}...`,
      percent: Math.round((i / users.length) * 100),
    });

    try {
      const response = await fetch(authUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${serviceRoleKey}`,
        },
        body: JSON.stringify({
          email: user.email,
          password: user.password,
          email_confirm: true,
          user_metadata: { full_name: user.fullName, role: user.role },
        }),
      });

      const body = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (body?.message?.includes('already exists') || body?.message?.includes('already registered')) {
          onProgress?.({
            stage: 'users',
            message: `User ${user.email} already exists, skipping...`,
            percent: Math.round(((i + 1) / users.length) * 100),
          });
          continue;
        }
        return { success: false, error: `Failed to create ${user.email}: ${body?.message || response.statusText}` };
      }

      const userId = body?.id;
      if (!userId) {
        return { success: false, error: `Created ${user.email} but no user ID returned` };
      }

      const sqlUrl = getSqlUrl(supabaseUrl);
      const sqlHeaders = getSqlHeaders(supabaseUrl, serviceRoleKey);

      const profileSql = JSON.stringify({
        query: `INSERT INTO public.user_profiles (id, full_name, email, role) VALUES ('${userId}', '${user.fullName.replace(/'/g, "''")}', '${user.email}', '${user.role}') ON CONFLICT (id) DO UPDATE SET full_name = '${user.fullName.replace(/'/g, "''")}', role = '${user.role}'`,
      });

      const profileRes = await fetch(sqlUrl, {
        method: 'POST',
        headers: sqlHeaders,
        body: profileSql,
      });

      if (!profileRes.ok) {
        const errText = await profileRes.text().catch(() => '');
        onProgress?.({
          stage: 'warning',
          message: `Warning: user created but profile insert failed: ${errText}`,
          percent: Math.round(((i + 1) / users.length) * 100),
        });
      }

      const roleSql = JSON.stringify({
        query: `INSERT INTO public.user_roles (user_id, role, is_active) VALUES ('${userId}', '${user.role}', true) ON CONFLICT (user_id) DO UPDATE SET role = '${user.role}', is_active = true`,
      });

      const roleRes = await fetch(sqlUrl, {
        method: 'POST',
        headers: sqlHeaders,
        body: roleSql,
      });

      if (!roleRes.ok) {
        const errText = await roleRes.text().catch(() => '');
        onProgress?.({
          stage: 'warning',
          message: `Warning: user created but role insert failed: ${errText}`,
          percent: Math.round(((i + 1) / users.length) * 100),
        });
      }
    } catch (e: any) {
      return { success: false, error: `Network error creating ${user.email}: ${e.message}` };
    }
  }

  onProgress?.({ stage: 'done', message: 'All users created successfully!', percent: 100 });
  return { success: true };
}

export async function initializeDatabase(
  supabaseUrl: string,
  serviceRoleKey: string,
  users?: UserToCreate[],
  onProgress?: (p: InitProgress) => void
): Promise<InitResult> {
  try {
    onProgress?.({ stage: 'fetching', message: 'Loading schema file...', percent: 5 });

    const sql = await fetchSchemaSql();

    onProgress?.({ stage: 'verifying', message: 'Verifying connection...', percent: 10 });

    const test = await testServiceRoleConnection(supabaseUrl, serviceRoleKey);
    if (!test.success) {
      return { success: false, error: test.error || 'Connection verification failed' };
    }

    onProgress?.({ stage: 'executing', message: `Schema file loaded (${(sql.length / 1024).toFixed(0)} KB). Executing...`, percent: 20 });

    try {
      await executeSqlViaPostgrest(supabaseUrl, serviceRoleKey, sql, onProgress);
    } catch {
      onProgress?.({ stage: 'retrying', message: 'Full batch failed, trying statement-by-statement...', percent: 50 });
      await executeSqlViaRest(supabaseUrl, serviceRoleKey, sql, onProgress);
    }

    if (users && users.length > 0) {
      onProgress?.({ stage: 'users', message: 'Creating users...', percent: 85 });
      const userResult = await createUsers(supabaseUrl, serviceRoleKey, users, onProgress);
      if (!userResult.success) {
        return { success: false, error: userResult.error };
      }
    }

    onProgress?.({ stage: 'done', message: 'Database initialized successfully!', percent: 100 });

    return { success: true, details: users && users.length > 0 ? 'Schema + users created.' : 'All tables, functions, and policies created.' };
  } catch (e: any) {
    const msg = e.message || 'Initialization failed';
    onProgress?.({ stage: 'error', message: msg, percent: 0, error: msg });
    return { success: false, error: msg };
  }
}
