/* eslint-disable @typescript-eslint/no-explicit-any */
import { getKvCollection } from "./mongodb-client";

export interface SetOptions {
  ex?: number;
  nx?: boolean;
  xx?: boolean;
}

/**
 * MongoDB Native Key-Value & Document Store
 * Backed by MongoDB Atlas (`trinitymart_kv` collection with automatic TTL expiration).
 */
export class MongoKVStore {
  async ping(): Promise<string> {
    const col = await getKvCollection();
    await col.findOne({}, { projection: { _id: 1 } });
    return "PONG";
  }

  async get<T = any>(key: string): Promise<T | null> {
    const col = await getKvCollection();
    const doc = await col.findOne({ _id: key });
    if (!doc) return null;

    if (doc.expiresAt && new Date(doc.expiresAt).getTime() <= Date.now()) {
      await col.deleteOne({ _id: key });
      return null;
    }

    return doc.value as T;
  }

  async mget<T = any>(...keys: (string | string[])[]): Promise<(T | null)[]> {
    const flatKeys = keys.flat();
    if (flatKeys.length === 0) return [];

    const col = await getKvCollection();
    const docs = await col.find({ _id: { $in: flatKeys } }).toArray();
    const now = Date.now();
    const map = new Map<string, any>();

    for (const doc of docs) {
      if (doc.expiresAt && new Date(doc.expiresAt).getTime() <= now) {
        col.deleteOne({ _id: doc._id }).catch(() => {});
      } else {
        map.set(String(doc._id), doc.value);
      }
    }

    return flatKeys.map((k) => (map.has(k) ? (map.get(k) as T) : null));
  }

  async set(key: string, value: any, options?: SetOptions): Promise<string | null> {
    const col = await getKvCollection();
    const now = new Date();
    const expiresAt = options?.ex ? new Date(now.getTime() + options.ex * 1000) : undefined;

    const updateData: any = {
      value,
      type: "string",
      updatedAt: now,
    };

    if (expiresAt) {
      updateData.expiresAt = expiresAt;
    }

    if (options?.nx) {
      const existing = await col.findOne({ _id: key });
      if (existing) {
        if (existing.expiresAt && new Date(existing.expiresAt).getTime() <= Date.now()) {
          await col.deleteOne({ _id: key });
        } else {
          return null;
        }
      }

      try {
        const res = await col.updateOne(
          { _id: key },
          { $setOnInsert: updateData },
          { upsert: true }
        );
        return res.upsertedCount === 0 ? null : "OK";
      } catch (err: any) {
        if (err.code === 11000) return null;
        throw err;
      }
    }

    if (options?.xx) {
      const existing = await col.findOne({ _id: key });
      if (!existing || (existing.expiresAt && new Date(existing.expiresAt).getTime() <= Date.now())) {
        if (existing) await col.deleteOne({ _id: key });
        return null;
      }

      const updateDoc: any = { $set: updateData };
      if (!expiresAt) updateDoc.$unset = { expiresAt: "" };
      const res = await col.updateOne({ _id: key }, updateDoc);
      return res.matchedCount > 0 ? "OK" : null;
    }

    const updateDoc: any = { $set: updateData };
    if (!expiresAt) {
      updateDoc.$unset = { expiresAt: "" };
    }

    await col.updateOne({ _id: key }, updateDoc, { upsert: true });
    return "OK";
  }

  async del(...keys: (string | string[])[]): Promise<number> {
    const flatKeys = keys.flat();
    if (flatKeys.length === 0) return 0;

    const col = await getKvCollection();
    const res = await col.deleteMany({ _id: { $in: flatKeys } });
    return res.deletedCount;
  }

