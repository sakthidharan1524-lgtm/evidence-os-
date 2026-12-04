import type express from 'express';

export const ALLOWED_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png']);
export const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
]);
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB
export const RETENTION_POLICY_DAYS = 180;

export interface FileIntegrityCheckResult {
  valid: boolean;
  detectedMimeType?: string;
  isCorruptedOrUnreadable?: boolean;
  reason?: string;
}

/**
 * Inspects file magic bytes, size, and extension to reject unsupported formats
 * and identify empty, truncated, or corrupted PDF/JPG/PNG files cleanly before OCR.
 */
export function validateUploadedFileIntegrity(
  buffer: Buffer,
  fileName: string,
  declaredMimeType: string
): FileIntegrityCheckResult {
  const lowerName = (fileName || '').toLowerCase().trim();
  const extMatch = lowerName.match(/\.[a-z0-9]+$/);
  const ext = extMatch ? extMatch[0] : '';

  if (ext && !ALLOWED_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      isCorruptedOrUnreadable: false,
      reason: `Unsupported file format (${ext}). Only official MSME lending documents in PDF, JPG, JPEG, or PNG format are accepted.`,
    };
  }

  if (!buffer || buffer.length === 0) {
    return {
      valid: false,
      isCorruptedOrUnreadable: true,
      reason: 'Uploaded file is empty (0 bytes) or corrupted and cannot be read.',
    };
  }

  if (buffer.length > MAX_UPLOAD_BYTES) {
    return {
      valid: false,
      isCorruptedOrUnreadable: false,
      reason: 'File exceeds the 20 MB upload limit. Please compress or split the document.',
    };
  }

  if (buffer.length < 16) {
    return {
      valid: false,
      isCorruptedOrUnreadable: true,
      reason: 'Uploaded file appears truncated or corrupted (too small to be a valid PDF or image).',
    };
  }

  // Magic-byte verification
  const isPdfMagic = buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  const isJpegMagic = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPngMagic =
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;

  if (isPdfMagic) {
    // Check that the PDF is not completely truncated (basic structural check)
    const tailText = buffer.subarray(Math.max(0, buffer.length - 1024)).toString('latin1');
    const fullHeader = buffer.subarray(0, Math.min(buffer.length, 4096)).toString('latin1');
    if (buffer.length < 64 && !tailText.includes('%%EOF') && !fullHeader.includes('obj')) {
      return {
        valid: false,
        isCorruptedOrUnreadable: true,
        reason: 'PDF header found, but file structure appears truncated or corrupted.',
      };
    }
    return { valid: true, detectedMimeType: 'application/pdf' };
  }

  if (isJpegMagic) {
    return { valid: true, detectedMimeType: 'image/jpeg' };
  }

  if (isPngMagic) {
    return { valid: true, detectedMimeType: 'image/png' };
  }

  // Declared allowed extension/mime but invalid magic bytes => corrupted or renamed file
  if (ALLOWED_EXTENSIONS.has(ext) || ALLOWED_MIME_TYPES.has((declaredMimeType || '').toLowerCase())) {
    return {
      valid: false,
      isCorruptedOrUnreadable: true,
      reason:
        'File could not be parsed as a valid PDF, JPG, or PNG. It may be corrupted, password-locked, or renamed from an unsupported format.',
    };
  }

  return {
    valid: false,
    isCorruptedOrUnreadable: false,
    reason: 'Unsupported file type. Please upload PDF, JPG, JPEG, or PNG lending documents.',
  };
}

/**
 * Redacts sensitive personal identifiers (PAN, Aadhaar-like 12-digit numbers, long bank account
 * strings, and mobile numbers) from logs and text summaries for PII minimization.
 */
export function redactSensitivePii(text: string): string {
  if (!text) return '';
  let masked = String(text);

  // Mask unmasked Indian PAN (e.g., AAACK9821F -> AAACK••••F)
  masked = masked.replace(/\b([A-Z]{5})([0-9]{4})([A-Z])\b/g, '$1••••$3');

  // Mask 12-digit Aadhaar-like sequences (e.g., 1234 5678 9012 -> XXXX-XXXX-9012)
  masked = masked.replace(/\b\d{4}[\s-]?\d{4}[\s-]?(\d{4})\b/g, 'XXXX-XXXX-$1');

  // Mask long bank account numbers (11–18 continuous digits -> XXXXXX + last 4)
  masked = masked.replace(/\b\d{7,14}(\d{4})\b/g, 'XXXXXX$1');

  // Mask Indian mobile numbers (+91 or 10 digits starting with 6-9)
  masked = masked.replace(/(?:\+91[\s-]?)?\b([6-9]\d)\d{5}(\d{3})\b/g, '$1•••••$2');

  return masked;
}

/**
 * Masks an account number while retaining the last 4 digits for reconciliation matching.
 */
export function maskAccountNumber(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const cleaned = String(raw).replace(/\s+/g, '');
  if (cleaned.length <= 4) return cleaned;
  return `${'X'.repeat(Math.min(8, cleaned.length - 4))}${cleaned.slice(-4)}`;
}

/**
 * Resolves an isolated workspace scope combining borrower businessId and authorized session/owner
 * header so borrower lending documents are never mixed across workspaces.
 */
export function resolveWorkspaceScope(req: express.Request): {
  businessId: string;
  ownerScope: string;
  scopeKey: string;
  retentionExpiresAt: string;
} {
  const rawBiz =
    (typeof req.query?.businessId === 'string' && req.query.businessId) ||
    (typeof req.body?.businessId === 'string' && req.body.businessId) ||
    (typeof req.headers['x-evidenceos-business'] === 'string' && req.headers['x-evidenceos-business']) ||
    'kaveri_textiles';

  const businessId = rawBiz.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'kaveri_textiles';

  const rawOwner =
    (typeof req.headers['x-evidenceos-owner'] === 'string' && req.headers['x-evidenceos-owner']) ||
    'authorized-lender-session';
  const ownerScope = rawOwner.replace(/[^a-zA-Z0-9_@.-]/g, '').slice(0, 80) || 'authorized-lender-session';

  const expiresDate = new Date(Date.now() + RETENTION_POLICY_DAYS * 24 * 60 * 60 * 1000);

  return {
    businessId,
    ownerScope,
    scopeKey: `${ownerScope}::${businessId}`,
    retentionExpiresAt: expiresDate.toISOString(),
  };
}
