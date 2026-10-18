import { Redis } from "@upstash/redis";

export const MAINTENANCE_REDIS_KEY = "trinitymart_maintenance_mode";

export interface MaintenanceConfig {
  enabled: boolean;
  reason?: string;
  updatedAt: string;
  updatedBy?: string;
}

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

// In-memory cache for ultra-fast checks (5s TTL)
let cachedConfig: MaintenanceConfig | null = null;
let lastFetchTime = 0;
const CACHE_TTL_MS = 3000;

/**
 * Retrieves the current maintenance status from Redis with short in-memory caching.
 */
export async function getMaintenanceConfig(): Promise<MaintenanceConfig> {
  const now = Date.now();
  if (cachedConfig && now - lastFetchTime < CACHE_TTL_MS) {
    return cachedConfig;
  }

  try {
    const raw = await redis.get<MaintenanceConfig | string>(MAINTENANCE_REDIS_KEY);
    let config: MaintenanceConfig;

    if (!raw) {
      config = {
        enabled: false,
        reason: "Normal operations",
        updatedAt: new Date().toISOString(),
      };
    } else if (typeof raw === "string") {
      try {
        config = JSON.parse(raw);
      } catch {
        config = {
          enabled: raw === "true" || raw === "1",
          reason: "Emergency Maintenance",
          updatedAt: new Date().toISOString(),
        };
      }
    } else {
      config = raw;
    }

    cachedConfig = config;
    lastFetchTime = now;
    return config;
  } catch (err) {
    console.warn("[MAINTENANCE] Error fetching maintenance mode from Redis, using fallback:", err);
    return cachedConfig || {
      enabled: false,
      reason: "Fallback",
      updatedAt: new Date().toISOString(),
    };
  }
}

/**
 * Saves maintenance configuration to Redis.
 */
export async function setMaintenanceConfig(
  enabled: boolean,
  reason: string = "Emergency maintenance & security audit in progress"
): Promise<MaintenanceConfig> {
  const config: MaintenanceConfig = {
    enabled,
    reason: reason.trim() || (enabled ? "Under scheduled security maintenance" : "Normal operations"),
    updatedAt: new Date().toISOString(),
  };

  try {
    await redis.set(MAINTENANCE_REDIS_KEY, config);
    cachedConfig = config;
    lastFetchTime = Date.now();
  } catch (err) {
    console.error("[MAINTENANCE] Failed to save maintenance mode to Redis:", err);
    throw err;
  }

  return config;
}

/**
 * Fast boolean check if the storefront is offline.
 */
export async function isStorefrontOffline(): Promise<boolean> {
  const config = await getMaintenanceConfig();
  return Boolean(config.enabled);
}
