const UNSAFE_FILENAME_CHARS = /[<>:"/\\|?*\p{Cc}]/gu;

/**
 * Overwrites a mutable byte buffer with zeros to minimize residual sensitive data in heap memory.
 */
export function wipeByteBuffer(bytes: Uint8Array | undefined | null): void {
  if (bytes && bytes.byteLength > 0) {
    bytes.fill(0);
  }
}

/**
 * Strips path-traversal segments, directory separators, and control characters
 * from user-provided or archive filenames before exporting or downloading.
 */
export function sanitizeFilename(rawName: string, fallback = 'document.pdf'): string {
  const leaf = rawName.split(/[\\/]/).pop() ?? '';
  const cleaned = leaf
    .replace(/\.\.+/g, '.')
    .replace(UNSAFE_FILENAME_CHARS, '_')
    .trim()
    .replace(/^\.+/, '');
  return cleaned.length > 0 ? cleaned.slice(0, 180) : fallback;
}

/**
 * Guards against empty inputs or oversized payloads that could exhaust browser tab memory.
 */
export function assertBufferBounds(
  bytes: Uint8Array,
  filename: string,
  maxBytes = 250 * 1024 * 1024,
): void {
  if (!bytes || bytes.byteLength === 0) {
    throw new Error(`"${sanitizeFilename(filename)}" is empty (0 bytes).`);
  }
  if (bytes.byteLength > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    throw new Error(
      `"${sanitizeFilename(filename)}" exceeds the safe local memory limit of ${limitMb} MB.`,
    );
  }
}

/**
 * Verifies magic bytes rather than trusting client file extensions alone.
 */
export function assertMagicHeader(
  bytes: Uint8Array,
  kind: 'pdf' | 'zip' | 'png' | 'jpeg',
  filename: string,
): void {
  assertBufferBounds(bytes, filename);
  const safeName = sanitizeFilename(filename);

  if (kind === 'pdf') {
    const head = new TextDecoder('ascii').decode(bytes.subarray(0, 1024));
    if (!head.includes('%PDF-')) {
      throw new Error(`"${safeName}" does not contain a valid %PDF- header.`);
    }
    return;
  }

  if (kind === 'zip') {
    // OOXML (.docx, .xlsx, .pptx) and ZIP files begin with PK\x03\x04 (or empty/spanned PK signature)
    if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
      throw new Error(`"${safeName}" is not a valid ZIP/Office Open XML container.`);
    }
    return;
  }

  if (kind === 'png') {
    if (
      bytes.length < 8 ||
      bytes[0] !== 0x89 ||
      bytes[1] !== 0x50 ||
      bytes[2] !== 0x4e ||
      bytes[3] !== 0x47
    ) {
      throw new Error(`"${safeName}" is not a valid PNG image.`);
    }
    return;
  }

  if (kind === 'jpeg') {
    if (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
      throw new Error(`"${safeName}" is not a valid JPEG image.`);
    }
  }
}

// Elements whose content must be dropped entirely (not just the tags).
const DANGEROUS_BLOCK_TAGS =
  /<(script|style|iframe|object|template|noscript|svg|math)\b[^>]*>[\s\S]*?<\/\1[^>]*>/gi;
// Any remaining opening/closing tag of an element that can execute code, load content or navigate.
const DANGEROUS_SINGLE_TAGS =
  /<\/?(?:script|style|iframe|object|embed|frame|frameset|base|link|meta|form|svg|math|template|noscript|applet)\b[^>]*>/gi;
// The "<" that would open a dangerous tag, used for the final escaping pass.
const DANGEROUS_TAG_OPENER =
  /<(?=\s*\/?\s*(?:script|style|iframe|object|embed|frame|frameset|base|link|meta|form|svg|math|template|noscript|applet)\b)/gi;
// Event-handler attributes may follow whitespace, a slash or a quote: <svg/onload=...>
const EVENT_HANDLER_ATTR = /[\s/"']on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
// Executable URL schemes, allowing whitespace/control chars browsers ignore inside the scheme.
const DANGEROUS_URL_SCHEME =
  /(?:j[\s\0]*a[\s\0]*v[\s\0]*a|v[\s\0]*b)[\s\0]*s[\s\0]*c[\s\0]*r[\s\0]*i[\s\0]*p[\s\0]*t[\s\0]*:|data[\s\0]*:/gi;

/**
 * Strips script-capable elements, event handlers and executable URL schemes before
 * HTML is previewed (inside a sandboxed iframe) or converted to PDF text blocks.
 * Replacement repeats until the output is stable so nested payloads such as
 * "<scr<script>ipt>" cannot reassemble into a live tag.
 */
export function sanitizeHtmlForStaticRender(html: string): string {
  let current = html;
  for (let pass = 0; pass < 10; pass++) {
    const next = current
      .replace(DANGEROUS_BLOCK_TAGS, '')
      .replace(DANGEROUS_SINGLE_TAGS, '')
      .replace(EVENT_HANDLER_ATTR, ' ')
      .replace(DANGEROUS_URL_SCHEME, 'blocked:');
    if (next === current) break;
    current = next;
  }
  // Final guarantee: escape the "<" of any dangerous tag that survived. Replacing a single
  // character cannot reassemble a new tag, unlike multi-character removals above.
  return current.replace(DANGEROUS_TAG_OPENER, '&lt;');
}
