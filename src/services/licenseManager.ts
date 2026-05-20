import { supabase, getStoredConfig, storeConfig } from '../supabaseClient';
import { licenseSupabase } from '../supabaseLicenseClient';
import { db } from '../db/database';
import { networkStatus } from './networkStatus';

const LICENSE_STORAGE_KEY = 'erp_license_data';
const GRACE_DAYS = 7;
const VALIDATION_INTERVAL = 24 * 60 * 60 * 1000;

export interface LicenseData {
  license_key: string;
  customer_name: string;
  device_fingerprint: string;
  device_id: string;
  activated_at: string;
  last_validated_at: string;
  expiry_date: string | null;
  grace_period_start: string | null;
  offline_grace_days: number;
  is_revoked: boolean;
  is_setup_mode?: boolean;
}

export interface LicenseStatus {
  isValid: boolean;
  reason?: string;
  message?: string;
  licenseData?: LicenseData;
  graceRemaining?: number;
}

let cachedLicense: LicenseData | null = null;
let validationTimer: ReturnType<typeof setInterval> | null = null;
let statusListeners: Array<(status: LicenseStatus) => void> = [];

function decodeHex(input: string): string {
  try {
    let output = '';
    for (let i = 0; i < input.length; i += 2) {
      output += String.fromCharCode(parseInt(input.substring(i, i + 2), 16));
    }
    return output;
  } catch {
    return '';
  }
}

function encodeHex(input: string): string {
  return Array.from(input).map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
}

function getStoredLicense(): LicenseData | null {
  try {
    const raw = localStorage.getItem(LICENSE_STORAGE_KEY);
    if (!raw) return null;
    const decoded = decodeHex(raw);
    const parsed = JSON.parse(decoded);
    if (parsed && parsed.license_key && parsed.device_fingerprint) {
      return parsed as LicenseData;
    }
    return null;
  } catch {
    return null;
  }
}

function storeLicense(data: LicenseData): void {
  try {
    const encoded = encodeHex(JSON.stringify(data));
    localStorage.setItem(LICENSE_STORAGE_KEY, encoded);
    cachedLicense = data;
  } catch {
    /* noop */
  }
}

function clearStoredLicense(): void {
  try {
    localStorage.removeItem(LICENSE_STORAGE_KEY);
    cachedLicense = null;
  } catch {
    /* noop */
  }
}

async function getBrowserFingerprint(): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = 200;
  canvas.height = 50;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.textBaseline = 'top';
    ctx.font = '14px Arial';
    ctx.fillStyle = '#f60';
    ctx.fillRect(125, 1, 62, 20);
    ctx.fillStyle = '#069';
    ctx.fillText('ERP', 2, 15);
    ctx.fillStyle = 'rgba(102, 204, 0, 0.7)';
    ctx.fillText('System', 4, 17);
  }
  const canvasData = canvas.toDataURL();

  const components = [
    navigator.userAgent,
    navigator.language,
    navigator.platform,
    canvasData,
    screen.colorDepth,
    screen.width + 'x' + screen.height,
    navigator.hardwareConcurrency || 'unknown',
    navigator.deviceMemory || 'unknown',
    new Date().getTimezoneOffset().toString(),
  ];

  const platform = (navigator as any).platform || 'unknown';
  components.push(platform);

  const hashInput = components.join('|||');
  const encoder = new TextEncoder();
  const data = encoder.encode(hashInput);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

async function getElectronFingerprint(): Promise<string | null> {
  try {
    if (window.electronAPI && typeof (window.electronAPI as any).getDeviceFingerprint === 'function') {
      return await (window.electronAPI as any).getDeviceFingerprint();
    }
    return null;
  } catch {
    return null;
  }
}

export async function getDeviceFingerprint(): Promise<string> {
  const electronFp = await getElectronFingerprint();
  if (electronFp) return electronFp;
  return getBrowserFingerprint();
}

function getPlatform(): string {
  try {
    const ua = navigator.userAgent;
    if (/electron/i.test(ua)) return 'electron';
    if (/android/i.test(ua)) return 'android';
    if (/iphone|ipad|ipod/i.test(ua)) return 'ios';
    return 'browser';
  } catch {
    return 'unknown';
  }
}

async function callActivateDevice(
  licenseKey: string,
  fingerprint: string,
  deviceName: string,
  platform: string
): Promise<{ success: boolean; error?: string; data?: any }> {
  try {
    const { data, error } = await licenseSupabase.rpc('activate_device', {
      p_license_key: licenseKey,
      p_device_fingerprint: fingerprint,
      p_device_name: deviceName,
      p_platform: platform,
    });
    if (error) return { success: false, error: error.message };
    return { success: data?.success ?? false, error: data?.error, data };
  } catch (e: any) {
    return { success: false, error: e.message || 'Network error during activation' };
  }
}

