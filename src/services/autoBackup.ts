import { createDatabaseBackup } from '../hooks/useDatabaseManagement';

export interface BackupSchedule {
  enabled: boolean;
  frequency: 'daily' | 'weekly' | 'monthly';
  time: string;
  email: string;
  lastBackup: string | null;
}

const DEFAULT_SCHEDULE: BackupSchedule = {
  enabled: false,
  frequency: 'daily',
  time: '02:00',
  email: '',
  lastBackup: null,
};

const SCHEDULE_KEY = 'erp_backup_schedule';
const EMAIL_KEY = 'erp_backup_email';

let backupTimer: ReturnType<typeof setInterval> | null = null;

function getLocal(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

function setLocal(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* noop */ }
}

export async function getBackupSchedule(): Promise<BackupSchedule> {
  try {
    const raw = getLocal(SCHEDULE_KEY);
    if (raw) return { ...DEFAULT_SCHEDULE, ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return DEFAULT_SCHEDULE;
}

export async function saveBackupSchedule(schedule: BackupSchedule) {
  setLocal(SCHEDULE_KEY, JSON.stringify(schedule));
}

export async function getBackupEmail(): Promise<string> {
  return getLocal(EMAIL_KEY) || '';
}

export async function saveBackupEmail(email: string) {
  setLocal(EMAIL_KEY, email);
}

export async function runScheduledBackup(): Promise<boolean> {
  try {
    const backup = await createDatabaseBackup();
    if (backup.success) {
      const schedule = await getBackupSchedule();
      const email = schedule.email || await getBackupEmail();

      if (email) {
        const subject = encodeURIComponent(`Auto Backup - ${new Date().toLocaleDateString()}`);
        const body = encodeURIComponent(
          `Automatic database backup completed.\n\nDate: ${new Date().toLocaleString()}\nStatus: Success\n\nPlease download the backup from the system and attach it to this email.`
        );
        window.open(`mailto:${email}?subject=${subject}&body=${body}`, '_blank');
      }

      schedule.lastBackup = new Date().toISOString();
      await saveBackupSchedule(schedule);
      return true;
    }
    return false;
  } catch (err) {
    console.error('Auto backup failed:', err);
    return false;
  }
}

export function startBackupScheduler(schedule: BackupSchedule) {
  stopBackupScheduler();
  if (!schedule.enabled) return;

  const checkInterval = 60000;
  backupTimer = setInterval(async () => {
    const now = new Date();
    const [hours, minutes] = schedule.time.split(':').map(Number);
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    const targetMinutes = hours * 60 + minutes;

    if (currentMinutes === targetMinutes) {
      const lastRun = schedule.lastBackup ? new Date(schedule.lastBackup) : null;
      const shouldRun =
        !lastRun ||
        schedule.frequency === 'daily' ||
        (schedule.frequency === 'weekly' && (now.getTime() - lastRun.getTime() >= 7 * 24 * 60 * 60 * 1000)) ||
        (schedule.frequency === 'monthly' && (now.getTime() - lastRun.getTime() >= 30 * 24 * 60 * 60 * 1000));

      if (shouldRun) {
        await runScheduledBackup();
        const updatedSchedule = await getBackupSchedule();
        Object.assign(schedule, updatedSchedule);
      }
    }
  }, checkInterval);
}

export function stopBackupScheduler() {
  if (backupTimer) {
    clearInterval(backupTimer);
    backupTimer = null;
  }
}
