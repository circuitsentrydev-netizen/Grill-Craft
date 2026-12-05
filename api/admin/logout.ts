import { clearSessionCookie, requireSameOrigin } from "../lib/_auth.js";
import { methodNotAllowed, ok } from "../lib/_http.js";
import type { ApiRequest, ApiResponse } from "../lib/_http.js";

export default function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "POST") return methodNotAllowed(res, ["POST"]);
  if (!requireSameOrigin(req, res)) return;
  res.setHeader("Set-Cookie", clearSessionCookie());
  return ok(res, { success: true });
}