async function callCheckLicenseStatus(
  licenseKey: string,
  fingerprint: string
): Promise<{ valid: boolean; reason?: string; message?: string; data?: any }> {
  try {
    const { data, error } = await licenseSupabase.rpc('check_license_status', {
      p_license_key: licenseKey,
      p_device_fingerprint: fingerprint,
    });
    if (error) return { valid: false, reason: 'api_error', message: error.message };
    return { valid: data?.valid ?? false, reason: data?.reason, message: data?.message, data };
  } catch (e: any) {
    return { valid: false, reason: 'network_error', message: e.message };
  }
}

export async function activateLicense(licenseKey: string): Promise<{ success: boolean; error?: string }> {
  try {
    const fingerprint = await getDeviceFingerprint();
    const platform = getPlatform();
    const deviceName = `${platform}-${fingerprint.substring(0, 8)}`;

    if (!networkStatus.isOnline) {
      return { success: false, error: 'No internet connection. Please connect to the internet to activate.' };
    }

    const result = await callActivateDevice(licenseKey, fingerprint, deviceName, platform);

    if (!result.success) {
      return { success: false, error: result.error || 'Activation failed' };
    }

    const licenseData: LicenseData = {
      license_key: licenseKey,
      customer_name: result.data?.customer_name || 'Unknown',
      device_fingerprint: fingerprint,
      device_id: result.data?.device_id || '',
      activated_at: new Date().toISOString(),
      last_validated_at: new Date().toISOString(),
      expiry_date: result.data?.expiry_date || null,
      grace_period_start: null,
      offline_grace_days: GRACE_DAYS,
      is_revoked: false,
    };

    storeLicense(licenseData);

    try {
      await db.licenses.put({
        license_key: licenseKey,
        customer_name: licenseData.customer_name,
        customer_email: '',
        max_devices: result.data?.max_devices || 1,
        expiry_date: licenseData.expiry_date,
        is_active: true,
        is_revoked: false,
        device_fingerprint: fingerprint,
        device_name: deviceName,
        activated_at: licenseData.activated_at,
        last_validated_at: licenseData.last_validated_at,
        grace_period_start: null,
        offline_grace_days: GRACE_DAYS,
      });
    } catch {
      /* local db not critical */
    }

    const dbConfig = result.data?.db_config;
    if (dbConfig?.url && dbConfig?.anonKey) {
      storeConfig({ url: dbConfig.url, anonKey: dbConfig.anonKey });
      window.location.reload();
      return { success: true };
    }

    notifyListeners({ isValid: true, licenseData });
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message || 'Activation failed' };
  }
}

export async function validateLicense(): Promise<LicenseStatus> {
  const licenseData = getStoredLicense();
  if (!licenseData) {
    return { isValid: false, reason: 'no_license', message: 'No license found. Please activate.' };
  }

  if (licenseData.is_setup_mode) {
    cachedLicense = licenseData;
    const status = { isValid: true, licenseData };
    notifyListeners(status);
    return status;
  }

  if (licenseData.is_revoked) {
    return { isValid: false, reason: 'revoked', message: 'This license has been remotely deactivated.' };
  }

  if (licenseData.expiry_date) {
    const expiry = new Date(licenseData.expiry_date);
    if (expiry < new Date()) {
      return { isValid: false, reason: 'expired', message: 'License has expired.' };
    }
  }

  if (networkStatus.isOnline) {
    const result = await callCheckLicenseStatus(licenseData.license_key, licenseData.device_fingerprint);

    if (!result.valid) {
      if (result.reason === 'device_not_registered') {
        return { isValid: false, reason: 'device_not_registered', message: result.message || 'Device not registered' };
      }
      if (result.reason === 'revoked' || result.data?.message) {
        licenseData.is_revoked = true;
        storeLicense(licenseData);
      }
      return { isValid: false, reason: result.reason || 'unknown', message: result.message || 'License validation failed' };
    }

    licenseData.last_validated_at = new Date().toISOString();
    licenseData.customer_name = result.data?.customer_name || licenseData.customer_name;
    licenseData.expiry_date = result.data?.expiry_date || licenseData.expiry_date;
    licenseData.grace_period_start = null;
    storeLicense(licenseData);
    cachedLicense = licenseData;

    const dbConfig = result.data?.db_config;
    if (dbConfig?.url && dbConfig?.anonKey) {
      const local = getStoredConfig();
      if (!local || local.url !== dbConfig.url || local.anonKey !== dbConfig.anonKey) {
        storeConfig({ url: dbConfig.url, anonKey: dbConfig.anonKey });
        window.location.reload();
        return { isValid: true, licenseData };
      }
    }

    notifyListeners({ isValid: true, licenseData });
    return { isValid: true, licenseData };
  }

  import('../db/database').then(({ db: dbInstance }) => {
    dbInstance.global_settings.get('kill_switch').then(ks => {
      if (ks && (ks.value as any)?.active === true && (ks.value as any)?.license_key === licenseData.license_key) {
        licenseData.is_revoked = true;
        storeLicense(licenseData);
      }
    }).catch(() => {});
  });

  if (!licenseData.grace_period_start) {
    licenseData.grace_period_start = new Date().toISOString();
    licenseData.offline_grace_days = GRACE_DAYS;
    storeLicense(licenseData);
  }

  const graceStart = new Date(licenseData.grace_period_start);
  const graceEnd = new Date(graceStart.getTime() + GRACE_DAYS * 24 * 60 * 60 * 1000);
  const now = new Date();
  const remainingMs = graceEnd.getTime() - now.getTime();
  const remainingDays = Math.max(0, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));

  if (remainingDays <= 0) {
    return {
      isValid: false,
      reason: 'grace_expired',
      message: 'Offline grace period has expired. Please connect to the internet to verify your license.',
    };
  }

  notifyListeners({ isValid: true, licenseData, graceRemaining: remainingDays });
  return { isValid: true, licenseData, graceRemaining: remainingDays };
}

