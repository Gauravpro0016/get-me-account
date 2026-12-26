import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const SCANNER_UA_REGEX =
  /(sqlmap|nikto|nessus|nuclei|masscan|zgrab|dirbuster|gobuster|wfuzz|havij|acunetix|arachni|netsparker|wpscan|metasploit|hydra)/i;

const QUERY_ATTACK_PATTERNS: RegExp[] = [
  /(?:\bunion\b\s+(?:\ball\b\s+)?\bselect\b)/i,
  /(?:\bselect\b[\s\S]{0,30}\bfrom\b[\s\S]{0,30}(?:\bwhere\b|\binformation_schema\b))/i,
  /(?:['"`]\s*(?:\bor\b|\band\b)\s*['"`]?\d+['"`]?\s*=\s*['"`]?\d+['"`]?)/i,
  /(?:;\s*(?:\bdrop\b|\bdelete\b|\btruncate\b|\balter\b|\bexec\b)\b)/i,
  /(?:\bwaitfor\s+delay\b|\bbenchmark\s*\(|\bsleep\s*\(\s*\d+\s*\))/i,
  /(?:<script|javascript:|onerror\s*=|onload\s*=)/i,
  /(?:\[\s*\$(?:ne|gt|gte|lt|lte|where|regex|expr|in|nin|or|and)\s*\]|\$where\b|__proto__|constructor\[)/i,
];

function decodeSafely(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function proxy(req: NextRequest) {
  const ua = req.headers.get("user-agent") || "";
  if (SCANNER_UA_REGEX.test(ua)) {
    return NextResponse.json(
      { error: "Automated security scanners are blocked." },
      { status: 403 }
    );
  }

  const rawUrl = req.nextUrl.pathname + req.nextUrl.search;
  if (rawUrl.length > 4096) {
    return NextResponse.json({ error: "Request URL too long." }, { status: 414 });
  }

  // Inspect query parameters & path for SQLi, XSS, and NoSQL operator injection
  const decodedSearch = decodeSafely(req.nextUrl.search);
  const decodedPath = decodeSafely(req.nextUrl.pathname);

  if (
    QUERY_ATTACK_PATTERNS.some(
      (pattern) => pattern.test(decodedSearch) || pattern.test(decodedPath)
    )
  ) {
    return NextResponse.json(
      { error: "Malicious query payload blocked." },
      { status: 400 }
    );
  }

  const response = NextResponse.next();
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "SAMEORIGIN");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.headers.set("X-DNS-Prefetch-Control", "off");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
