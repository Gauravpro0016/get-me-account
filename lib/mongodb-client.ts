/* eslint-disable @typescript-eslint/no-explicit-any */
import { MongoClient, Db, Collection } from "mongodb";
import dns from "dns";
import fs from "fs";
import path from "path";

// Prefer public DNS resolvers on Windows environments where 127.0.0.1 refuses SRV queries
try {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
  dns.promises.setServers(["8.8.8.8", "1.1.1.1"]);
} catch {}

declare global {
  var _mongoClientPromise: Promise<MongoClient> | undefined;
  var _mongoResolvedUriMap: Record<string, string> | undefined;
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
  const fromDisk = readEnvLocalMongoUri()?.trim().replace(/^["']|["']$/g, "");
  const envVal = (process.env.MONGODB_URI || process.env.MONGO_URI)?.trim().replace(/^["']|["']$/g, "");
  return fromDisk || envVal || undefined;
}

/**
 * Resolves any `mongodb+srv://` URI into a direct `mongodb://` replica-set URI
 * using an isolated DNS resolver (8.8.8.8 / 1.1.1.1) with DoH fallback so
 * Next.js server workers on Windows never fail with `querySrv ECONNREFUSED`.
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
      // DNS-over-HTTPS fallback if UDP 53 is blocked
      const srvRes = await fetch(
        `https://dns.google/resolve?name=${encodeURIComponent(`_mongodb._tcp.${host}`)}&type=SRV`,
        { signal: AbortSignal.timeout(5000) }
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
          { signal: AbortSignal.timeout(5000) }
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
      params.set("ssl", "true");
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
      const uri = await resolveDirectMongoUri(rawUri);
      const client = new MongoClient(uri, {
        maxPoolSize: 10,
        minPoolSize: 1,
        serverSelectionTimeoutMS: 10000,
        connectTimeoutMS: 10000,
        socketTimeoutMS: 45000,
      });
      return client.connect();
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
    try {
      await collection.createIndex(
        { expiresAt: 1 },
        { expireAfterSeconds: 0, sparse: true, background: true }
      );
      indexInitialized = true;
    } catch {
      indexInitialized = true;
    }
  }

  return collection;
}
