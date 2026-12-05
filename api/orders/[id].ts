import {
  adminAuthConfigured,
  authenticateAdmin,
  requireSameOrigin,
} from "../lib/_auth.js";
import { database, toOrder, type OrderRow } from "../lib/_database.js";
import {
  fail,
  methodNotAllowed,
  ok,
  publicError,
  requestBody,
} from "../lib/_http.js";
import type { ApiRequest, ApiResponse } from "../lib/_http.js";

const statuses = new Set([
  "new",
  "confirmed",
  "preparing",
  "ready",
  "completed",
  "cancelled",
]);

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "PATCH") return methodNotAllowed(res, ["PATCH"]);
  if (!requireSameOrigin(req, res)) return;
  if (!adminAuthConfigured()) {
    return fail(res, 503, "Admin access is not configured yet.");
  }
  if (!authenticateAdmin(req)) {
    return fail(res, 401, "Sign in to update order status.");
  }

  const id = req.query?.id;
  const orderId = Array.isArray(id) ? id[0] : id;
  const body = requestBody(req.body);
  const status = body?.status;
  if (!orderId || typeof status !== "string" || !statuses.has(status)) {
    return fail(res, 400, "Choose a valid order status.");
  }

  try {
    const sql = database();
    const rows = (await sql`
      UPDATE orders
      SET status = ${status}, updated_at = NOW()
      WHERE id = ${orderId}
      RETURNING id, customer_name, phone, item_name, unit_price_rand,
        deal_id, flavour, quantity, total_rand, notes, status, created_at
    `) as OrderRow[];
    if (!rows[0]) return fail(res, 404, "Order not found.");
    const messages: Record<string,string> = { confirmed: "Your order has been confirmed by Grill Craft.", preparing: "Your food is now being prepared on the grill.", ready: "Your order is ready for collection or delivery.", completed: "Your order has been completed. Enjoy!", cancelled: "Your order has been cancelled. Please contact Grill Craft if you need help.", new: "Your order has been received by Grill Craft." };
    await sql`INSERT INTO order_events (order_id, event_type, message) VALUES (${orderId}, ${status}, ${messages[status]})`;
    return ok(res, { order: toOrder(rows[0]) });
  } catch (error) {
    return publicError(res, error);
  }
}
