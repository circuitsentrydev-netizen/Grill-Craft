# Grill Craft

Responsive Grill Craft restaurant website and ordering app with customer order submission, private owner dashboard, order tracking, deal publishing, and optional Yoco checkout.

## Vercel deployment

The GitHub branch `replit/grill-craft-site` is a Vite + React + TypeScript project. Import this branch into Vercel with the repository root as the project root. The project builds with `npm run build` and publishes `dist`.

The Vercel configuration rewrites the frontend routes `/admin` and `/track` to the SPA entry point. API routes under `/api` remain serverless functions.

## Database and admin setup

1. Provision a Neon Postgres database and add its pooled connection string as `DATABASE_URL` in Vercel.
2. Run the complete, idempotent `database/schema.sql` script in the Neon SQL Editor. It creates the orders, deals, order-events and payment-webhook tables and adds payment fields to an existing orders table.
3. Add these Vercel environment variables for Production (and Preview if needed):
   - `DATABASE_URL` — Neon pooled connection string.
   - `ADMIN_EMAIL` — owner login email.
   - `ADMIN_PASSWORD` — strong owner password.
   - `SESSION_SECRET` — random secret of at least 32 characters.
4. Redeploy, then open `/admin`.

Admin credentials and database secrets must remain in Vercel environment settings. Never put real credentials in this repository or in `VITE_` variables.

## Ordering and customer tracking

- Customers can order the Saturday Spread, whole chicken, and active published deals.
- Orders are stored in Postgres and appear in the owner dashboard.
- Customers can track an order at `/track` using the order reference and the phone number entered at checkout.
- The Saturday Spread currently enforces the Friday ordering cutoff in the API. Confirm this business rule with the owner before changing it.
- Deals can be created, scheduled, published, and hidden in the admin dashboard. Optional deal images must use HTTPS URLs.

## Yoco payments (optional)

For card checkout, configure `YOCO_SECRET_KEY` in Vercel. Configure a Yoco webhook pointing to `https://YOUR-DOMAIN/api/payments/webhook` and add its signing secret as `YOCO_WEBHOOK_SECRET`. Subscribe to the supported payment success and failure events in the Yoco dashboard. Test with the merchant's approved test credentials before enabling live checkout.

Manual payment options (WhatsApp, cash and EFT) do not require Yoco credentials.

## Local development

```bash
npm install
npm run dev
```

The local Replit/Vite preview does not host Vercel serverless functions. Database-backed ordering, tracking, and admin tools require the deployed Vercel API and configured environment variables.

## Build checks

```bash
npm run typecheck
npm run build
```
