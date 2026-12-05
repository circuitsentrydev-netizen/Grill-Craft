import { createHmac } from "node:crypto";
import { database } from "./lib/_database.js";
import { fail, methodNotAllowed, ok, publicError } from "./lib/_http.js";
import type { ApiRequest, ApiResponse } from "./lib/_http.js";

function customerId(req: ApiRequest): string | null {
  const raw=req.cookies?.gc_customer_session||(typeof req.headers.cookie==="string"?req.headers.cookie.split(";").map(x=>x.trim()).find(x=>x.startsWith("gc_customer_session="))?.slice("gc_customer_session=".length):undefined);
  const secret=process.env.SESSION_SECRET;
  if(!raw||!secret||secret.length<32)return null;
  try { const [payload,signature]=decodeURIComponent(raw).split("."); if(!payload||!signature)return null; const expected=createHmac("sha256",secret).update(payload).digest("base64url"); if(signature.length!==expected.length||signature!==expected)return null; const session=JSON.parse(Buffer.from(payload,"base64url").toString("utf8")) as {id:string;exp:number}; return typeof session.id==="string"&&session.exp>Date.now()?session.id:null; } catch{return null;}
}
export default async function handler(req:ApiRequest,res:ApiResponse) {
  if(req.method!=="GET")return methodNotAllowed(res,["GET"]);
  const id=customerId(req); if(!id)return fail(res,401,"Sign in to view notifications.");
  try {
    const sql=database();
    const rows=await sql`SELECT e.id::text AS id, e.order_id AS "orderId", e.event_type AS type, e.message, e.created_at AS "createdAt", o.item_name AS "itemName" FROM order_events e INNER JOIN orders o ON o.id=e.order_id WHERE o.customer_id=${id} ORDER BY e.created_at DESC LIMIT 50`;
    return ok(res,{notifications:rows});
  } catch(error){return publicError(res,error);}
}
