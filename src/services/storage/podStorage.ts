/**
 * Clean Cloud Storage Adapter Interface for future Cloudflare R2 integration.
 *
 * IMPORTANT:
 * - Cloudflare R2 is NOT activated yet.
 * - Firebase Storage is NOT enabled.
 * - No storage credentials exist in this client bundle.
 * - Only validated HTTPS URLs may be persisted in Firestore (`pods` / `couriers`)
 *   in accordance with the published Firestore Security Rules.
 */

export type PodDocumentKind = 'pod_front' | 'pod_back' | 'courier_slip';

export interface ValidatedLocalFile {
  file: File;
  kind: PodDocumentKind;
  fileName: string;
  fileSizeBytes: number;
  fileSizeLabel: string;
  mimeType: string;
  isPdf: boolean;
  previewObjectUrl: string;
}

export interface StorageUploadResult {
  uploaded: boolean;
  httpsUrl?: string;
  objectKey?: string;
  message: string;
}

export interface DocumentStorageProvider {
  readonly providerName: string;
  readonly isConfigured: boolean;
  uploadDocument(
    file: File,
    meta: { ownerUid: string; tripId?: string; kind: PodDocumentKind }
  ): Promise<StorageUploadResult>;
}

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const HTTPS_URL_PATTERN = /^https:\/\/[^\s/]+\.[^\s/]+(\/.*)?$/;

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function isValidHttpsDocumentUrl(url: string): boolean {
  const trimmed = url.trim();
  return trimmed.length >= 10 && trimmed.length <= 1024 && HTTPS_URL_PATTERN.test(trimmed);
}

export function validateDocumentFile(
  file: File,
  kind: PodDocumentKind
): { ok: true; value: ValidatedLocalFile } | { ok: false; error: string } {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return {
      ok: false,
      error: 'Only JPG, PNG, WebP images or PDF files are supported.',
    };
  }
  if (file.size === 0) {
    return { ok: false, error: 'Selected file is empty.' };
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return { ok: false, error: 'File size must be 10 MB or smaller.' };
  }

  return {
    ok: true,
    value: {
      file,
      kind,
      fileName: file.name,
      fileSizeBytes: file.size,
      fileSizeLabel: formatFileSize(file.size),
      mimeType: file.type,
      isPdf: file.type === 'application/pdf',
      previewObjectUrl: URL.createObjectURL(file),
    },
  };
}

/**
 * Placeholder adapter until Cloudflare R2 Worker upload endpoint is configured
 * in the final integration phase.
 */
export const cloudflareR2PendingAdapter: DocumentStorageProvider = {
  providerName: 'Cloudflare R2 (Pending Final Phase)',
  isConfigured: false,
  async uploadDocument() {
    return {
      uploaded: false,
      message:
        'Cloudflare R2 cloud storage is not connected yet. Your file is validated locally; provide an existing HTTPS link to save metadata to Firestore now, or wait until R2 is activated.',
    };
  },
};
