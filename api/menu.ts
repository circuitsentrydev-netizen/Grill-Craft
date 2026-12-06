import { randomUUID } from "node:crypto";
import { adminAuthConfigured, authenticateAdmin, requireSameOrigin } from "./lib/_auth.js";
import { database } from "./lib/_database.js";
import { fail, methodNotAllowed, ok, publicError, requestBody, requiredText } from "./lib/_http.js";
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
 await sql`CREATE TABLE IF NOT EXISTS menu_items (item_key TEXT PRIMARY KEY,title TEXT NOT NULL,price_rand NUMERIC(10,2) NOT NULL,description TEXT NOT NULL,active BOOLEAN NOT NULL DEFAULT TRUE,updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
 for(const [key,title,price,description] of seed) await sql`INSERT INTO menu_items (item_key,title,price_rand,description) VALUES (${key},${title},${price},${description}) ON CONFLICT (item_key) DO NOTHING`;
}
function validItem(body: Record<string,unknown>|undefined) {
 const title=typeof body?.title==="string"?body.title.trim():"", description=typeof body?.description==="string"?body.description.trim():"", price=Number(body?.price), active=body?.active;
 return title&&title.length<=100&&description&&description.length<=400&&Number.isFinite(price)&&price>0&&price<=100000&&typeof active==="boolean"?{title,description,price,active}:null;
}
function makeKey(title:string) { return title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"_").replace(/^_+|_+$/g,"").slice(0,48)||randomUUID(); }
export default async function handler(req:ApiRequest,res:ApiResponse) {
 if(!["GET","POST","PATCH","DELETE"].includes(req.method||"")) return methodNotAllowed(res,["GET","POST","PATCH","DELETE"]);
 if(req.method!=="GET") { if(!requireSameOrigin(req,res)) return; if(!adminAuthConfigured()||!authenticateAdmin(req)) return fail(res,401,"Sign in to manage the menu."); }
 try {
  const sql=database(); await ensureMenu(sql);
  if(req.method==="GET") {
   const admin=req.query?.admin==="1"&&adminAuthConfigured()&&authenticateAdmin(req);
   const rows=admin?await sql`SELECT item_key AS key,title,price_rand AS price,description,active FROM menu_items ORDER BY item_key`:await sql`SELECT item_key AS key,title,price_rand AS price,description,active FROM menu_items WHERE active=TRUE ORDER BY item_key`;
   return ok(res,{items:rows});
  }
  const body=requestBody(req.body);
  if(req.method==="POST") {
   const item=validItem(body ?? undefined); if(!item) return fail(res,400,"Enter a meal name, description and a valid price.");
   const base=makeKey(item.title); let key=base;
   for(let suffix=2;suffix<100;suffix++){const exists=await sql`SELECT 1 FROM menu_items WHERE item_key=${key} LIMIT 1` as { '?column?': number }[];if(!exists.length)break;key=base+"_"+suffix;}
   const rows=await sql`INSERT INTO menu_items(item_key,title,price_rand,description,active) VALUES(${key},${item.title},${item.price},${item.description},${item.active}) RETURNING item_key AS key,title,price_rand AS price,description,active` as MenuRow[];
   return ok(res,{item:rows[0]},201);
  }
  const key=requiredText(body?.key,64); if(!key) return fail(res,400,"Menu item reference is missing.");
  if(req.method==="DELETE"){const rows=await sql`DELETE FROM menu_items WHERE item_key=${key} RETURNING item_key` as { item_key: string }[];if(!rows.length)return fail(res,404,"Menu item was not found.");return ok(res,{success:true,key});}
  const item=validItem(body ?? undefined);if(!item)return fail(res,400,"Check the menu item details.");
  const rows=await sql`UPDATE menu_items SET title=${item.title},price_rand=${item.price},description=${item.description},active=${item.active},updated_at=NOW() WHERE item_key=${key} RETURNING item_key AS key,title,price_rand AS price,description,active` as MenuRow[];
  if(!rows[0])return fail(res,404,"Menu item was not found.");return ok(res,{item:rows[0]});
 } catch(error){return publicError(res,error);}
}
