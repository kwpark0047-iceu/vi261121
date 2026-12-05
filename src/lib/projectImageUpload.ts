import { isSafeThumbnailUrl, sanitizeExternalUrl } from './validation.ts';

export { isSafeThumbnailUrl };

export const ALLOWED_PROJECT_IMAGE_MIMES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
] as const;

export type AllowedProjectImageMime = (typeof ALLOWED_PROJECT_IMAGE_MIMES)[number];

export const MAX_THUMBNAIL_URL_LENGTH = 500;
export const MAX_CLIENT_SOURCE_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB before client optimization
export const MAX_UPLOAD_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB decoded server upload limit
export const PROJECT_IMAGE_UPLOAD_ROUTE_PREFIX = '/uploads/projects/';

const SAFE_UPLOADED_FILENAME_RE = /^proj-[a-f0-9]{16,32}\.(png|jpg|webp|gif)$/;
const SAFE_UPLOADED_PATH_RE = /^\/uploads\/projects\/[a-zA-Z0-9_-]+\.(png|jpe?g|webp|gif)$/;

export function isAllowedProjectImageMime(mime: string): mime is AllowedProjectImageMime {
  return (ALLOWED_PROJECT_IMAGE_MIMES as readonly string[]).includes(mime.toLowerCase().trim());
}

export function normalizeProjectImageMime(mime: string): AllowedProjectImageMime | null {
  const lowered = mime.trim().toLowerCase();
  if (lowered === 'image/jpg') return 'image/jpeg';
  return isAllowedProjectImageMime(lowered) ? lowered : null;
}

export function extensionForProjectImageMime(mime: AllowedProjectImageMime): 'png' | 'jpg' | 'webp' | 'gif' {
  switch (mime) {
    case 'image/png':
      return 'png';
    case 'image/jpeg':
      return 'jpg';
    case 'image/webp':
      return 'webp';
    case 'image/gif':
      return 'gif';
  }
}

export function mimeForUploadedImageFilename(filename: string): AllowedProjectImageMime | null {
  const lowered = filename.toLowerCase();
  if (lowered.endsWith('.png')) return 'image/png';
  if (lowered.endsWith('.jpg') || lowered.endsWith('.jpeg')) return 'image/jpeg';
  if (lowered.endsWith('.webp')) return 'image/webp';
  if (lowered.endsWith('.gif')) return 'image/gif';
  return null;
}

export function isValidUploadedProjectImageFilename(filename: string): boolean {
  return SAFE_UPLOADED_FILENAME_RE.test(filename);
}

/**
 * Inspects binary magic headers so spoofed extensions or Content-Type headers
 * (e.g. HTML/SVG disguised as PNG) are always rejected.
 */
export function detectImageMimeFromBytes(bytes: Uint8Array): AllowedProjectImageMime | null {
  if (bytes.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // GIF87a / GIF89a
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return 'image/gif';
  }

  // WebP: "RIFF" <4 bytes> "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

export function sanitizeThumbnailUrl(val: string): string | null {
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > MAX_THUMBNAIL_URL_LENGTH) return null;
  if (SAFE_UPLOADED_PATH_RE.test(trimmed)) {
    return trimmed;
  }
  return sanitizeExternalUrl(trimmed);
}

/**
 * Validates any image src rendered in `<img src>` (including local bundled `/assets/...`
 * artwork, `/uploads/projects/...` uploads, and safe `http(s)://` URLs), blocking
 * `javascript:` or inline `data:` payloads.
 */
export function sanitizeProjectImageSrc(val: string): string | null {
  const trimmed = val.trim();
  if (!trimmed) return null;
  if (
    /^\/(?:src\/)?assets\/[a-zA-Z0-9_./-]+\.(png|jpe?g|webp|gif|svg)$/.test(trimmed) &&
    !trimmed.includes('..')
  ) {
    return trimmed;
  }
  return sanitizeThumbnailUrl(trimmed);
}

