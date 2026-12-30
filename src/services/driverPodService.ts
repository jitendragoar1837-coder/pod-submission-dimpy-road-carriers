import { auth } from '../firebase/config';

const DEFAULT_FUNCTIONS_BASE_URL =
  'https://asia-south1-dmp-pod---dimpy-road-carrier.cloudfunctions.net';

const FUNCTIONS_BASE_URL = (
  import.meta.env.VITE_FUNCTIONS_BASE_URL || DEFAULT_FUNCTIONS_BASE_URL
).replace(/\/+$/, '');

const DRIVER_POD_APP_BASE_URL = 'https://drcpod.web.app';

export const DRIVER_POD_MAX_BYTES = 5 * 1024 * 1024; // 5 MB (Meta WhatsApp Cloud API limit)

export interface DriverPodLinkResponse {
  ok: true;
  tripId: string;
  tripNumber: string;
  ownerName: string;
  vehicleNumber: string;
  routeFrom: string;
  routeTo: string;
  linkUrl: string;
  tokenHint: string;
  expiresAtMs: number;
  whatsappConfigured: boolean;
  whatsappTemplateConfigured?: boolean;
  whatsappApiVersion?: string;
}

export type DriverWhatsAppStatus =
  | 'sent'
  | 'delivered'
  | 'read'
  | 'failed'
  | 'retry_pending';

export interface DriverPodPublicTrip {
  companyName: string;
  tripNumber: string;
  ownerName: string;
  vehicleNumber: string;
  routeFrom: string;
  routeTo: string;
  alreadySubmitted: boolean;
  hasDocketPhoto?: boolean;
  submittedBy?: 'Driver';
  submittedAtMs?: number | null;
  whatsappDeliveryStatus?: DriverWhatsAppStatus;
  expiresAtMs: number;
  whatsappConfigured: boolean;
  whatsappTemplateConfigured?: boolean;
}

export interface DriverPodSubmitSuccess {
  ok: true;
  tripNumber: string;
  submittedBy: 'Driver';
  submittedAtMs: number;
  hasDocketPhoto: boolean;
  whatsappApiVersion: string;
  whatsappDeliveryMode: 'freeform_image' | 'template_image';
  whatsappDeliveryStatus: 'sent';
  whatsappMessageIds: {
    front: string;
    back: string;
    docket?: string;
  };
}

export class DriverPodApiError extends Error {
  code: string;
  status: number;
  missingConfig?: string[];

  constructor(message: string, code = 'REQUEST_FAILED', status = 500, missingConfig?: string[]) {
    super(message);
    this.name = 'DriverPodApiError';
    this.code = code;
    this.status = status;
    this.missingConfig = missingConfig;
  }
}

async function parseErrorResponse(res: Response, fallback: string): Promise<DriverPodApiError> {
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    code?: string;
    missingConfig?: string[];
  };
  return new DriverPodApiError(
    data.error || fallback,
    data.code || 'REQUEST_FAILED',
    res.status,
    data.missingConfig
  );
}

/** Extracts driver token from either `?driverPod=<token>` or `/pod/<token>` pathname. */
export function extractDriverTokenFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const queryToken = params.get('driverPod')?.trim();
    if (queryToken) return queryToken;

    const pathMatch = window.location.pathname.match(/^\/pod\/([^/]+)\/?$/i);
    if (pathMatch?.[1]) {
      return decodeURIComponent(pathMatch[1]).trim();
    }
  } catch {
    return null;
  }
  return null;
}

/** Admin-only: Generates (or rotates) a trip-specific secure Driver POD Upload Link. */
export async function createDriverPodLink(
  tripId: string,
  expiresInDays = 7
): Promise<DriverPodLinkResponse> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new DriverPodApiError('Admin sign-in is required.', 'UNAUTHENTICATED', 401);
  }
  const idToken = await currentUser.getIdToken();
  const appBaseUrl = DRIVER_POD_APP_BASE_URL;

  let res: Response;
  try {
    res = await fetch(`${FUNCTIONS_BASE_URL}/createDriverPodLink`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ tripId, appBaseUrl, expiresInDays }),
    });
  } catch {
    throw new DriverPodApiError(
      'Unable to reach the link generation server. Cloud Functions may not be deployed yet at asia-south1-dmp-pod---dimpy-road-carrier.cloudfunctions.net.',
      'NETWORK_ERROR',
      0
    );
  }

  if (res.status === 404) {
    throw new DriverPodApiError(
      'Link generation endpoint (createDriverPodLink) was not found. Deploy Cloud Functions to asia-south1 and try again.',
      'FUNCTION_NOT_DEPLOYED',
      404
    );
  }

  if (!res.ok) {
    throw await parseErrorResponse(res, 'Could not generate Driver POD upload link.');
  }
  return (await res.json()) as DriverPodLinkResponse;
}

