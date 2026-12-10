import type { Route } from "./+types/webhooks.compliance";
import { authenticate } from "../shopify.server";
import db from "../db.server";

// Shopify's mandatory privacy (GDPR) webhooks, required for every public app.
// authenticate.webhook checks the HMAC signature and answers 401 for anything not from Shopify.
//
// Boostify stores no customer data: the only thing it keeps is the shop's login session. Its
// settings live in the shop's own app metafields, which Shopify removes with the app.
// - customers/data_request: nothing to report for the customer.
// - customers/redact: nothing to erase for the customer.
// - shop/redact (48 hours after uninstall): erase anything left for the shop.
export const action = async ({ request }: Route.ActionArgs) => {
  const { shop, topic } = await authenticate.webhook(request);

  if (topic === "SHOP_REDACT") {
    await db.session.deleteMany({ where: { shop } });
  }

  return new Response();
};
