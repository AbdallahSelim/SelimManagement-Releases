import { generateId, getDeviceId, nowISO } from '../sync/metadata';
import { networkStatus } from '../../services/networkStatus';
import type { CloudinaryConfig, CloudinaryUploadResult, OfflineImage, UploadQueueItem } from './types';

const CLOUDINARY_STORAGE_KEY = 'erp_cloudinary_uploads';

export class CloudinaryService {
  private config: CloudinaryConfig;
  private isUploading: boolean = false;
  private listeners: Set<(event: { type: string; id: string; url?: string; error?: string }) => void> = new Set();

  constructor(config?: Partial<CloudinaryConfig>) {
    this.config = {
      cloudName: config?.cloudName || 'dzipcflny',
      uploadPreset: config?.uploadPreset || 'company_logo',
      folder: config?.folder || 'erp-uploads',
    };
  }

  subscribe(callback: (event: { type: string; id: string; url?: string; error?: string }) => void): () => void {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  private getOfflineImages(): OfflineImage[] {
    try {
      return JSON.parse(localStorage.getItem(CLOUDINARY_STORAGE_KEY) || '[]');
    } catch {
      return [];
    }
  }

  private saveOfflineImages(images: OfflineImage[]): void {
    try {
      localStorage.setItem(CLOUDINARY_STORAGE_KEY, JSON.stringify(images));
    } catch (e) {
      console.error('Failed to save offline images:', e);
    }
  }

  private getUploadQueue(): UploadQueueItem[] {
    try {
      return JSON.parse(localStorage.getItem('erp_upload_queue') || '[]');
    } catch {
      return [];
    }
  }

  private saveUploadQueue(queue: UploadQueueItem[]): void {
    try {
      localStorage.setItem('erp_upload_queue', JSON.stringify(queue));
    } catch {
      // queue too large - trim oldest items
      while (queue.length > 50) {
        queue.shift();
      }
      try {
        localStorage.setItem('erp_upload_queue', JSON.stringify(queue));
      } catch {
        // localStorage full - clear old items
        localStorage.removeItem('erp_upload_queue');
      }
    }
  }

  prepareOfflineImage(
    file: File,
    referenceType: string,
    referenceId: string
  ): Promise<OfflineImage> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const base64Data = reader.result as string;
        const imageId = generateId();
        const tempUrl = URL.createObjectURL(file);

        const offlineImage: OfflineImage = {
          id: imageId,
          localPath: base64Data,
          tempUrl,
          cloudinaryUrl: null,
          publicId: null,
          mimeType: file.type,
          fileSize: file.size,
          uploadStatus: 'pending',
          uploadAttempts: 0,
          lastAttemptAt: null,
          referenceType,
          referenceId,
          createdAt: nowISO(),
          updatedAt: nowISO(),
        };

        const images = this.getOfflineImages();
        images.push(offlineImage);
        this.saveOfflineImages(images);

        const queueItem: UploadQueueItem = {
          id: imageId,
          fileData: base64Data,
          mimeType: file.type,
          uploadPreset: this.config.uploadPreset,
          cloudName: this.config.cloudName,
          folder: this.config.folder,
          publicId: `erp_${referenceType}_${referenceId}_${imageId.slice(0, 8)}`,
          referenceType,
          referenceId,
          attempts: 0,
          maxAttempts: 10,
          lastError: '',
          createdAt: Date.now(),
        };

        const queue = this.getUploadQueue();
        queue.push(queueItem);
        this.saveUploadQueue(queue);

        resolve(offlineImage);
      };
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsDataURL(file);
    });
  }

  getOfflineImageUrl(imageId: string): OfflineImage | null {
    const images = this.getOfflineImages();
    return images.find(img => img.id === imageId) || null;
  }

  getAllOfflineImages(referenceType?: string, referenceId?: string): OfflineImage[] {
    let images = this.getOfflineImages();
    if (referenceType) images = images.filter(i => i.referenceType === referenceType);
    if (referenceId) images = images.filter(i => i.referenceId === referenceId);
    return images;
  }

  async uploadSingle(imageId: string): Promise<CloudinaryUploadResult | null> {
    const images = this.getOfflineImages();
    const imageIndex = images.findIndex(img => img.id === imageId);
    if (imageIndex === -1) return null;

    const image = images[imageIndex];

    if (!networkStatus.isOnline) return null;

    try {
      image.uploadStatus = 'uploading';
      image.uploadAttempts++;
      image.lastAttemptAt = nowISO();
      images[imageIndex] = image;
      this.saveOfflineImages(images);

      const formData = new FormData();
      formData.append('file', image.localPath);
      formData.append('upload_preset', this.config.uploadPreset);
      if (this.config.folder) {
        formData.append('folder', this.config.folder);
      }

      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${this.config.cloudName}/image/upload`,
        { method: 'POST', body: formData }
      );

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error?.message || `Upload failed: ${response.status}`);
      }

      const result: CloudinaryUploadResult = await response.json();

      image.cloudinaryUrl = result.secure_url;
      image.publicId = result.public_id;
      image.uploadStatus = 'uploaded';
      image.fileSize = result.bytes;
      images[imageIndex] = image;
      this.saveOfflineImages(images);

      this.removeFromUploadQueue(imageId);

      this.listeners.forEach(cb => cb({
        type: 'upload_complete',
        id: imageId,
        url: result.secure_url,
      }));

      return result;
    } catch (error) {
      image.uploadStatus = 'failed';
      images[imageIndex] = image;
      this.saveOfflineImages(images);

      const queue = this.getUploadQueue();
      const qIndex = queue.findIndex(q => q.id === imageId);
      if (qIndex !== -1) {
        queue[qIndex].attempts++;
        queue[qIndex].lastError = error instanceof Error ? error.message : String(error);
        this.saveUploadQueue(queue);
      }

      this.listeners.forEach(cb => cb({
        type: 'upload_failed',
        id: imageId,
        error: error instanceof Error ? error.message : String(error),
      }));

      return null;
    }
  }

  private removeFromUploadQueue(imageId: string): void {
    const queue = this.getUploadQueue();
    const filtered = queue.filter(q => q.id !== imageId);
    this.saveUploadQueue(filtered);
  }

  async processUploadQueue(): Promise<{ success: number; failed: number }> {
    if (this.isUploading || !networkStatus.isOnline) {
      return { success: 0, failed: 0 };
    }

    this.isUploading = true;
    let success = 0;
    let failed = 0;

    try {
      const queue = this.getUploadQueue();
      const pending = queue.filter(q => q.attempts < q.maxAttempts);

      for (const item of pending) {
        try {
          const result = await this.uploadSingle(item.id);
          if (result) {
            success++;
          } else {
            failed++;
          }
        } catch {
          failed++;
        }
      }
    } finally {
      this.isUploading = false;
    }

    return { success, failed };
  }

  getUploadQueueSize(): number {
    return this.getUploadQueue().length;
  }

  getPendingOfflineImages(): OfflineImage[] {
    return this.getOfflineImages().filter(img => img.uploadStatus === 'pending' || img.uploadStatus === 'failed');
  }

  getUploadedImages(referenceType?: string, referenceId?: string): OfflineImage[] {
    let images = this.getOfflineImages().filter(img => img.uploadStatus === 'uploaded');
    if (referenceType) images = images.filter(i => i.referenceType === referenceType);
    if (referenceId) images = images.filter(i => i.referenceId === referenceId);
    return images;
  }

  updateReferenceUrls(referenceType: string, referenceId: string): OfflineImage[] {
    const images = this.getUploadedImages(referenceType, referenceId);
    return images;
  }

  revokeObjectUrls(): void {
    const images = this.getOfflineImages();
    images.forEach(img => {
      if (img.tempUrl?.startsWith('blob:')) {
        try { URL.revokeObjectURL(img.tempUrl); } catch { /* noop */ }
      }
    });
  }

  clearCompletedUploads(): void {
    const images = this.getOfflineImages().filter(img => img.uploadStatus !== 'uploaded');
    this.saveOfflineImages(images);
  }
}

export const cloudinaryService = new CloudinaryService();
