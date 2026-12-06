import { adminAuthConfigured, authenticateAdmin } from "../lib/_auth.js";
import { database } from "../lib/_database.js";
import { fail, methodNotAllowed, ok, publicError } from "../lib/_http.js";
import type { ApiRequest, ApiResponse } from "../lib/_http.js";

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "GET") return methodNotAllowed(res, ["GET"]);
  if (!adminAuthConfigured() || !authenticateAdmin(req)) return fail(res, 401, "Sign in to view management reports.");
  const resource = typeof req.query?.resource === "string" ? req.query.resource : "reports";
  try {
    const sql = database();
    await sql`CREATE TABLE IF NOT EXISTS order_audit_log (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      actor_email TEXT NOT NULL,
      action TEXT NOT NULL,
      details JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
    if (resource === "activity") {
      const activity = await sql`SELECT id::text AS id, order_id AS "orderId", actor_email AS "actorEmail", action, details, created_at AS "createdAt" FROM order_audit_log ORDER BY created_at DESC LIMIT 200`;
      return ok(res, { activity });
    }
    if (resource === "customers") {
      const customers = await sql`SELECT customer_name AS "customerName", phone, COUNT(*)::int AS "orderCount", COALESCE(SUM(total_rand),0)::numeric(12,2) AS "lifetimeSpend", MAX(created_at) AS "lastOrderAt" FROM orders GROUP BY customer_name, phone ORDER BY MAX(created_at) DESC LIMIT 200`;
      return ok(res, { customers });
    }
    if (resource === "reports") {
      const totals = await sql`SELECT COUNT(*)::int AS "totalOrders",
        COUNT(*) FILTER (WHERE created_at >= date_trunc('day', NOW()))::int AS "todayOrders",
        COALESCE(SUM(total_rand) FILTER (WHERE created_at >= date_trunc('day', NOW()) AND status <> 'cancelled'),0)::numeric(12,2) AS "todayRevenue",
        COALESCE(SUM(total_rand) FILTER (WHERE status <> 'cancelled'),0)::numeric(12,2) AS "allRevenue",
        COUNT(*) FILTER (WHERE status = 'completed' AND created_at >= date_trunc('day', NOW()))::int AS "completedToday",
        COUNT(*) FILTER (WHERE payment_status = 'paid')::int AS "paidOrders",
        COUNT(*) FILTER (WHERE payment_status = 'awaiting_verification')::int AS "awaitingPayments",
        COUNT(*) FILTER (WHERE payment_status = 'unpaid')::int AS "unpaidOrders"
        FROM orders` as { totalOrders:number; todayOrders:number; todayRevenue:number|string; allRevenue:number|string; completedToday:number; paidOrders:number; awaitingPayments:number; unpaidOrders:number }[];
      const daily = await sql`SELECT date_trunc('day',created_at)::date::text AS day, COUNT(*)::int AS orders,
        COALESCE(SUM(total_rand) FILTER (WHERE status <> 'cancelled'),0)::numeric(12,2) AS revenue
        FROM orders WHERE created_at >= NOW() - INTERVAL '14 days'
        GROUP BY date_trunc('day',created_at)::date ORDER BY day ASC`;
      return ok(res, { summary: totals[0], daily });
    }
    return fail(res, 400, "Unknown management resource.");
  } catch (error) { return publicError(res, error); }
}