export async function checkKillSwitch(): Promise<boolean> {
  if (!networkStatus.isOnline) return false;

  const licenseData = getStoredLicense();
  if (!licenseData) return false;

  const result = await callCheckLicenseStatus(licenseData.license_key, licenseData.device_fingerprint);
  if (!result.valid) {
    if (result.reason === 'revoked' || result.reason === 'device_revoked') {
      licenseData.is_revoked = true;
      storeLicense(licenseData);
      return true;
    }
  }

  return false;
}

export function getLicenseData(): LicenseData | null {
  if (cachedLicense) return cachedLicense;
  cachedLicense = getStoredLicense();
  return cachedLicense;
}

export function isLicenseActivated(): boolean {
  const data = getLicenseData();
  return data !== null && !data.is_revoked;
}

export function subscribeToLicenseStatus(callback: (status: LicenseStatus) => void): () => void {
  statusListeners.push(callback);
  return () => {
    statusListeners = statusListeners.filter(cb => cb !== callback);
  };
}

function notifyListeners(status: LicenseStatus): void {
  statusListeners.forEach(cb => cb(status));
}

export function startPeriodicValidation(): void {
  if (validationTimer) return;

  validateLicense();

  validationTimer = setInterval(async () => {
    const isKilled = await checkKillSwitch();
    if (isKilled) {
      notifyListeners({
        isValid: false,
        reason: 'revoked',
        message: 'This license has been remotely deactivated. Please contact support.',
      });
      return;
    }
    await validateLicense();
  }, VALIDATION_INTERVAL);
}

export function stopPeriodicValidation(): void {
  if (validationTimer) {
    clearInterval(validationTimer);
    validationTimer = null;
  }
}

export async function deactivateCurrentDevice(): Promise<void> {
  clearStoredLicense();
  try {
    await db.licenses.clear();
    await db.global_settings.clear();
  } catch {
    /* noop */
  }
  notifyListeners({ isValid: false, reason: 'deactivated' });
}

export function getLicenseStatus(): LicenseStatus {
  const data = getLicenseData();
  if (!data) return { isValid: false, reason: 'no_license' };
  if (data.is_revoked) return { isValid: false, reason: 'revoked', message: 'License has been revoked.' };

  if (data.is_setup_mode) {
    return { isValid: true, licenseData: data };
  }

  if (data.expiry_date) {
    const expiry = new Date(data.expiry_date);
    if (expiry < new Date()) {
      return { isValid: false, reason: 'expired', message: 'License has expired.' };
    }
  }

  if (data.grace_period_start) {
    const graceStart = new Date(data.grace_period_start);
    const graceEnd = new Date(graceStart.getTime() + GRACE_DAYS * 24 * 60 * 60 * 1000);
    const remaining = Math.max(0, Math.ceil((graceEnd.getTime() - Date.now()) / (24 * 60 * 60 * 1000)));
    return { isValid: true, licenseData: data, graceRemaining: remaining };
  }

  return { isValid: true, licenseData: data };
}

export async function createSetupLicense(): Promise<void> {
  const fingerprint = await getDeviceFingerprint();
  const setupLicense: LicenseData = {
    license_key: `SETUP-${fingerprint.substring(0, 8).toUpperCase()}`,
    customer_name: 'System Administrator',
    device_fingerprint: fingerprint,
    device_id: 'setup-mode',
    activated_at: new Date().toISOString(),
    last_validated_at: new Date().toISOString(),
    expiry_date: null,
    grace_period_start: null,
    offline_grace_days: 365,
    is_revoked: false,
    is_setup_mode: true,
  };
  storeLicense(setupLicense);
  try {
    await db.licenses.put({
      license_key: setupLicense.license_key,
      customer_name: 'System Administrator',
      customer_email: '',
      max_devices: 1,
      expiry_date: null,
      is_active: true,
      is_revoked: false,
      device_fingerprint: fingerprint,
      device_name: 'setup-device',
      activated_at: setupLicense.activated_at,
      last_validated_at: setupLicense.last_validated_at,
      grace_period_start: null,
      offline_grace_days: 365,
    });
  } catch {
    /* noop */
  }
  notifyListeners({ isValid: true, licenseData: setupLicense });
}
