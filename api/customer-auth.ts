import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHmac } from "node:crypto";
import { database } from "./lib/_database.js";
import { fail, methodNotAllowed, ok, publicError, requestBody, requiredText } from "./lib/_http.js";
import { requireSameOrigin } from "./lib/_auth.js";
import type { ApiRequest, ApiResponse } from "./lib/_http.js";

const COOKIE = "gc_customer_session";

async function ensureCustomerAccounts(sql: ReturnType<typeof database>) {
  await sql`CREATE TABLE IF NOT EXISTS customer_accounts (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    phone TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`;
  await sql`ALTER TABLE customer_accounts ADD COLUMN IF NOT EXISTS phone TEXT`;
}
function secret() {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) throw new Error("Customer authentication is not configured.");
  return value;
}
function sign(payload: string) { return createHmac("sha256", secret()).update(payload).digest("base64url"); }
function setCookie(res: ApiResponse, id: string) {
  const payload = Buffer.from(JSON.stringify({ id, exp: Date.now() + 1000 * 60 * 60 * 24 * 14 })).toString("base64url");
  res.setHeader("Set-Cookie", COOKIE + "=" + encodeURIComponent(payload + "." + sign(payload)) + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=1209600");
}
function clearCookie(res: ApiResponse) {
  res.setHeader("Set-Cookie", COOKIE + "=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
}
function currentId(req: ApiRequest): string | null {
  const raw = req.cookies?.[COOKIE] || (typeof req.headers.cookie === "string" ? req.headers.cookie.split(";").map(x => x.trim()).find(x => x.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1) : undefined);
  if (!raw) return null;
  try {
    const [payload, signature] = decodeURIComponent(raw).split(".");
    if (!payload || !signature || signature !== sign(payload)) return null;
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { id: string; exp: number };
    return session.exp > Date.now() && typeof session.id === "string" ? session.id : null;
  } catch { return null; }
}
function hash(password: string, salt: string) { return scryptSync(password, salt, 64).toString("hex"); }
function safeEqual(a: string, b: string) {
  const aa = Buffer.from(a, "hex"), bb = Buffer.from(b, "hex");
  return aa.length === bb.length && timingSafeEqual(aa, bb);
}
export default async function handler(req: ApiRequest, res: ApiResponse) {
  const action = typeof req.query?.action === "string" ? req.query.action : "";
  if (req.method === "GET" && action === "notifications") {
    const id = currentId(req);
    if (!id) return fail(res, 401, "Sign in to view notifications.");
    try {
      const sql = database();
      const rows = await sql`SELECT e.id::text AS id, e.order_id AS "orderId", e.event_type AS type,
        e.message, e.created_at AS "createdAt", o.item_name AS "itemName"
        FROM order_events e INNER JOIN orders o ON o.id=e.order_id
        WHERE o.customer_id=${id} ORDER BY e.created_at DESC LIMIT 50`;
      return ok(res, { notifications: rows });
    } catch (error) { return publicError(res, error); }
  }
  if (req.method === "GET" && action === "me") {
    const id = currentId(req);
    if (!id) return fail(res, 401, "Please sign in.");
    try {
      const sql = database();
      await ensureCustomerAccounts(sql);
      const rows = (await sql`SELECT id, full_name, email, phone FROM customer_accounts WHERE id = ${id} LIMIT 1`) as { id: string; full_name: string; email: string; phone: string | null }[];
      if (!rows[0]) return fail(res, 401, "Please sign in.");
      return ok(res, { customer: { id: rows[0].id, name: rows[0].full_name, email: rows[0].email, phone: rows[0].phone || "" } });
    } catch (error) { return publicError(res, error); }
  }
  if (req.method === "PATCH" && action === "profile") {
    if (!requireSameOrigin(req, res)) return;
    const id = currentId(req);
    if (!id) return fail(res, 401, "Please sign in.");
    const body = requestBody(req.body);
    const name = requiredText(body?.name, 100);
    const email = requiredText(body?.email, 254)?.toLowerCase();
    const phone = requiredText(body?.phone, 32);
    const currentPassword = typeof body?.currentPassword === "string" ? body.currentPassword : "";
    const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";
    if (newPassword && (newPassword.length < 8 || newPassword.length > 200 || !currentPassword)) return fail(res, 400, "Enter your current password and a new password of at least 8 characters.");
    if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !phone || !/^\\+?[0-9()\\s.-]{7,32}$/.test(phone))
      return fail(res, 400, "Enter a valid name, email address and mobile number.");
    try {
      const sql = database();
      await ensureCustomerAccounts(sql);
      if (newPassword) {
        const current = (await sql`SELECT password_salt, password_hash FROM customer_accounts WHERE id = ${id} LIMIT 1`) as { password_salt: string; password_hash: string }[];
        if (!current[0] || !safeEqual(hash(currentPassword, current[0].password_salt), current[0].password_hash)) return fail(res, 401, "Your current password is incorrect.");
        const salt = randomBytes(16).toString("hex");
        await sql`UPDATE customer_accounts SET password_salt = ${salt}, password_hash = ${hash(newPassword, salt)} WHERE id = ${id}`;
      }
      const rows = (await sql`UPDATE customer_accounts SET full_name = ${name}, email = ${email}, phone = ${phone} WHERE id = ${id} RETURNING id, full_name, email, phone`) as { id: string; full_name: string; email: string; phone: string }[];
      if (!rows[0]) return fail(res, 404, "Account not found.");
      return ok(res, { customer: { id: rows[0].id, name: rows[0].full_name, email: rows[0].email, phone: rows[0].phone } });
    } catch (error) {
      if (error instanceof Error && error.message.toLowerCase().includes("unique")) return fail(res, 409, "That email address is already used by another account.");
      return publicError(res, error);
    }
  }
  if (req.method !== "POST") return methodNotAllowed(res, ["GET", "POST"]);
  if (!requireSameOrigin(req, res)) return;
  const body = requestBody(req.body);
  if (action === "logout") { clearCookie(res); return ok(res, { success: true }); }
  const email = requiredText(body?.email, 254)?.toLowerCase();
  const password = typeof body?.password === "string" ? body.password : "";
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || password.length > 200)
    return fail(res, 400, "Enter a valid email and a password of at least 8 characters.");
  try {
    const sql = database();
    await ensureCustomerAccounts(sql);
    if (action === "register") {
      const name = requiredText(body?.name, 100);
      if (!name) return fail(res, 400, "Enter your full name.");
      const salt = randomBytes(16).toString("hex");
      const id = randomUUID();
      const rows = (await sql`INSERT INTO customer_accounts (id, full_name, email, password_salt, password_hash) VALUES (${id}, ${name}, ${email}, ${salt}, ${hash(password, salt)}) RETURNING id, full_name, email`) as { id: string; full_name: string; email: string }[];
      setCookie(res, id);
      return ok(res, { customer: { id: rows[0].id, name: rows[0].full_name, email: rows[0].email } }, 201);
    }
    if (action === "login") {
      const rows = (await sql`SELECT id, full_name, email, password_salt, password_hash FROM customer_accounts WHERE email = ${email} LIMIT 1`) as { id: string; full_name: string; email: string; password_salt: string; password_hash: string }[];
      if (!rows[0] || !safeEqual(hash(password, rows[0].password_salt), rows[0].password_hash))
        return fail(res, 401, "Email or password is incorrect.");
      setCookie(res, rows[0].id);
      return ok(res, { customer: { id: rows[0].id, name: rows[0].full_name, email: rows[0].email } });
    }
    return fail(res, 400, "Unknown authentication action.");
  } catch (error) {
    const message = error instanceof Error && error.message.includes("unique") ? "An account with this email already exists." : undefined;
    return message ? fail(res, 409, message) : publicError(res, error);
  }
}