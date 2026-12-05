import { adminAuthConfigured, authenticateAdmin, requireSameOrigin } from "../lib/_auth.js";
import { database } from "../lib/_database.js";
import { fail, methodNotAllowed, ok, publicError } from "../lib/_http.js";
import type { ApiRequest, ApiResponse } from "../lib/_http.js";

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "GET") return methodNotAllowed(res, ["GET"]);
  if (!adminAuthConfigured()) return fail(res, 503, "Admin access is not configured.");
  if (!authenticateAdmin(req)) return fail(res, 401, "Sign in to view admin notifications.");
  try {
    const sql = database();
    const rows = await sql`
      SELECT e.id::text AS id, e.order_id AS "orderId", e.event_type AS type,
        e.message, e.created_at AS "createdAt", o.customer_name AS "customerName",
        o.item_name AS "itemName", o.quantity, o.total_rand AS "totalRand",
        o.status
      FROM order_events e
      INNER JOIN orders o ON o.id = e.order_id
      ORDER BY e.created_at DESC
      LIMIT 60
    `;
    return ok(res, { notifications: rows });
  } catch (error) {
    return publicError(res, error);
  }
}