export function validateProjectImageBytes(input: {
  declaredMime?: string;
  bytes: Uint8Array;
  maxBytes?: number;
}): { ok: true; mimeType: AllowedProjectImageMime } | { ok: false; error: string } {
  const maxBytes = input.maxBytes ?? MAX_UPLOAD_IMAGE_BYTES;
  if (input.bytes.length === 0) {
    return { ok: false, error: 'Image payload is empty.' };
  }
  if (input.bytes.length > maxBytes) {
    return { ok: false, error: 'Image file exceeds the maximum allowed size.' };
  }
  const detectedMime = detectImageMimeFromBytes(input.bytes);
  if (!detectedMime) {
    return {
      ok: false,
      error: 'Unsupported or invalid image binary (allowed: PNG, JPEG, WebP, GIF).',
    };
  }
  if (input.declaredMime) {
    const normalized = normalizeProjectImageMime(input.declaredMime);
    if (!normalized) {
      return {
        ok: false,
        error: 'Unsupported image MIME type (allowed: PNG, JPEG, WebP, GIF).',
      };
    }
    if (normalized !== detectedMime) {
      return {
        ok: false,
        error: 'Image binary signature does not match declared MIME type.',
      };
    }
  }
  return { ok: true, mimeType: detectedMime };
}

export function decodeBase64ImagePayload(
  rawDataOrDataUrl: string,
  declaredMime?: string,
  maxBytes = MAX_UPLOAD_IMAGE_BYTES
): { ok: true; bytes: Uint8Array; mimeType: AllowedProjectImageMime } | { ok: false; error: string } {
  const trimmed = rawDataOrDataUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'Missing image data.' };
  }

  let effectiveDeclaredMime = declaredMime?.trim() || '';
  let base64Body = trimmed;

  if (trimmed.startsWith('data:')) {
    const match = trimmed.match(/^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i);
    if (!match) {
      return { ok: false, error: 'Invalid base64 image data URI.' };
    }
    if (!effectiveDeclaredMime) {
      effectiveDeclaredMime = match[1]!.toLowerCase();
    }
    base64Body = match[2]!.replace(/\s+/g, '');
  } else {
    base64Body = trimmed.replace(/\s+/g, '');
  }

  // Approximate decoded size guard before decoding huge strings
  const maxBase64Chars = Math.ceil(maxBytes * 1.4) + 64;
  if (base64Body.length === 0 || base64Body.length > maxBase64Chars) {
    return { ok: false, error: 'Encoded image payload exceeds maximum allowed size.' };
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64Body) || base64Body.length % 4 !== 0) {
    return { ok: false, error: 'Malformed base64 image payload.' };
  }

  const decoded =
    typeof Buffer !== 'undefined'
      ? new Uint8Array(Buffer.from(base64Body, 'base64'))
      : Uint8Array.from(atob(base64Body), (c) => c.charCodeAt(0));

  const validated = validateProjectImageBytes({
    declaredMime: effectiveDeclaredMime || undefined,
    bytes: decoded,
    maxBytes,
  });
  if (!validated.ok) {
    return validated;
  }
  return {
    ok: true,
    bytes: decoded,
    mimeType: validated.mimeType,
  };
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

