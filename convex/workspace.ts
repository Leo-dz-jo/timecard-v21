import { query, mutation } from "./_generated/server";
import { v } from "convex/values";

/* The workspace is stored as real rows: one `users` row per person, one
   `attendance` row per punch, and so on. The app still thinks in one workspace
   object, so this file is the seam between the two:

   - `get`    assembles the workspace from the tables
   - `apply`  writes only the rows that changed (an offline queue sends these)
   - `replace` writes everything (first sync on a new device, or a restore) */

const TABLE_NAMES = [
  "departments",
  "users",
  "attendance",
  "shifts",
  "leave",
  "corrections",
  "swaps",
  "notifications",
  "announcements",
  "messages",
  "audit",
  "verifications",
] as const;

type TableName = (typeof TABLE_NAMES)[number];

/* Fields copied out of the record into real columns so they can be indexed and
   read in the dashboard. Everything else stays in `doc`. */
const COLUMNS: Record<TableName, string[]> = {
  departments: ["name"],
  users: ["name", "username", "email", "role", "status", "department"],
  attendance: ["userId", "date", "type", "status"],
  shifts: ["userId", "date", "start", "end"],
  leave: ["userId", "type", "status", "startDate", "endDate"],
  corrections: ["userId", "date", "status"],
  swaps: ["requesterId", "targetId", "date", "status"],
  notifications: ["userId", "title", "read"],
  announcements: ["title", "authorId", "date"],
  messages: ["name", "email"],
  audit: ["actorId", "action", "at"],
  verifications: ["email", "code", "expiresAt"],
};

const isTable = (name: string): name is TableName => (TABLE_NAMES as readonly string[]).includes(name);

function columnsFor(table: TableName, doc: Record<string, unknown> | null) {
  const out: Record<string, unknown> = {};
  for (const key of COLUMNS[table]) {
    const value = doc?.[key];
    if (value !== undefined && value !== null) out[key] = value;
  }
  return out;
}

/* Convex rejects `undefined`, so a record with a missing field must not carry
   the key at all. */
function clean<T extends Record<string, unknown>>(value: T) {
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) if (item !== undefined) out[key] = item;
  return out;
}

export const get = query({
  args: {},
  handler: async (ctx) => {
    const meta = await ctx.db
      .query("meta")
      .withIndex("by_key", (q) => q.eq("key", "main"))
      .first();
    if (!meta) return null;

    const settings = await ctx.db
      .query("settings")
      .withIndex("by_key", (q) => q.eq("key", "main"))
      .first();

    const workspace: Record<string, unknown> = { meta: meta.doc, settings: settings?.doc ?? null };
    for (const name of TABLE_NAMES) {
      const rows = await ctx.db.query(name as any).collect();
      workspace[name] = rows.map((row: any) => row.doc);
    }
    return workspace;
  },
});

export const apply = mutation({
  args: {
    meta: v.optional(v.any()),
    settings: v.optional(v.any()),
    upserts: v.array(v.object({ table: v.string(), id: v.string(), doc: v.any() })),
    deletes: v.array(v.object({ table: v.string(), id: v.string() })),
  },
  handler: async (ctx, args) => {
    if (args.meta !== undefined) {
      const existing = await ctx.db
        .query("meta")
        .withIndex("by_key", (q) => q.eq("key", "main"))
        .first();
      if (existing) await ctx.db.patch(existing._id, { doc: args.meta });
      else await ctx.db.insert("meta", { key: "main", doc: args.meta });
    }
    if (args.settings !== undefined) {
      const existing = await ctx.db
        .query("settings")
        .withIndex("by_key", (q) => q.eq("key", "main"))
        .first();
      if (existing) await ctx.db.patch(existing._id, { doc: args.settings });
      else await ctx.db.insert("settings", { key: "main", doc: args.settings });
    }

    for (const row of args.upserts) {
      if (!isTable(row.table)) continue;
      const existing = await ctx.db
        .query(row.table as any)
        .withIndex("by_id", (q: any) => q.eq("id", row.id))
        .first();
      const patch = { doc: row.doc, ...columnsFor(row.table, row.doc) };
      if (existing) await ctx.db.patch(existing._id, clean(patch));
      else await ctx.db.insert(row.table as any, clean({ id: row.id, ...patch }));
    }

    for (const row of args.deletes) {
      if (!isTable(row.table)) continue;
      const existing = await ctx.db
        .query(row.table as any)
        .withIndex("by_id", (q: any) => q.eq("id", row.id))
        .first();
      if (existing) await ctx.db.delete(existing._id);
    }

    return { upserted: args.upserts.length, deleted: args.deletes.length };
  },
});

export const replace = mutation({
  args: {
    meta: v.any(),
    settings: v.any(),
    tables: v.any(),
  },
  handler: async (ctx, args) => {
    const tables = (args.tables || {}) as Record<string, unknown[]>;

    for (const name of TABLE_NAMES) {
      const rows = await ctx.db.query(name as any).collect();
      for (const row of rows) await ctx.db.delete(row._id);
    }
    for (const key of ["meta", "settings"] as const) {
      const existing = await ctx.db
        .query(key)
        .withIndex("by_key", (q) => q.eq("key", "main"))
        .first();
      if (existing) await ctx.db.delete(existing._id);
    }

    await ctx.db.insert("meta", { key: "main", doc: args.meta });
    await ctx.db.insert("settings", { key: "main", doc: args.settings });

    let inserted = 0;
    for (const name of TABLE_NAMES) {
      for (const doc of tables[name] || []) {
        const row = doc as Record<string, unknown>;
        if (!row?.id) continue;
        await ctx.db.insert(name as any, clean({ id: String(row.id), doc: row, ...columnsFor(name, row) }));
        inserted += 1;
      }
    }
    return { inserted };
  },
});
