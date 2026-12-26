/**
 * Sanitization and Security Helpers
 * Protects against XSS, SQL injection, NoSQL operator injection, ReDoS, and prototype pollution.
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

const DANGEROUS_OBJECT_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const SQLI_PATTERNS: RegExp[] = [
  /(?:\bunion\b\s+(?:\ball\b\s+)?\bselect\b)/i,
  /(?:\bselect\b[\s\S]{1,40}\bfrom\b[\s\S]{1,40}(?:\bwhere\b|\binformation_schema\b|\busers\b|\borders\b))/i,
  /(?:['"`]\s*(?:\bor\b|\band\b)\s*['"`]?\d+['"`]?\s*=\s*['"`]?\d+['"`]?)/i,
  /(?:['"`]\s*(?:\bor\b|\band\b)\s*['"`]?[a-z0-9_]+['"`]?\s*=\s*['"`]?[a-z0-9_]+['"`]?)/i,
  /(?:;\s*(?:\bdrop\b|\bdelete\b|\btruncate\b|\balter\b|\binsert\b|\bupdate\b|\bexec\b|\bexecute\b)\b)/i,
  /(?:\bwaitfor\s+delay\b|\bbenchmark\s*\(|\bsleep\s*\(\s*\d+\s*\))/i,
  /(?:\binformation_schema\b|\bxp_cmdshell\b|\bload_file\s*\(|\binto\s+outfile\b)/i,
  /(?:\/\*[\s\S]*?\*\/\s*(?:\bselect\b|\bunion\b|\bdrop\b|\bdelete\b))/i,
];

const XSS_PATTERNS: RegExp[] = [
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

/**
 * Escapes unsafe HTML characters to prevent XSS attacks.
 */
export function escapeHtml(str: string | null | undefined): string {
  if (str === null || str === undefined) return "";
  return String(str).replace(/[&<>"'`=\/]/g, (char) => HTML_ENTITY_MAP[char] || char);
}

/**
 * Escapes special characters for safe literal regex matching (prevents ReDoS).
 */
export function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Strips HTML tags and control handlers from a string.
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
 * Detects SQL injection attack signatures inside string inputs or query params.
 */
export function hasSqlInjectionPattern(str: string | null | undefined): boolean {
  if (!str || typeof str !== "string") return false;
  return SQLI_PATTERNS.some((pattern) => pattern.test(str));
}

/**
 * Detects common malicious XSS, SQLi, or NoSQL operator injection payloads.
 * Also treats non-string objects passed where a string/primitive is expected as suspicious.
 */
export function isSuspiciousPayload(input: unknown): boolean {
  if (input === null || input === undefined) return false;
  if (typeof input === "object") {
    return true;
  }
  if (typeof input !== "string") return false;
  if (!input.trim()) return false;

  if (XSS_PATTERNS.some((pattern) => pattern.test(input))) return true;
  if (hasSqlInjectionPattern(input)) return true;

  // Detect MongoDB / NoSQL operator syntax embedded inside strings or URL queries
  if (/(?:^\s*\$[a-z]+|\[\s*\$[a-z]+\s*\])/i.test(input)) return true;

  return false;
}

/**
 * Recursively inspects any parsed JSON body or nested object/array for:
 * - MongoDB operator keys starting with `$` (e.g. `$ne`, `$gt`, `$where`, `$regex`)
 * - Prototype pollution keys (`__proto__`, `constructor`, `prototype`)
 * - SQL injection or XSS strings anywhere in values
 * - Excessive nesting depth or array flood
 */
export function detectInjectionInPayload(
  value: unknown,
  options?: { allowKeysStartingWithDollar?: boolean; maxDepth?: number },
  depth: number = 0
): { unsafe: boolean; reason?: string } {
  const maxDepth = options?.maxDepth ?? 8;
  if (depth > maxDepth) {
    return { unsafe: true, reason: "Payload nesting depth exceeded." };
  }

  if (value === null || value === undefined) {
    return { unsafe: false };
  }

  if (typeof value === "string") {
    if (value.length > 20000) {
      return { unsafe: true, reason: "Field exceeds maximum permitted size." };
    }
    if (hasSqlInjectionPattern(value)) {
      return { unsafe: true, reason: "SQL injection pattern detected." };
    }
    if (XSS_PATTERNS.some((p) => p.test(value))) {
      return { unsafe: true, reason: "Unsafe script/HTML payload detected." };
    }
    return { unsafe: false };
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return { unsafe: false };
  }

  if (Array.isArray(value)) {
    if (value.length > 250) {
      return { unsafe: true, reason: "Array payload exceeds maximum permitted length." };
    }
    for (const item of value) {
      const check = detectInjectionInPayload(item, options, depth + 1);
      if (check.unsafe) return check;
    }
    return { unsafe: false };
  }

  if (typeof value === "object") {
    const keys = Object.keys(value as Record<string, unknown>);
    if (keys.length > 100) {
      return { unsafe: true, reason: "Object contains too many properties." };
    }
    for (const k of keys) {
      if (DANGEROUS_OBJECT_KEYS.has(k)) {
        return { unsafe: true, reason: `Prohibited key "${k}" detected.` };
      }
      if (!options?.allowKeysStartingWithDollar && k.startsWith("$")) {
        return { unsafe: true, reason: `NoSQL operator key "${k}" is prohibited.` };
      }
      const check = detectInjectionInPayload(
        (value as Record<string, unknown>)[k],
        options,
        depth + 1
      );
      if (check.unsafe) return check;
    }
  }

  return { unsafe: false };
}

/**
 * Recursively strips `$`-prefixed MongoDB operator keys and prototype-pollution keys
 * from untrusted JSON objects before any processing or storage.
 */
export function stripDangerousKeys<T = unknown>(value: T, depth: number = 0): T {
  if (depth > 8 || value === null || value === undefined || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 250).map((item) => stripDangerousKeys(item, depth + 1)) as unknown as T;
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (DANGEROUS_OBJECT_KEYS.has(k) || k.startsWith("$")) continue;
    clean[k] = stripDangerousKeys(v, depth + 1);
  }
  return clean as T;
}

/**
 * Strictly coerces primitive string inputs and rejects objects/arrays (never returns "[object Object]").
 */
export function safeString(val: unknown, maxLength: number = 255): string {
  if (typeof val !== "string") return "";
  return sanitizeText(val, maxLength);
}

/**
 * Cleans user-provided text for safe database storage and display:
 * 1. Strips tags
 * 2. Removes control characters
 * 3. Truncates length
 */
export function sanitizeText(str: string | null | undefined, maxLength: number = 255): string {
  if (!str || typeof str !== "string") return "";
  const cleaned = stripHtmlTags(str)
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, "")
    .trim();
  return cleaned.slice(0, maxLength);
}
