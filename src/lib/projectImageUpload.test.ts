import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeBase64ImagePayload,
  detectImageMimeFromBytes,
  isSafeThumbnailUrl,
  isValidUploadedProjectImageFilename,
  sanitizeProjectImageSrc,
  sanitizeThumbnailUrl,
  validateProjectImageBytes,
} from './projectImageUpload.ts';

const PNG_HEADER = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const JPEG_HEADER = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const GIF_HEADER = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00]);
const WEBP_HEADER = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);

test('detectImageMimeFromBytes identifies PNG, JPEG, GIF, and WebP signatures and rejects SVG/HTML', () => {
  assert.equal(detectImageMimeFromBytes(PNG_HEADER), 'image/png');
  assert.equal(detectImageMimeFromBytes(JPEG_HEADER), 'image/jpeg');
  assert.equal(detectImageMimeFromBytes(GIF_HEADER), 'image/gif');
  assert.equal(detectImageMimeFromBytes(WEBP_HEADER), 'image/webp');

  const svgBytes = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  assert.equal(detectImageMimeFromBytes(svgBytes), null);
});

test('validateProjectImageBytes rejects mismatched declared MIME types and oversized payloads', () => {
  assert.deepEqual(validateProjectImageBytes({ declaredMime: 'image/png', bytes: PNG_HEADER }), {
    ok: true,
    mimeType: 'image/png',
  });

  const spoofed = validateProjectImageBytes({ declaredMime: 'image/png', bytes: JPEG_HEADER });
  assert.equal(spoofed.ok, false);

  const oversized = validateProjectImageBytes({
    declaredMime: 'image/png',
    bytes: PNG_HEADER,
    maxBytes: 8,
  });
  assert.equal(oversized.ok, false);
});

test('decodeBase64ImagePayload decodes base64 strings and data URIs safely', () => {
  const b64 = Buffer.from(PNG_HEADER).toString('base64');
  const fromRaw = decodeBase64ImagePayload(b64, 'image/png');
  assert.equal(fromRaw.ok, true);
  if (fromRaw.ok) {
    assert.equal(fromRaw.mimeType, 'image/png');
    assert.equal(fromRaw.bytes.length, PNG_HEADER.length);
  }

  const fromDataUri = decodeBase64ImagePayload(`data:image/webp;base64,${Buffer.from(WEBP_HEADER).toString('base64')}`);
  assert.equal(fromDataUri.ok, true);
  if (fromDataUri.ok) {
    assert.equal(fromDataUri.mimeType, 'image/webp');
  }

  const badSvg = decodeBase64ImagePayload(
    `data:image/svg+xml;base64,${Buffer.from('<svg></svg>').toString('base64')}`
  );
  assert.equal(badSvg.ok, false);
});

test('isSafeThumbnailUrl, sanitizeThumbnailUrl, and filename allowlist guard against traversal and unsafe schemes', () => {
  assert.equal(isSafeThumbnailUrl(''), true);
  assert.equal(isSafeThumbnailUrl('/uploads/projects/proj-0123456789abcdef01234567.png'), true);
  assert.equal(isSafeThumbnailUrl('https://cdn.example.com/card.webp'), true);
  assert.equal(isSafeThumbnailUrl('/uploads/projects/../secret.png'), false);
  assert.equal(isSafeThumbnailUrl('javascript:alert(1)'), false);
  assert.equal(isSafeThumbnailUrl('data:image/png;base64,iVBOR'), false);
  assert.equal(isSafeThumbnailUrl(`https://cdn.example.com/${'a'.repeat(500)}`), false);

  assert.equal(
    sanitizeThumbnailUrl('/uploads/projects/proj-0123456789abcdef01234567.webp'),
    '/uploads/projects/proj-0123456789abcdef01234567.webp'
  );
  assert.equal(sanitizeThumbnailUrl('javascript:alert(1)'), null);

  assert.equal(sanitizeProjectImageSrc('/assets/mcp-showcase.png'), '/assets/mcp-showcase.png');
  assert.equal(
    sanitizeProjectImageSrc('/src/assets/images/pastel_mcp_nodes_1795623403621.jpg'),
    '/src/assets/images/pastel_mcp_nodes_1795623403621.jpg'
  );
  assert.equal(sanitizeProjectImageSrc('/assets/../etc/passwd.png'), null);

  assert.equal(isValidUploadedProjectImageFilename('proj-0123456789abcdef01234567.png'), true);
  assert.equal(isValidUploadedProjectImageFilename('../proj-0123456789abcdef.png'), false);
  assert.equal(isValidUploadedProjectImageFilename('proj-0123456789abcdef.svg'), false);
});
