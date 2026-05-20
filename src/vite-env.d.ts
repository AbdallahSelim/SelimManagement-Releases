/// <reference types="vite/client" />

interface ElectronAPI {
  saveFile: (filename: string, content: string) => Promise<{ success: boolean; path?: string }>;
  readFile: (filepath: string) => Promise<{ success: boolean; content?: string; error?: string }>;
  getAppVersion: () => Promise<string>;
  getPlatform: () => Promise<string>;
  getDeviceFingerprint: () => Promise<string>;
  getHardwareId: () => Promise<string>;
  onExportData: (callback: (filePath: string) => void) => void;
  platform: string;
}

interface Window {
  electronAPI?: ElectronAPI;
}
