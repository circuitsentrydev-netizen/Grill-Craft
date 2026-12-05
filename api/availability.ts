import { adminAuthConfigured, authenticateAdmin, requireSameOrigin } from "./lib/_auth";
import { database } from "./lib/_database";
import { fail, methodNotAllowed, ok, publicError, requestBody } from "./lib/_http";
import type { ApiRequest, ApiResponse } from "./lib/_http";

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method === "GET") {
    try {
      const sql = database();
      const rows = (await sql`SELECT setting_value FROM site_settings WHERE setting_key = 'saturday_spread_available' LIMIT 1`) as { setting_value: boolean }[];
      return ok(res, { saturdaySpreadAvailable: rows[0]?.setting_value !== false });
    } catch (error) { return publicError(res, error); }
  }
  if (req.method !== "PATCH") return methodNotAllowed(res, ["GET", "PATCH"]);
  if (!requireSameOrigin(req, res)) return;
  if (!adminAuthConfigured()) return fail(res, 503, "Admin access is not configured yet.");
  if (!authenticateAdmin(req)) return fail(res, 401, "Sign in to update availability.");
  const body = requestBody(req.body);
  if (typeof body?.saturdaySpreadAvailable !== "boolean") return fail(res, 400, "Choose whether the Saturday Spread is available.");
  try {
    const sql = database();
    await sql`INSERT INTO site_settings (setting_key, setting_value, updated_at)
      VALUES ('saturday_spread_available', to_jsonb(${body.saturdaySpreadAvailable}::boolean), NOW())
      ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = NOW()`;
    return ok(res, { saturdaySpreadAvailable: body.saturdaySpreadAvailable });
  } catch (error) { return publicError(res, error); }
}