/** Admin-only: Immediately revokes the active Driver POD Upload Link for a trip. */
export async function revokeDriverPodLink(tripId: string): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new DriverPodApiError('Admin sign-in is required.', 'UNAUTHENTICATED', 401);
  }
  const idToken = await currentUser.getIdToken();

  let res: Response;
  try {
    res = await fetch(`${FUNCTIONS_BASE_URL}/revokeDriverPodLink`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ tripId }),
    });
  } catch {
    throw new DriverPodApiError(
      'Unable to reach the server to revoke this link.',
      'NETWORK_ERROR',
      0
    );
  }

  if (!res.ok) {
    throw await parseErrorResponse(res, 'Could not revoke Driver POD upload link.');
  }
}

/** Public (token-gated): Loads strictly non-financial info for the assigned trip. */
export async function fetchDriverPodTrip(token: string): Promise<DriverPodPublicTrip> {
  let res: Response;
  try {
    res = await fetch(
      `${FUNCTIONS_BASE_URL}/getDriverPodTrip?token=${encodeURIComponent(token)}`,
      { method: 'GET', cache: 'no-store' }
    );
  } catch {
    throw new DriverPodApiError(
      'Unable to verify this upload link. Please check your internet connection or contact Dimpy Road Carrier Hyderabad.',
      'NETWORK_ERROR',
      0
    );
  }

  if (!res.ok) {
    throw await parseErrorResponse(res, 'This POD upload link is invalid or unavailable.');
  }
  const data = (await res.json()) as { ok: true; trip: DriverPodPublicTrip };
  return data.trip;
}

function readFileAsBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected photo.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Ensures mobile camera images stay comfortably inside Meta WhatsApp Cloud API's 5 MB limit
 * without altering already compact JPEG/PNG/WebP photos.
 */
async function prepareImageForUpload(file: File): Promise<{
  base64: string;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
}> {
  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowed.includes(file.type)) {
    throw new DriverPodApiError(
      'Only JPEG, PNG, or WebP photo files are supported.',
      'INVALID_PHOTOS',
      400
    );
  }

  // Keep JPEG/PNG <= 4 MB untouched; convert WebP to JPEG for Meta template image-header compatibility
  if (file.size <= 4 * 1024 * 1024 && file.type !== 'image/webp') {
    return {
      base64: await readFileAsBase64(file),
      mimeType: file.type,
      fileName: file.name || 'pod.jpg',
      sizeBytes: file.size,
    };
  }

  // Downscale large smartphone camera photos cleanly while keeping POD text crisp
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read photo.'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not process selected photo.'));
    el.src = dataUrl;
  });

  const maxSide = 2000;
  let width = img.naturalWidth;
  let height = img.naturalHeight;
  if (width > maxSide || height > maxSide) {
    if (width >= height) {
      height = Math.round((height * maxSide) / width);
      width = maxSide;
    } else {
      width = Math.round((width * maxSide) / height);
      height = maxSide;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new DriverPodApiError('Could not compress large photo on this device.', 'INVALID_PHOTOS', 400);
  }
  ctx.drawImage(img, 0, 0, width, height);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.84)
  );
  if (!blob || blob.size > DRIVER_POD_MAX_BYTES) {
    throw new DriverPodApiError(
      'Selected photo is larger than 5 MB. Please take a lower-resolution photo and try again.',
      'INVALID_PHOTOS',
      400
    );
  }

  return {
    base64: await readFileAsBase64(blob),
    mimeType: 'image/jpeg',
    fileName: (file.name || 'pod').replace(/\.[^.]+$/, '') + '.jpg',
    sizeBytes: blob.size,
  };
}

/** Public (token-gated): Submits mandatory Front & Back POD photos + optional Docket Photo. */
export async function submitDriverPodPhotos(
  token: string,
  frontFile: File,
  backFile: File,
  docketFile?: File | null
): Promise<DriverPodSubmitSuccess> {
  const [front, back, docket] = await Promise.all([
    prepareImageForUpload(frontFile),
    prepareImageForUpload(backFile),
    docketFile ? prepareImageForUpload(docketFile) : Promise.resolve(undefined),
  ]);

  let res: Response;
  try {
    res = await fetch(`${FUNCTIONS_BASE_URL}/submitDriverPod`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token,
        front,
        back,
        ...(docket ? { docket } : {}),
      }),
    });
  } catch {
    throw new DriverPodApiError(
      'Network error while uploading POD photos. Submission was not completed. Please try again.',
      'NETWORK_ERROR',
      0
    );
  }

  if (!res.ok) {
    throw await parseErrorResponse(
      res,
      'Could not complete POD submission. Please try again.'
    );
  }

  return (await res.json()) as DriverPodSubmitSuccess;
}