async function optimizeImageBlobForUpload(
  file: File
): Promise<{ blob: Blob; mimeType: AllowedProjectImageMime }> {
  const normalizedMime = normalizeProjectImageMime(file.type);
  if (!normalizedMime) {
    throw new Error('PNG, JPG, WebP, GIF 이미지 파일만 업로드할 수 있습니다.');
  }

  // Preserve animated GIFs or compact already-small files without re-encoding
  const shouldKeepOriginal =
    normalizedMime === 'image/gif' ||
    (file.size <= 900 * 1024 && normalizedMime !== 'image/png');

  if (shouldKeepOriginal || typeof document === 'undefined' || typeof createImageBitmap !== 'function') {
    return { blob: file, mimeType: normalizedMime };
  }

  try {
    const bitmap = await createImageBitmap(file);
    try {
      const maxWidth = 1280;
      const maxHeight = 960;
      const scale = Math.min(1, maxWidth / Math.max(1, bitmap.width), maxHeight / Math.max(1, bitmap.height));
      const targetWidth = Math.max(1, Math.round(bitmap.width * scale));
      const targetHeight = Math.max(1, Math.round(bitmap.height * scale));

      // Keep small PNGs crisp when no resizing is needed
      if (scale === 1 && file.size <= 700 * 1024) {
        return { blob: file, mimeType: normalizedMime };
      }

      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return { blob: file, mimeType: normalizedMime };
      }
      ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);

      const targetMime: AllowedProjectImageMime = 'image/webp';
      const encodedBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((out) => resolve(out), targetMime, 0.86)
      );
      if (encodedBlob && encodedBlob.size > 0 && (encodedBlob.size < file.size || file.size > MAX_UPLOAD_IMAGE_BYTES)) {
        return { blob: encodedBlob, mimeType: targetMime };
      }

      const jpegBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((out) => resolve(out), 'image/jpeg', 0.86)
      );
      if (jpegBlob && jpegBlob.size > 0 && (jpegBlob.size < file.size || file.size > MAX_UPLOAD_IMAGE_BYTES)) {
        return { blob: jpegBlob, mimeType: 'image/jpeg' };
      }

      return { blob: file, mimeType: normalizedMime };
    } finally {
      bitmap.close();
    }
  } catch {
    return { blob: file, mimeType: normalizedMime };
  }
}

export interface UploadedProjectImageResult {
  url: string;
  mimeType: AllowedProjectImageMime;
  byteSize: number;
}

export async function uploadProjectImageFile(
  file: File,
  options?: { authToken?: string | null }
): Promise<UploadedProjectImageResult> {
  const normalizedMime = normalizeProjectImageMime(file.type);
  if (!normalizedMime) {
    throw new Error('PNG, JPG, WebP, GIF 형식의 이미지 파일만 업로드할 수 있습니다.');
  }
  if (file.size <= 0) {
    throw new Error('빈 파일은 업로드할 수 없습니다.');
  }
  if (file.size > MAX_CLIENT_SOURCE_IMAGE_BYTES) {
    throw new Error('이미지 파일 크기는 최대 10MB까지 지원됩니다.');
  }

  const prepared = await optimizeImageBlobForUpload(file);
  if (prepared.blob.size > MAX_UPLOAD_IMAGE_BYTES) {
    throw new Error('최적화 후에도 이미지 크기가 4MB를 초과합니다. 더 작은 이미지를 선택하세요.');
  }

  const buffer = await prepared.blob.arrayBuffer();
  const binaryCheck = validateProjectImageBytes({
    declaredMime: prepared.mimeType,
    bytes: new Uint8Array(buffer),
  });
  if (!binaryCheck.ok) {
    throw new Error(binaryCheck.error);
  }

  const dataBase64 = arrayBufferToBase64(buffer);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options?.authToken) {
    headers.Authorization = `Bearer ${options.authToken}`;
  }

  const resp = await fetch('/api/uploads/project-image', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      mimeType: binaryCheck.mimeType,
      dataBase64,
    }),
  });

  const payload = (await resp.json().catch(() => ({}))) as {
    url?: string;
    mimeType?: string;
    byteSize?: number;
    error?: string;
  };

  if (!resp.ok || !payload.url || !isSafeThumbnailUrl(payload.url)) {
    throw new Error(payload.error || '이미지 업로드에 실패했습니다.');
  }

  return {
    url: payload.url,
    mimeType: (payload.mimeType as AllowedProjectImageMime) || binaryCheck.mimeType,
    byteSize: typeof payload.byteSize === 'number' ? payload.byteSize : prepared.blob.size,
  };
}
