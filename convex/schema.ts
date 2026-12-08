import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/* One table per thing the app stores, one row per record — the same shape as
   the local database (js/schema.js). `doc` holds the full record so nothing is
   lost on the way there and back; the columns next to it are the fields worth
   querying and looking at in the dashboard.

   Kept deliberately permissive: the app validates rows itself (schema.js
   migrates and repairs them), and a record gaining a field must not make the
   cloud write fail. */

export default defineSchema({
  meta: defineTable({
    key: v.string(),
    doc: v.any(),
  }).index("by_key", ["key"]),

  settings: defineTable({
    key: v.string(),
    doc: v.any(),
  }).index("by_key", ["key"]),

  departments: defineTable({
    id: v.string(),
    doc: v.any(),
    name: v.optional(v.string()),
  }).index("by_id", ["id"]),

  users: defineTable({
    id: v.string(),
    doc: v.any(),
    name: v.optional(v.string()),
    username: v.optional(v.string()),
    email: v.optional(v.string()),
    role: v.optional(v.string()),
    status: v.optional(v.string()),
    department: v.optional(v.string()),
  })
    .index("by_id", ["id"])
    .index("by_username", ["username"])
    .index("by_department", ["department"]),

  attendance: defineTable({
    id: v.string(),
    doc: v.any(),
    userId: v.optional(v.string()),
    date: v.optional(v.string()),
    type: v.optional(v.string()),
    status: v.optional(v.string()),
  })
    .index("by_id", ["id"])
    .index("by_user_date", ["userId", "date"])
    .index("by_date", ["date"]),

  shifts: defineTable({
    id: v.string(),
    doc: v.any(),
    userId: v.optional(v.string()),
    date: v.optional(v.string()),
    start: v.optional(v.string()),
    end: v.optional(v.string()),
  })
    .index("by_id", ["id"])
    .index("by_user_date", ["userId", "date"]),

  leave: defineTable({
    id: v.string(),
    doc: v.any(),
    userId: v.optional(v.string()),
    type: v.optional(v.string()),
    status: v.optional(v.string()),
    startDate: v.optional(v.string()),
    endDate: v.optional(v.string()),
  })
    .index("by_id", ["id"])
    .index("by_user", ["userId"]),

  corrections: defineTable({
    id: v.string(),
    doc: v.any(),
    userId: v.optional(v.string()),
    date: v.optional(v.string()),
    status: v.optional(v.string()),
  })
    .index("by_id", ["id"])
    .index("by_status", ["status"]),

  swaps: defineTable({
    id: v.string(),
    doc: v.any(),
    requesterId: v.optional(v.string()),
    targetId: v.optional(v.string()),
    date: v.optional(v.string()),
    status: v.optional(v.string()),
  }).index("by_id", ["id"]),

  notifications: defineTable({
    id: v.string(),
    doc: v.any(),
    userId: v.optional(v.string()),
    title: v.optional(v.string()),
    read: v.optional(v.boolean()),
  })
    .index("by_id", ["id"])
    .index("by_user", ["userId"]),

  announcements: defineTable({
    id: v.string(),
    doc: v.any(),
    title: v.optional(v.string()),
    authorId: v.optional(v.string()),
    date: v.optional(v.string()),
  }).index("by_id", ["id"]),

  messages: defineTable({
    id: v.string(),
    doc: v.any(),
    name: v.optional(v.string()),
    email: v.optional(v.string()),
  }).index("by_id", ["id"]),

  audit: defineTable({
    id: v.string(),
    doc: v.any(),
    actorId: v.optional(v.string()),
    action: v.optional(v.string()),
    at: v.optional(v.string()),
  }).index("by_id", ["id"]),

  verifications: defineTable({
    id: v.string(),
    doc: v.any(),
    email: v.optional(v.string()),
    code: v.optional(v.string()),
    expiresAt: v.optional(v.string()),
  })
    .index("by_id", ["id"])
    .index("by_email", ["email"]),
});
