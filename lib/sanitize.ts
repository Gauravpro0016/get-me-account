/**
 * Sanitization and Security Helpers
 * Protects against XSS injection, malicious payload loops, and string tampering.
 */

const HTML_ENTITY_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#x27;",
  "/": "&#x2F;",
  "`": "&#x60;",
  "=": "&#x3D;",
};

/**
 * Escapes unsafe HTML characters to prevent XSS attacks.
 */
export function escapeHtml(str: string | null | undefined): string {
  if (str === null || str === undefined) return "";
  return String(str).replace(/[&<>"'`=\/]/g, (char) => HTML_ENTITY_MAP[char] || char);
}

/**
 * Strips HTML tags from a string.
 */
export function stripHtmlTags(str: string | null | undefined): string {
  if (!str) return "";
  return String(str)
    .replace(/<[^>]*>/g, "")
    .replace(/javascript:/gi, "")
    .replace(/onerror\s*=/gi, "")
    .replace(/onload\s*=/gi, "")
    .trim();
}

/**
 * Detects common malicious XSS and injection patterns like:
 * <img src=x onerror=document.title=1>
 * <script>
 * javascript:
 */
export function isSuspiciousPayload(str: string | null | undefined): boolean {
  if (!str || typeof str !== "string") return false;
  const lower = str.toLowerCase();

  const attackPatterns = [
    /<script[\s\S]*?>/i,
    /<\/script>/i,
    /<img[^>]+onerror/i,
    /<svg[^>]+onload/i,
    /<iframe/i,
    /onerror\s*=/i,
    /onload\s*=/i,
    /javascript:/i,
    /document\.title/i,
    /document\.cookie/i,
    /window\.location/i,
    /<body/i,
    /<style/i,
    /alert\s*\(/i,
    /eval\s*\(/i,
  ];

  return attackPatterns.some((pattern) => pattern.test(lower));
}

/**
 * Cleans user-provided text for safe database storage and display:
 * 1. Strips tags
 * 2. Truncates length
 * 3. Removes control characters
 */
export function sanitizeText(str: string | null | undefined, maxLength: number = 255): string {
  if (!str) return "";
  const cleaned = stripHtmlTags(str)
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, "") // remove control characters
    .trim();
  return cleaned.slice(0, maxLength);
}
