import { adminAuthConfigured, authenticateAdmin, requireSameOrigin } from "./lib/_auth.js";
import { database } from "./lib/_database.js";
import { fail, methodNotAllowed, ok, publicError, requestBody } from "./lib/_http.js";
import type { ApiRequest, ApiResponse } from "./lib/_http.js";

type MenuRow = { key: string; title: string; price: number; description: string; active: boolean };

const seed = [
  ["quarter_chicken_chips","Quarter chicken & chips",50,"A quarter flame-grilled chicken served with golden chips."],
  ["half_chicken_chips","Half chicken & chips",90,"Half a flame-grilled chicken with a generous portion of chips."],
  ["full_chicken_chips","Full chicken & chips",150,"A whole flame-grilled chicken served with chips."],
  ["smoked_sausage_chips","Juicy smoked sausage & chips",35,"Smoky, juicy sausages served with golden chips."],
  ["quarter_chicken_sausage_chips","Combo: quarter chicken, sausage & chips",65,"A quarter chicken, smoked sausage and chips."],
  ["half_chicken_two_sausages_chips","Half chicken, 2 sausages & chips",120,"Half a flame-grilled chicken, two sausages and chips."],
  ["full_chicken_four_sausages_chips","Full chicken, 4 sausages & chips",210,"A full chicken, four smoked sausages and chips."]
] as const;

async function ensureMenu(sql: ReturnType<typeof database>) {
  await sql`CREATE TABLE IF NOT EXISTS menu_items (
    item_key TEXT PRIMARY KEY, title TEXT NOT NULL, price_rand NUMERIC(10,2) NOT NULL,
    description TEXT NOT NULL, active BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`;
  for (const [key,title,price,description] of seed) await sql`INSERT INTO menu_items (item_key,title,price_rand,description) VALUES (${key},${title},${price},${description}) ON CONFLICT (item_key) DO NOTHING`;
}

export default async function handler(req: ApiRequest,res: ApiResponse) {
  if (req.method !== "GET" && req.method !== "PATCH") return methodNotAllowed(res,["GET","PATCH"]);
  if (req.method === "PATCH") {
    if (!requireSameOrigin(req,res)) return;
    if (!adminAuthConfigured() || !authenticateAdmin(req)) return fail(res,401,"Sign in to edit the menu.");
  }
  try {
    const sql=database(); await ensureMenu(sql);
    if (req.method === "GET") {
      const admin = req.query?.admin === "1" && adminAuthConfigured() && authenticateAdmin(req);
      const rows = admin
        ? await sql`SELECT item_key AS key,title,price_rand AS price,description,active FROM menu_items ORDER BY item_key`
        : await sql`SELECT item_key AS key,title,price_rand AS price,description,active FROM menu_items WHERE active=TRUE ORDER BY item_key`;
      return ok(res,{items:rows});
    }
    const body=requestBody(req.body), key=typeof body?.key==="string"?body.key:"";
    const title=typeof body?.title==="string"?body.title.trim():"";
    const description=typeof body?.description==="string"?body.description.trim():"";
    const price=Number(body?.price);
    const active=body?.active;
    if (!seed.some(x=>x[0]===key) || !title || title.length>100 || !description || description.length>400 || !Number.isFinite(price) || price<=0 || price>100000 || typeof active!=="boolean") return fail(res,400,"Check the menu item details.");
    const rows = (await sql`UPDATE menu_items SET title=${title},price_rand=${price},description=${description},active=${active},updated_at=NOW() WHERE item_key=${key} RETURNING item_key AS key,title,price_rand AS price,description,active`) as MenuRow[];
    return ok(res,{item:rows[0]});
  } catch(error) { return publicError(res,error); }
}
