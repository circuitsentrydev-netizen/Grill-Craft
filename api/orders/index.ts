import { randomUUID, createHmac } from "node:crypto";
import { adminAuthConfigured, authenticateAdmin, requireSameOrigin } from "../lib/_auth.js";
import { database, toOrder, type OrderRow } from "../lib/_database.js";
import {
  fail,
  methodNotAllowed,
  ok,
  optionalText,
  publicError,
  requestBody,
  requiredText,
} from "../lib/_http.js";
import type { ApiRequest, ApiResponse } from "../lib/_http.js";

function customerSessionId(req: ApiRequest): string | null {
  const raw = req.cookies?.gc_customer_session || (typeof req.headers.cookie === "string" ? req.headers.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("gc_customer_session="))?.slice("gc_customer_session=".length) : undefined);
  const secret = process.env.SESSION_SECRET;
  if (!raw || !secret || secret.length < 32) return null;
  try { const [payload, signature] = decodeURIComponent(raw).split("."); if (!payload || !signature) return null; const expected = createHmac("sha256", secret).update(payload).digest("base64url"); if (signature.length !== expected.length || signature !== expected) return null; const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { id: string; exp: number }; return typeof session.id === "string" && session.exp > Date.now() ? session.id : null; } catch { return null; }
}

const menuItems: Record<string, { title: string; price: number }> = {
  quarter_chicken_chips: { title: "Quarter chicken & chips", price: 50 },
  half_chicken_chips: { title: "Half chicken & chips", price: 90 },
  full_chicken_chips: { title: "Full chicken & chips", price: 150 },
  smoked_sausage_chips: { title: "Juicy smoked sausage & chips", price: 35 },
  quarter_chicken_sausage_chips: { title: "Combo: quarter chicken, sausage & chips", price: 65 },
  half_chicken_two_sausages_chips: { title: "Half chicken, 2 sausages & chips", price: 120 },
  full_chicken_four_sausages_chips: { title: "Full chicken, 4 sausages & chips", price: 210 },
};

const flavours = new Set([
  "Mozambican Peri-Peri",
  "Moroccan",
]);