  async incr(key: string): Promise<number> {
    const col = await getKvCollection();
    const existing = await col.findOne({ _id: key });

    if (existing && existing.expiresAt && new Date(existing.expiresAt).getTime() <= Date.now()) {
      await col.deleteOne({ _id: key });
    }

    try {
      const res = await (col as any).findOneAndUpdate(
        { _id: key },
        {
          $inc: { value: 1 },
          $set: { type: "string", updatedAt: new Date() },
        },
        { upsert: true, returnDocument: "after" }
      );

      const val = (res as any)?.value;
      if (typeof val === "number") return val;
      if (val !== undefined && val !== null && !isNaN(Number(val))) return Number(val);
      return 1;
    } catch {
      const doc = await col.findOne({ _id: key });
      const current = Number(doc?.value) || 0;
      const next = current + 1;
      await col.updateOne(
        { _id: key },
        { $set: { value: next, type: "string", updatedAt: new Date() } },
        { upsert: true }
      );
      return next;
    }
  }

  async expire(key: string, seconds: number): Promise<number> {
    const col = await getKvCollection();
    const expiresAt = new Date(Date.now() + seconds * 1000);
    const res = await col.updateOne({ _id: key }, { $set: { expiresAt } });
    return res.matchedCount > 0 ? 1 : 0;
  }

  async ttl(key: string): Promise<number> {
    const col = await getKvCollection();
    const doc = await col.findOne({ _id: key });
    if (!doc) return -2;
    if (!doc.expiresAt) return -1;
    const rem = Math.ceil((new Date(doc.expiresAt).getTime() - Date.now()) / 1000);
    return rem > 0 ? rem : -2;
  }

  async hgetall<T = Record<string, any>>(key: string): Promise<T | null> {
    const col = await getKvCollection();
    const doc = await col.findOne({ _id: key });
    if (!doc) return null;

    if (doc.expiresAt && new Date(doc.expiresAt).getTime() <= Date.now()) {
      await col.deleteOne({ _id: key });
      return null;
    }

    return (doc.value || {}) as T;
  }

  async hset(key: string, fieldOrFields: string | Record<string, any>, value?: any): Promise<number> {
    const col = await getKvCollection();
    const fieldsToSet: Record<string, any> =
      typeof fieldOrFields === "string" ? { [fieldOrFields]: value } : (fieldOrFields || {});

    const existing = await col.findOne({ _id: key });
    let currentVal =
      existing && typeof existing.value === "object" && existing.value !== null && !Array.isArray(existing.value)
        ? existing.value
        : {};

    if (existing?.expiresAt && new Date(existing.expiresAt).getTime() <= Date.now()) {
      currentVal = {};
    }

    const merged = { ...currentVal, ...fieldsToSet };

    await col.updateOne(
      { _id: key },
      {
        $set: {
          value: merged,
          type: "hash",
          updatedAt: new Date(),
        },
      },
      { upsert: true }
    );

    return Object.keys(fieldsToSet).length;
  }

  async hincrby(key: string, field: string, increment: number): Promise<number> {
    const col = await getKvCollection();
    const existing = await col.findOne({ _id: key });

    if (
      !existing ||
      typeof existing.value !== "object" ||
      existing.value === null ||
      Array.isArray(existing.value) ||
      (existing.expiresAt && new Date(existing.expiresAt).getTime() <= Date.now())
    ) {
      await col.updateOne(
        { _id: key },
        { $set: { value: { [field]: increment }, type: "hash", updatedAt: new Date() } },
        { upsert: true }
      );
      return increment;
    }

    try {
      const res = await (col as any).findOneAndUpdate(
        { _id: key },
        {
          $inc: { [`value.${field}`]: increment },
          $set: { type: "hash", updatedAt: new Date() },
        },
        { upsert: true, returnDocument: "after" }
      );

      const val = (res as any)?.value?.[field] ?? (res as any)?.[field];
      return typeof val === "number" ? val : Number(val || increment);
    } catch {
      const doc = await col.findOne({ _id: key });
      const current = Number(doc?.value?.[field]) || 0;
      const next = current + increment;
      await col.updateOne(
        { _id: key },
        { $set: { [`value.${field}`]: next, type: "hash", updatedAt: new Date() } },
        { upsert: true }
      );
      return next;
    }
  }

