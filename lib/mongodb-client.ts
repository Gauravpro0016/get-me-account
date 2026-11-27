/* eslint-disable @typescript-eslint/no-explicit-any */
import { MongoClient, MongoClientOptions, Db, Collection } from "mongodb";
import dns from "dns";
import fs from "fs";
import path from "path";

declare global {
  var _mongoClientPromise: Promise<MongoClient> | undefined;
  var _mongoResolvedUriMap: Record<string, string> | undefined;
  var _mongoEnvCache: { uri?: string; checkedAt: number } | undefined;
}

function readEnvLocalMongoUri(): string | undefined {
  try {
    const envPath = path.join(process.cwd(), ".env.local");
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, "utf-8");
      for (const line of content.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith("#")) {
          const idx = trimmed.indexOf("=");
          if (idx !== -1) {
            const k = trimmed.substring(0, idx).trim();
            if (k === "MONGODB_URI" || k === "MONGO_URI") {
              const val = trimmed.substring(idx + 1).trim();
              return val.replace(/^["']|["']$/g, "");
            }
          }
        }
      }
    }
  } catch {}
  return undefined;
}

export function getMongoDbUri(): string | undefined {
  const envVal = (process.env.MONGODB_URI || process.env.MONGO_URI)
    ?.trim()
    .replace(/^["']|["']$/g, "");

  if (process.env.VERCEL || process.env.NODE_ENV === "production") {
    if (envVal) return envVal;
  }

  const now = Date.now();
  if (!global._mongoEnvCache || now - global._mongoEnvCache.checkedAt > 5000) {
    global._mongoEnvCache = {
      uri: readEnvLocalMongoUri()?.trim().replace(/^["']|["']$/g, ""),
      checkedAt: now,
    };
  }

  return global._mongoEnvCache.uri || envVal || undefined;
}

/**
 * Formats low-level MongoDB/TLS errors with actionable diagnostics.
 */
export function describeMongoError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err || "Unknown database error");
  if (
    msg.includes("SSL alert number 80") ||
    msg.includes("tlsv1 alert internal error") ||
    msg.includes("MongoServerSelectionError")
  ) {
    return `${msg} — Ensure MongoDB Atlas Network Access allows 0.0.0.0/0 for serverless deployments and that MONGODB_URI is valid.`;
  }
  return msg;
}

function isSrvDnsError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || "");
  return (
    msg.includes("querySrv") ||
    msg.includes("queryTxt") ||
    msg.includes("ECONNREFUSED") ||
    msg.includes("ESERVFAIL") ||
    msg.includes("ENOTFOUND")
  );
}

/**
 * Resolves a `mongodb+srv://` URI into a direct `mongodb://` replica-set URI
 * using an isolated DNS resolver (8.8.8.8 / 1.1.1.1) with DoH fallback when
 * the local OS DNS resolver refuses `_mongodb._tcp` SRV queries.
 */
async function resolveDirectMongoUri(rawUri: string): Promise<string> {
  if (!rawUri.startsWith("mongodb+srv://")) {
    return rawUri;
  }

  if (!global._mongoResolvedUriMap) {
    global._mongoResolvedUriMap = {};
  }
  if (global._mongoResolvedUriMap[rawUri]) {
    return global._mongoResolvedUriMap[rawUri];
  }

  try {
    const withoutProto = rawUri.slice("mongodb+srv://".length);
    const slashIdx = withoutProto.indexOf("/");
    const authority = slashIdx === -1 ? withoutProto : withoutProto.slice(0, slashIdx);
    const rest = slashIdx === -1 ? "" : withoutProto.slice(slashIdx + 1);

    const qIdx = rest.indexOf("?");
    const dbPath = qIdx === -1 ? rest : rest.slice(0, qIdx);
    const existingQuery = qIdx === -1 ? "" : rest.slice(qIdx + 1);

    const atIdx = authority.lastIndexOf("@");
    const creds = atIdx === -1 ? "" : `${authority.slice(0, atIdx)}@`;
    const host = atIdx === -1 ? authority : authority.slice(atIdx + 1);

    let hosts: string[] = [];
    let txtParams = "";

    try {
      const resolver = new dns.promises.Resolver();
      resolver.setServers(["8.8.8.8", "1.1.1.1"]);
      const srvRecords = await resolver.resolveSrv(`_mongodb._tcp.${host}`);
      hosts = srvRecords
        .sort((a, b) => a.priority - b.priority || b.weight - a.weight)
        .map((r) => `${r.name}:${r.port}`);
      try {
        const txtRecords = await resolver.resolveTxt(host);
        txtParams = txtRecords.flat().join("&");
      } catch {}
    } catch {
      const srvRes = await fetch(
        `https://dns.google/resolve?name=${encodeURIComponent(`_mongodb._tcp.${host}`)}&type=SRV`,
        { signal: AbortSignal.timeout(4000) }
      );
      const srvJson: any = await srvRes.json();
      if (Array.isArray(srvJson?.Answer)) {
        hosts = srvJson.Answer.map((ans: any) => {
          const parts = String(ans.data || "").trim().split(/\s+/);
          const port = parts[2] || "27017";
          const target = (parts[3] || "").replace(/\.$/, "");
          return target ? `${target}:${port}` : "";
        }).filter(Boolean);
      }

      try {
        const txtRes = await fetch(
          `https://dns.google/resolve?name=${encodeURIComponent(host)}&type=TXT`,
          { signal: AbortSignal.timeout(4000) }
        );
        const txtJson: any = await txtRes.json();
        if (Array.isArray(txtJson?.Answer)) {
          txtParams = txtJson.Answer.map((ans: any) =>
            String(ans.data || "").replace(/^"|"$/g, "")
          )
            .filter(Boolean)
            .join("&");
        }
      } catch {}
    }

    if (hosts.length > 0) {
      const params = new URLSearchParams(txtParams);
      params.set("tls", "true");
      if (existingQuery) {
        const extra = new URLSearchParams(existingQuery);
        extra.forEach((v, k) => params.set(k, v));
      }
      const directUri = `mongodb://${creds}${hosts.join(",")}/${dbPath || "trinitymart"}?${params.toString()}`;
      global._mongoResolvedUriMap[rawUri] = directUri;
      return directUri;
    }
  } catch (err) {
    console.warn("[MONGODB] Direct SRV pre-resolution fallback skipped:", err);
  }

  return rawUri;
}