export default async function handler(req: ApiRequest, res: ApiResponse) {
  const resource = typeof req.query?.resource === "string" ? req.query.resource : "";
  if (req.method === "POST" && resource === "location") {
    if (!requireSameOrigin(req, res)) return;
    if (!adminAuthConfigured() || !authenticateAdmin(req)) return fail(res, 401, "Sign in as staff to share delivery location.");
    const body = requestBody(req.body);
    const orderId = requiredText(body?.orderId, 100);
    const latitude = Number(body?.latitude), longitude = Number(body?.longitude), accuracy = Number(body?.accuracy);
    if (!orderId || !Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180 || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 10000) return fail(res, 400, "A valid order and GPS position are required.");
    try {
      const sql = database();
      await sql`CREATE TABLE IF NOT EXISTS delivery_locations (order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE, latitude DOUBLE PRECISION NOT NULL, longitude DOUBLE PRECISION NOT NULL, accuracy_m DOUBLE PRECISION, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
      const exists = (await sql`SELECT id FROM orders WHERE id = ${orderId} LIMIT 1`) as { id: string }[];
      if (!exists.length) return fail(res, 404, "Order not found.");
      await sql`INSERT INTO delivery_locations(order_id,latitude,longitude,accuracy_m,updated_at) VALUES(${orderId},${latitude},${longitude},${accuracy},NOW()) ON CONFLICT(order_id) DO UPDATE SET latitude=EXCLUDED.latitude,longitude=EXCLUDED.longitude,accuracy_m=EXCLUDED.accuracy_m,updated_at=NOW()`;
      return ok(res, { success: true });
    } catch (error) { return publicError(res, error); }
  }
  if (req.method === "PATCH" && resource === "update") {
    if (!requireSameOrigin(req, res)) return;
    if (!adminAuthConfigured()) return fail(res, 503, "Admin access is not configured yet.");
    const admin = authenticateAdmin(req);
    if (!admin) return fail(res, 401, "Sign in to manage orders.");
    const orderId = requiredText(req.query?.id, 100);
    const body = requestBody(req.body);
    const statuses = new Set(["new", "confirmed", "preparing", "ready", "completed", "cancelled"]);
    const paymentStatuses = new Set(["paid", "unpaid", "awaiting_verification"]);
    const status = body?.status;
    const estimate = body?.estimatedWaitMinutes;
    const paymentStatus = body?.paymentStatus;
    const customerName = body?.customerName === undefined ? undefined : requiredText(body.customerName, 100);
    const phone = body?.phone === undefined ? undefined : requiredText(body.phone, 32);
    const itemName = body?.itemName === undefined ? undefined : requiredText(body.itemName, 100);
    const flavour = body?.flavour === undefined ? undefined : requiredText(body.flavour, 40);
    const quantity = body?.quantity === undefined ? undefined : Number(body.quantity);
    const unitPrice = body?.unitPriceRand === undefined ? undefined : Number(body.unitPriceRand);
    const deliveryType = body?.deliveryType;
    const deliveryAddress = body?.deliveryAddress === undefined ? undefined : optionalText(body.deliveryAddress, 500);
    const notes = body?.notes === undefined ? undefined : optionalText(body.notes, 1000);
    const hasEdit = ["customerName","phone","itemName","flavour","quantity","unitPriceRand","deliveryType","deliveryAddress","notes"].some(key => body?.[key] !== undefined);
    if (!orderId || (status !== undefined && (typeof status !== "string" || !statuses.has(status))) ||
      (estimate !== undefined && (!Number.isInteger(Number(estimate)) || Number(estimate) < 0 || Number(estimate) > 600)) ||
      (paymentStatus !== undefined && (typeof paymentStatus !== "string" || !paymentStatuses.has(paymentStatus))) ||
      (customerName !== undefined && !customerName) ||
      (phone !== undefined && (!phone || !/^\\+?[0-9()\\s.-]{7,32}$/.test(phone))) ||
      (itemName !== undefined && !itemName) || (flavour !== undefined && !flavour) ||
      (quantity !== undefined && (!Number.isInteger(quantity) || quantity < 1 || quantity > 20)) ||
      (unitPrice !== undefined && (!Number.isFinite(unitPrice) || unitPrice <= 0 || unitPrice > 100000)) ||
      (deliveryType !== undefined && !["delivery","pickup"].includes(String(deliveryType))) ||
      (deliveryType === "delivery" && !((deliveryAddress ?? "").trim().length >= 8)) ||
      (status === undefined && estimate === undefined && paymentStatus === undefined && !hasEdit)) {
      return fail(res, 400, "Check the order changes and try again.");
    }
    try {
      const sql = database();
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS estimated_wait_minutes INTEGER`;
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_type TEXT NOT NULL DEFAULT 'pickup'`;
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_address TEXT`;
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'unpaid'`;
      await sql`CREATE TABLE IF NOT EXISTS order_audit_log (id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE, actor_email TEXT NOT NULL, action TEXT NOT NULL, details JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
      let rows: (OrderRow & { estimated_wait_minutes: number | null; delivery_type: string; delivery_address: string | null; payment_status: string })[];
      rows = (await sql`UPDATE orders SET
        status = COALESCE(${status ?? null}, status),
        estimated_wait_minutes = CASE WHEN ${estimate !== undefined} THEN ${estimate === undefined ? null : Number(estimate)} ELSE estimated_wait_minutes END,
        payment_status = COALESCE(${paymentStatus ?? null}, payment_status),
        customer_name = COALESCE(${customerName ?? null}, customer_name),
        phone = COALESCE(${phone ?? null}, phone),
        item_name = COALESCE(${itemName ?? null}, item_name),
        flavour = COALESCE(${flavour ?? null}, flavour),
        quantity = COALESCE(${quantity ?? null}, quantity),
        unit_price_rand = COALESCE(${unitPrice ?? null}, unit_price_rand),
        total_rand = CASE WHEN ${quantity !== undefined || unitPrice !== undefined} THEN COALESCE(${quantity ?? null}, quantity) * COALESCE(${unitPrice ?? null}, unit_price_rand) ELSE total_rand END,
        delivery_type = COALESCE(${deliveryType ?? null}, delivery_type),
        delivery_address = CASE WHEN ${deliveryAddress !== undefined} THEN ${deliveryAddress ?? null} ELSE delivery_address END,
        notes = CASE WHEN ${notes !== undefined} THEN ${notes ?? null} ELSE notes END,
        updated_at = NOW()
        WHERE id = ${orderId}
        RETURNING id, customer_name, phone, item_name, unit_price_rand, deal_id, flavour, quantity, total_rand, notes, status, created_at, estimated_wait_minutes, delivery_type, delivery_address, payment_status`) as typeof rows;
      if (!rows[0]) return fail(res, 404, "Order not found.");
      const actions: string[] = [];
      if (status !== undefined) actions.push("status changed to " + status);
      if (estimate !== undefined) actions.push("estimated wait set to " + Number(estimate) + " minutes");
      if (paymentStatus !== undefined) actions.push("payment marked " + paymentStatus.replaceAll("_"," "));
      if (hasEdit) actions.push("order details edited");
      const message = actions.join("; ");
      await sql`INSERT INTO order_audit_log(order_id,actor_email,action,details) VALUES(${orderId},${admin.email},${message},${JSON.stringify(body)})`;
      await sql`INSERT INTO order_events(order_id,event_type,message) VALUES(${orderId},${paymentStatus !== undefined ? "payment" : hasEdit ? "edited" : status ?? "estimate"},${message})`;
      return ok(res, { order: { ...toOrder(rows[0]), paymentStatus: rows[0].payment_status } });
    } catch (error) { return publicError(res, error); }
  }
  if (req.method === "GET" && resource === "mine") {
    const customerId = customerSessionId(req);
    if (!customerId) return fail(res, 401, "Please sign in to view your orders.");
    try {
      const sql = database();
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_id TEXT`;
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS estimated_wait_minutes INTEGER`;
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_type TEXT NOT NULL DEFAULT 'pickup'`;
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_address TEXT`;
      const rows = await sql`SELECT id, customer_name AS "customerName", phone, item_name AS "itemName", flavour, quantity, total_rand AS "totalRand", status, payment_status AS "paymentStatus", created_at AS "createdAt", estimated_wait_minutes AS "estimatedWaitMinutes", delivery_type AS "deliveryType", delivery_address AS "deliveryAddress" FROM orders WHERE customer_id = ${customerId} ORDER BY created_at DESC LIMIT 100`;
      return ok(res, { orders: rows });
    } catch (error) { return publicError(res, error); }
  }
  if (req.method === "GET" && resource === "track") {
    const id = requiredText(req.query?.id, 100);
    const phone = requiredText(req.query?.phone, 32);
    if (!id || !phone) return fail(res, 400, "Enter your order reference and phone number.");
    try {
      const sql = database();
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS estimated_wait_minutes INTEGER`;
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_type TEXT NOT NULL DEFAULT 'pickup'`;
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_address TEXT`;
      const rows = (await sql`SELECT id, customer_id, customer_name, phone, item_name, unit_price_rand, deal_id, flavour, quantity, total_rand, notes, status, created_at, payment_status, sauce_option, estimated_wait_minutes, delivery_type, delivery_address FROM orders WHERE id = ${id} AND phone = ${phone} LIMIT 1`) as (OrderRow & { payment_status: string; sauce_option: string; estimated_wait_minutes: number | null; delivery_type: string; delivery_address: string | null })[];
      if (!rows[0]) return fail(res, 404, "We couldn't find an order with those details.");
      const events = await sql`SELECT event_type, message, created_at FROM order_events WHERE order_id = ${id} ORDER BY created_at ASC`;
      await sql`CREATE TABLE IF NOT EXISTS delivery_locations (order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE, latitude DOUBLE PRECISION NOT NULL, longitude DOUBLE PRECISION NOT NULL, accuracy_m DOUBLE PRECISION, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
      const locations = (await sql`SELECT latitude,longitude,accuracy_m AS accuracy,updated_at AS "updatedAt" FROM delivery_locations WHERE order_id=${id} LIMIT 1`) as { latitude: number; longitude: number; accuracy: number; updatedAt: Date | string }[];
      const order = rows[0];
      return ok(res, { order: { id: order.id, itemName: order.item_name, flavour: order.flavour, quantity: Number(order.quantity), totalRand: Number(order.total_rand), status: order.status, paymentStatus: order.payment_status, sauceOption: order.sauce_option, estimatedWaitMinutes: order.estimated_wait_minutes, deliveryType: order.delivery_type, deliveryAddress: order.delivery_address, createdAt: new Date(order.created_at).toISOString() }, events, deliveryLocation: locations[0] || null });
    } catch (error) { return publicError(res, error); }
  }
  if (req.method === "GET") {
    if (!adminAuthConfigured()) {
      return fail(res, 503, "Admin access is not configured yet.");
    }
    if (!authenticateAdmin(req)) {
      return fail(res, 401, "Sign in to view orders.");
    }
    try {
      const sql = database();
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS estimated_wait_minutes INTEGER`;
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_type TEXT NOT NULL DEFAULT 'pickup'`;
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_address TEXT`;
      const rows = (await sql`
        SELECT id, customer_id, customer_name, phone, item_name, unit_price_rand, deal_id,
          flavour, quantity, total_rand, notes, status, created_at, estimated_wait_minutes, delivery_type, delivery_address
        FROM orders
        ORDER BY created_at DESC
        LIMIT 250
      `) as OrderRow[];
      return ok(res, { orders: rows.map((row) => ({ ...toOrder(row), paymentStatus: (row as OrderRow & { payment_status?: string }).payment_status ?? 'unpaid', estimatedWaitMinutes: row.estimated_wait_minutes ?? null, deliveryType: row.delivery_type ?? 'pickup', deliveryAddress: row.delivery_address ?? null })) });
    } catch (error) {
      return publicError(res, error);
    }
  }

  if (req.method !== "POST") return methodNotAllowed(res, ["GET", "POST"]);
  const customerId = customerSessionId(req);
  if (!customerId) return fail(res, 401, "Create an account or sign in before placing an order.");
  const body = requestBody(req.body);
  const customerName = requiredText(body?.customerName, 100);
  const phone = requiredText(body?.phone, 32);
  const flavour = requiredText(body?.flavour, 40);
  const notes = optionalText(body?.notes, 1000);
  const dealId = optionalText(body?.dealId, 100);
  const menuItemKey = optionalText(body?.menuItemKey, 64);
  const sauceOption = body?.sauceOption === "smothered" ? "smothered" : "none";
  const paymentMethod = typeof body?.paymentMethod === "string" ? body.paymentMethod : "in_person";
  const allowedPayments = new Set(["in_person", "delivery", "pickup", "bank_transfer"]);
  if (paymentMethod === "yoco") return fail(res, 409, "Yoco online payments are coming soon. Please choose another payment method.");
  if (!allowedPayments.has(paymentMethod)) return fail(res, 400, "Choose a valid payment method.");
  const paymentStatus = paymentMethod === "bank_transfer" ? "awaiting_transfer" : "pay_on_" + paymentMethod;
  const paymentProvider = paymentMethod === "bank_transfer" ? "bank_transfer" : "manual";
  const paymentReference = paymentMethod;
  const deliveryAddress = optionalText(body?.deliveryAddress, 500);
  if (paymentMethod === 'delivery' && (!deliveryAddress || deliveryAddress.trim().length < 8)) return fail(res, 400, 'Enter the full delivery address before placing your order.');
  const deliveryType = paymentMethod === 'delivery' ? 'delivery' : 'pickup';
  const quantity = Number(body?.quantity);

  if (
    !customerName ||
    !phone ||
    !/^\+?[0-9()\s.-]{7,32}$/.test(phone) ||
    !flavour ||
    !flavours.has(flavour) ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > 20 ||
    notes === undefined ||
    dealId === undefined ||
    menuItemKey === undefined
  ) {
    return fail(res, 400, "Check the order details and try again.");
  }

  try {
    const sql = database();
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_id TEXT`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_type TEXT NOT NULL DEFAULT 'pickup'`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_address TEXT`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS estimated_wait_minutes INTEGER`;
    await sql`ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_payment_status_check`;
    const id = randomUUID();
    let selectedMenuItem: { title: string; price: number } | null = null;
    if (menuItemKey) {
      await sql`CREATE TABLE IF NOT EXISTS menu_items (item_key TEXT PRIMARY KEY, title TEXT NOT NULL, price_rand NUMERIC(10,2) NOT NULL, description TEXT NOT NULL, active BOOLEAN NOT NULL DEFAULT TRUE, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
      const menuRows = await sql`SELECT title, price_rand AS price FROM menu_items WHERE item_key = ${menuItemKey} AND active = TRUE LIMIT 1` as { title: string; price: number }[];
      selectedMenuItem = menuRows[0] || null;
      if (!selectedMenuItem) return fail(res, 409, "That menu item is no longer available.");
    }
    if (!dealId && !menuItemKey) {
      await sql`CREATE TABLE IF NOT EXISTS site_settings (
        setting_key TEXT PRIMARY KEY,
        setting_value JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`;
      await sql`INSERT INTO site_settings (setting_key, setting_value)
        VALUES ('saturday_spread_available', 'true'::jsonb)
        ON CONFLICT (setting_key) DO NOTHING`;
      const availability = (await sql`SELECT setting_value FROM site_settings WHERE setting_key = 'saturday_spread_available' LIMIT 1`) as { setting_value: boolean }[];
      if (availability[0]?.setting_value === false) {
        return fail(res, 409, "The Saturday Spread is currently unavailable. Please check back or contact Grill Craft on WhatsApp.");
      }
    }
    const rows = dealId
      ? ((await sql`
          INSERT INTO orders (
            id, customer_id, customer_name, phone, item_name, unit_price_rand, deal_id,
            flavour, quantity, total_rand, notes, status, sauce_option,
            payment_status, payment_provider, payment_reference, delivery_type, delivery_address
          )
          SELECT ${id}, ${customerId}, ${customerName}, ${phone}, deals.title,
            deals.price_rand, deals.id, ${flavour}, ${quantity},
            deals.price_rand * ${quantity}, ${notes}, 'new', ${sauceOption},
            ${paymentStatus}, ${paymentProvider}, ${paymentReference}, ${deliveryType}, ${deliveryAddress || null}
          FROM deals
          WHERE deals.id = ${dealId}
            AND deals.active = TRUE
            AND (deals.starts_at IS NULL OR deals.starts_at <= NOW())
            AND (deals.ends_at IS NULL OR deals.ends_at >= NOW())
          RETURNING id, customer_name, phone, item_name, unit_price_rand,
            deal_id, flavour, quantity, total_rand, notes, status, created_at
        `) as OrderRow[])
      : menuItemKey
        ? ((await sql`
            INSERT INTO orders (
              id, customer_id, customer_name, phone, item_name, unit_price_rand, deal_id,
              flavour, quantity, total_rand, notes, status, sauce_option,
              payment_status, payment_provider, payment_reference, delivery_type, delivery_address
            )
            VALUES (
              ${id}, ${customerId}, ${customerName}, ${phone}, ${selectedMenuItem!.title},
              ${selectedMenuItem!.price}, NULL, ${flavour}, ${quantity},
              ${quantity * Number(selectedMenuItem!.price)}, ${notes}, 'new', ${sauceOption},
              ${paymentStatus}, ${paymentProvider}, ${paymentReference}, ${deliveryType}, ${deliveryAddress || null}
            )
            RETURNING id, customer_name, phone, item_name, unit_price_rand,
              deal_id, flavour, quantity, total_rand, notes, status, created_at
          `) as OrderRow[])
      : ((await sql`
            INSERT INTO orders (
              id, customer_id, customer_name, phone, item_name, unit_price_rand, deal_id,
              flavour, quantity, total_rand, notes, status, sauce_option,
              payment_status, payment_provider, payment_reference, delivery_type, delivery_address
            )
            VALUES (
              ${id}, ${customerId}, ${customerName}, ${phone}, 'Saturday Spread', 220, NULL,
              ${flavour}, ${quantity}, ${quantity * 220}, ${notes}, 'new', ${sauceOption},
              ${paymentStatus}, ${paymentProvider}, ${paymentReference}, ${deliveryType}, ${deliveryAddress || null}
            )
            RETURNING id, customer_name, phone, item_name, unit_price_rand,
              deal_id, flavour, quantity, total_rand, notes, status, created_at
          `) as OrderRow[]);
    if (!rows[0]) return fail(res, 409, "That deal is no longer available.");
    await sql`INSERT INTO order_events (order_id, event_type, message) VALUES (${id}, 'created', 'Order received by Grill Craft')`;
    return ok(res, { order: { ...toOrder(rows[0]), sauceOption, paymentStatus } }, 201);
  } catch (error) {
    return publicError(res, error);
  }
}
