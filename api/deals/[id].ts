import {
  adminAuthConfigured,
  authenticateAdmin,
  requireSameOrigin,
} from "../lib/_auth.js";
import { database, toDeal, type DealRow } from "../lib/_database.js";
import {
  fail,
  methodNotAllowed,
  ok,
  publicError,
  requestBody,
} from "../lib/_http.js";
import type { ApiRequest, ApiResponse } from "../lib/_http.js";

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "PATCH") return methodNotAllowed(res, ["PATCH"]);
  if (!requireSameOrigin(req, res)) return;
  if (!adminAuthConfigured()) {
    return fail(res, 503, "Admin access is not configured yet.");
  }
  if (!authenticateAdmin(req)) {
    return fail(res, 401, "Sign in to update a deal.");
  }

  const id = req.query?.id;
  const dealId = Array.isArray(id) ? id[0] : id;
  const body = requestBody(req.body);
  if (!dealId || !body || typeof body !== "object") return fail(res, 400, "Check the deal details and try again.");
  const title = typeof body.title === "string" ? body.title.trim() : undefined;
  const description = typeof body.description === "string" ? body.description.trim() : undefined;
  const priceRand = body.priceRand === undefined ? undefined : Number(body.priceRand);
  const originalPriceRand = body.originalPriceRand === undefined ? undefined : (body.originalPriceRand === null || body.originalPriceRand === "" ? null : Number(body.originalPriceRand));
  const imageUrl = body.imageUrl === undefined ? undefined : body.imageUrl === null || body.imageUrl === "" ? null : String(body.imageUrl);
  const startsAt = body.startsAt === undefined ? undefined : body.startsAt === null || body.startsAt === "" ? null : new Date(String(body.startsAt));
  const endsAt = body.endsAt === undefined ? undefined : body.endsAt === null || body.endsAt === "" ? null : new Date(String(body.endsAt));
  if (title !== undefined && (!title || title.length > 80)) return fail(res, 400, "Enter a title under 80 characters.");
  if (description !== undefined && (!description || description.length > 400)) return fail(res, 400, "Enter a description under 400 characters.");
  if (priceRand !== undefined && (!Number.isFinite(priceRand) || priceRand <= 0 || priceRand > 100000)) return fail(res, 400, "Enter a valid offer price.");
  if (originalPriceRand !== undefined && originalPriceRand !== null && (!Number.isFinite(originalPriceRand) || originalPriceRand <= (priceRand ?? 0))) return fail(res, 400, "Original price must be higher than the offer price.");
  if (imageUrl !== undefined && imageUrl !== null) { try { if (new URL(imageUrl).protocol !== "https:") throw new Error(); } catch { return fail(res, 400, "Use a valid HTTPS image URL."); } }
  if (startsAt instanceof Date && Number.isNaN(startsAt.getTime())) return fail(res, 400, "Choose a valid start date.");
  if (endsAt instanceof Date && Number.isNaN(endsAt.getTime())) return fail(res, 400, "Choose a valid end date.");
  if (startsAt instanceof Date && endsAt instanceof Date && endsAt <= startsAt) return fail(res, 400, "End date must be after start date.");
  if (body.active !== undefined && typeof body.active !== "boolean") return fail(res, 400, "Choose a valid publication status.");

  try {
    const sql = database();
    const rows = (await sql`
      UPDATE deals
      SET title = COALESCE(${title ?? null}, title), description = COALESCE(${description ?? null}, description),
          price_rand = COALESCE(${priceRand ?? null}, price_rand),
          original_price_rand = CASE WHEN ${originalPriceRand !== undefined} THEN ${originalPriceRand ?? null} ELSE original_price_rand END,
          image_url = CASE WHEN ${imageUrl !== undefined} THEN ${imageUrl ?? null} ELSE image_url END,
          starts_at = CASE WHEN ${startsAt !== undefined} THEN ${startsAt instanceof Date ? startsAt.toISOString() : null} ELSE starts_at END,
          ends_at = CASE WHEN ${endsAt !== undefined} THEN ${endsAt instanceof Date ? endsAt.toISOString() : null} ELSE ends_at END,
          active = COALESCE(${typeof body.active === "boolean" ? body.active : null}, active), updated_at = NOW()
      WHERE id = ${dealId}
      RETURNING id, title, description, price_rand, original_price_rand,
        image_url, starts_at, ends_at, active, created_at
    `) as DealRow[];
    if (!rows[0]) return fail(res, 404, "Deal not found.");
    return ok(res, { deal: toDeal(rows[0]) });
  } catch (error) {
    return publicError(res, error);
  }
}