function buildClientOptions(uri: string): MongoClientOptions {
  const isSrvOrTls = uri.startsWith("mongodb+srv://") || uri.includes("tls=true") || uri.includes("ssl=true");
  return {
    maxPoolSize: 10,
    minPoolSize: 0,
    maxIdleTimeMS: 15000,
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 5000,
    socketTimeoutMS: 30000,
    family: 4,
    autoSelectFamily: false,
    ...(isSrvOrTls ? { tls: true } : {}),
  };
}

export function isMongoDbConfigured(): boolean {
  return Boolean(getMongoDbUri());
}

let activeUri: string | null = null;

export async function getMongoClient(): Promise<MongoClient> {
  const rawUri = getMongoDbUri();
  if (!rawUri) {
    throw new Error(
      "MONGODB_URI is not set. Please add MONGODB_URI to your .env.local file or deployment environment."
    );
  }

  if (activeUri !== rawUri) {
    global._mongoClientPromise = undefined;
    activeUri = rawUri;
  }

  if (!global._mongoClientPromise) {
    global._mongoClientPromise = (async () => {
      // If a resolved URI is already cached for this process, use it right away
      const cachedDirect = global._mongoResolvedUriMap?.[rawUri];
      const primaryUri = cachedDirect || rawUri;

      const primaryClient = new MongoClient(primaryUri, buildClientOptions(primaryUri));
      try {
        return await primaryClient.connect();
      } catch (err) {
        await primaryClient.close().catch(() => {});

        // Local Windows DNS fallback: retry using isolated 8.8.8.8 / 1.1.1.1 / DoH SRV resolution
        if (!cachedDirect && rawUri.startsWith("mongodb+srv://") && isSrvDnsError(err)) {
          const directUri = await resolveDirectMongoUri(rawUri);
          if (directUri !== rawUri) {
            const fallbackClient = new MongoClient(directUri, buildClientOptions(directUri));
            return await fallbackClient.connect();
          }
        }
        throw new Error(describeMongoError(err));
      }
    })().catch((err) => {
      global._mongoClientPromise = undefined;
      throw err;
    });
  }

  return global._mongoClientPromise;
}

export async function getMongoDb(): Promise<Db> {
  const client = await getMongoClient();
  const uri = getMongoDbUri() || "";

  let dbName: string | undefined = undefined;
  try {
    const withoutProtocol = uri.replace(/^mongodb(\+srv)?:\/\/[^/]+\/?/, "");
    const candidate = withoutProtocol.split("?")[0]?.trim();
    if (candidate && candidate.length > 0) {
      dbName = candidate;
    }
  } catch {}

  const finalDbName = dbName || process.env.MONGODB_DB_NAME || "trinitymart";
  return client.db(finalDbName);
}

export interface KvDocument {
  _id: string;
  value: any;
  type: "string" | "hash" | "set" | "list";
  expiresAt?: Date;
  updatedAt: Date;
}

let indexInitialized = false;

export async function getKvCollection(): Promise<Collection<KvDocument>> {
  const db = await getMongoDb();
  const collection = db.collection<KvDocument>("trinitymart_kv");

  if (!indexInitialized) {
    indexInitialized = true;
    collection
      .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, sparse: true, background: true })
      .catch(() => {});
  }

  return collection;
}
