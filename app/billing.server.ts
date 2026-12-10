// Shopify App Pricing: the plans (price, free trial) are set up in the Partner Dashboard and Shopify
// hosts the plan selection page. The app only checks whether the store has an active subscription
// and, if not, sends the merchant to that page. See
// https://shopify.dev/docs/apps/launch/billing/shopify-app-pricing/redirect-plan-selection-page
//
// Settings (environment variables on the server):
// - SHOPIFY_PARTNER_ORG_ID: the number in your Partner Dashboard URL
// - SHOPIFY_PARTNER_API_ACCESS_TOKEN: a Partner API client token with the "Manage apps" permission
// - SHOPIFY_APP_GID: gid://shopify/App/<the app's numeric id in the Partner Dashboard URL>
// - SHOPIFY_APP_HANDLE (optional, default "boostify"): the app handle in the plan page URL
// Billing stays off until the first three are set, so development and testing work without them.
const PARTNER_API_VERSION = "2026-07";

const ACTIVE_SUBSCRIPTION = `#graphql
  query BoostifyActiveSubscription($appId: ID!, $shopId: ID!) {
    activeSubscription(appId: $appId, shopId: $shopId) { billingPeriod }
  }`;

/** Billing is on when the Partner API settings are present. */
export const billingEnabled = () =>
  Boolean(
    process.env.SHOPIFY_PARTNER_ORG_ID &&
      process.env.SHOPIFY_PARTNER_API_ACCESS_TOKEN &&
      process.env.SHOPIFY_APP_GID,
  );

/** Shopify's hosted page where the merchant picks (or changes) a plan. */
export const planPageUrl = (shop: string) =>
  `https://admin.shopify.com/store/${shop.replace(".myshopify.com", "")}/charges/${
    process.env.SHOPIFY_APP_HANDLE || "boostify"
  }/pricing_plans`;

// Confirmed subscriptions only, for a few minutes: a merchant who just picked a plan is checked
// again straight away, and a cancellation is noticed within the expiry. The Partner API allows
// 4 requests a second per client, so this keeps busy admin sessions well under it.
const CONFIRMED_FOR_MS = 5 * 60 * 1000;
const confirmed = new Map<string, number>();

/**
 * Whether the store (its gid, from the Admin API) has an active plan. Throws when the Partner API can't be reached or is
 * throttled, so a paying merchant is never sent to the plan page by mistake.
 */
export async function hasActivePlan(shopId: string): Promise<boolean> {
  const until = confirmed.get(shopId);
  if (until && until > Date.now()) return true;

  const res = await fetch(
    `https://partners.shopify.com/${process.env.SHOPIFY_PARTNER_ORG_ID}/api/${PARTNER_API_VERSION}/graphql.json`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": process.env.SHOPIFY_PARTNER_API_ACCESS_TOKEN || "",
      },
      body: JSON.stringify({
        query: ACTIVE_SUBSCRIPTION,
        variables: { appId: process.env.SHOPIFY_APP_GID, shopId },
      }),
    },
  );
  const body = (await res.json().catch(() => ({}))) as {
    data?: { activeSubscription?: { billingPeriod?: string } | null };
    errors?: unknown;
  };
  if (!res.ok || body.errors || !body.data) {
    throw new Error(`Partner API request failed: ${JSON.stringify(body.errors ?? res.status)}`);
  }
  // null only when the store has no active subscription for the app
  const active = Boolean(body.data.activeSubscription);
  if (active) confirmed.set(shopId, Date.now() + CONFIRMED_FOR_MS);
  else confirmed.delete(shopId);
  return active;
}
