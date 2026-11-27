import { mongoStore } from "@/lib/mongodb-store";

export const MAINTENANCE_MONGO_KEY = "trinitymart_maintenance_mode";

export interface MaintenanceConfig {
  enabled: boolean;
  reason?: string;
  updatedAt: string;
  updatedBy?: string;
}

let cachedConfig: MaintenanceConfig | null = null;
let lastFetchTime = 0;
const CACHE_TTL_MS = 3000;

/**
 * Retrieves the current maintenance status from MongoDB with short in-memory caching.
 */
export async function getMaintenanceConfig(): Promise<MaintenanceConfig> {
  const now = Date.now();
  if (cachedConfig && now - lastFetchTime < CACHE_TTL_MS) {
    return cachedConfig;
  }

  try {
    const raw = await mongoStore.get<MaintenanceConfig | string>(MAINTENANCE_MONGO_KEY);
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
    console.warn("[MAINTENANCE] Error fetching maintenance mode from MongoDB, using fallback:", err);
    return cachedConfig || {
      enabled: false,
      reason: "Fallback",
      updatedAt: new Date().toISOString(),
    };
  }
}

/**
 * Saves maintenance configuration to MongoDB.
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
    await mongoStore.set(MAINTENANCE_MONGO_KEY, config);
    cachedConfig = config;
    lastFetchTime = Date.now();
  } catch (err) {
    console.error("[MAINTENANCE] Failed to save maintenance mode to MongoDB:", err);
    throw err;
  }

  return config;
}

export async function isStorefrontOffline(): Promise<boolean> {
  const config = await getMaintenanceConfig();
  return Boolean(config.enabled);
}
