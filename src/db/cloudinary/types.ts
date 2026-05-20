import type { BaseEntity, UploadStatus } from '../types';

export interface CloudinaryUploadResult {
  secure_url: string;
  public_id: string;
  format: string;
  bytes: number;
  width: number;
  height: number;
  original_filename: string;
}

export interface OfflineImage {
  id: string;
  localPath: string;
  tempUrl: string;
  cloudinaryUrl: string | null;
  publicId: string | null;
  mimeType: string;
  fileSize: number;
  uploadStatus: UploadStatus;
  uploadAttempts: number;
  lastAttemptAt: string | null;
  referenceType: string;
  referenceId: string;
  createdAt: string;
  updatedAt: string;
}

export interface UploadQueueItem {
  id: string;
  fileData: string;
  mimeType: string;
  uploadPreset: string;
  cloudName: string;
  folder: string;
  publicId: string;
  referenceType: string;
  referenceId: string;
  attempts: number;
  maxAttempts: number;
  lastError: string;
  createdAt: number;
}

export interface CloudinaryConfig {
  cloudName: string;
  uploadPreset: string;
  folder: string;
}

export const DEFAULT_CLOUDINARY_CONFIG: CloudinaryConfig = {
  cloudName: 'dzipcflny',
  uploadPreset: 'company_logo',
  folder: 'erp-uploads',
};