  async sadd(key: string, ...members: (string | string[])[]): Promise<number> {
    const flatMembers = members.flat().filter(Boolean).map(String);
    if (flatMembers.length === 0) return 0;

    const col = await getKvCollection();
    const existing = await col.findOne({ _id: key });

    if (!existing || !Array.isArray(existing.value) || (existing.expiresAt && new Date(existing.expiresAt).getTime() <= Date.now())) {
      const unique = Array.from(new Set(flatMembers));
      await col.updateOne(
        { _id: key },
        { $set: { value: unique, type: "set", updatedAt: new Date() } },
        { upsert: true }
      );
      return unique.length;
    }

    await col.updateOne(
      { _id: key },
      {
        $addToSet: { value: { $each: flatMembers } } as any,
        $set: { type: "set", updatedAt: new Date() },
      },
      { upsert: true }
    );
    return flatMembers.length;
  }

  async srem(key: string, ...members: (string | string[])[]): Promise<number> {
    const flatMembers = members.flat().filter(Boolean).map(String);
    if (flatMembers.length === 0) return 0;

    const col = await getKvCollection();
    await col.updateOne(
      { _id: key },
      { $pull: { value: { $in: flatMembers } as any } }
    );
    return flatMembers.length;
  }

  async smembers<T = string[]>(key: string): Promise<T> {
    const col = await getKvCollection();
    const doc = await col.findOne({ _id: key });
    if (!doc || !Array.isArray(doc.value)) return [] as unknown as T;
    if (doc.expiresAt && new Date(doc.expiresAt).getTime() <= Date.now()) {
      await col.deleteOne({ _id: key });
      return [] as unknown as T;
    }
    return doc.value.map(String) as unknown as T;
  }

  async sismember(key: string, member: string): Promise<number> {
    const col = await getKvCollection();
    const doc = await col.findOne({ _id: key, value: String(member) });
    if (!doc) return 0;
    if (doc.expiresAt && new Date(doc.expiresAt).getTime() <= Date.now()) {
      await col.deleteOne({ _id: key });
      return 0;
    }
    return 1;
  }

  async keys(pattern: string = "*"): Promise<string[]> {
    const col = await getKvCollection();
    let regex: RegExp;
    if (pattern === "*") {
      regex = /.*/;
    } else {
      const regStr = "^" + pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$";
      regex = new RegExp(regStr);
    }

    const docs = await col
      .find({ _id: { $regex: regex } }, { projection: { _id: 1, expiresAt: 1 } })
      .toArray();
    const now = Date.now();
    return docs
      .filter((d) => !d.expiresAt || new Date(d.expiresAt).getTime() > now)
      .map((d) => String(d._id));
  }

  async lrange(key: string, start: number, stop: number): Promise<string[]> {
    const col = await getKvCollection();
    const doc = await col.findOne({ _id: key });
    if (!doc || !Array.isArray(doc.value)) return [];
    if (doc.expiresAt && new Date(doc.expiresAt).getTime() <= Date.now()) {
      await col.deleteOne({ _id: key });
      return [];
    }
    const list = doc.value;
    const end = stop === -1 ? list.length : stop + 1;
    return list.slice(start, end).map(String);
  }

  async rpush(key: string, ...items: (string | string[])[]): Promise<number> {
    const flatItems = items.flat();
    if (flatItems.length === 0) return 0;

    const col = await getKvCollection();
    await col.updateOne(
      { _id: key },
      {
        $push: { value: { $each: flatItems } as any },
        $set: { type: "list", updatedAt: new Date() },
      },
      { upsert: true }
    );
    return flatItems.length;
  }
}

export const mongoStore = new MongoKVStore();
export default mongoStore;
