import type { Route } from "./+types/app";
import { Outlet, useLoaderData, useRouteError } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { AppProvider } from "@shopify/shopify-app-react-router/react";
import { authenticate } from "../shopify.server";
import { billingEnabled, hasActivePlan, planPageUrl } from "../billing.server";

export { shouldRevalidate } from "../settings";

const SHOP = `#graphql
  query BoostifyShop {
    shop { id currencyFormats { moneyFormat } }
  }`;

// Loaded once for every page under /app (pages read it with useAppInfo / useMoney from settings.ts).
// With billing on, a store without an active plan is sent to Shopify's plan selection page first.
export const loader = async ({ request }: Route.LoaderArgs) => {
  const { admin, session, redirect } = await authenticate.admin(request);
  let moneyFormat = "${{amount}}";
  let shopId: string | undefined;
  try {
    const res = await admin.graphql(SHOP);
    const shop = (await res.json()).data?.shop;
    shopId = shop?.id;
    moneyFormat = shop?.currencyFormats?.moneyFormat || moneyFormat;
  } catch {
    // Previews fall back to a plain format
  }

  if (billingEnabled() && shopId) {
    let active = true;
    try {
      active = await hasActivePlan(shopId);
    } catch (error) {
      // The Partner API is down or throttled: let the merchant in rather than lock out a paying store
      console.error("Plan check failed", error);
    }
    if (!active) throw redirect(planPageUrl(session.shop), { target: "_top" });
  }

  return { apiKey: process.env.SHOPIFY_API_KEY || "", shop: session.shop, moneyFormat };
};

export default function App() {
  const { apiKey } = useLoaderData<typeof loader>();

  return (
    <AppProvider embedded apiKey={apiKey}>
      <s-app-nav>
        <s-link href="/app">Announcement bars</s-link>
        <s-link href="/app/sticky-cart">Sticky Add to Cart</s-link>
        <s-link href="/app/cart-progress">Cart Progress Bar</s-link>
        <s-link href="/app/bundles">Product Bundles</s-link>
        <s-link href="/app/cart-upsell">Cart Recommendations</s-link>
        <s-link href="/app/low-stock">Low Stock Alert</s-link>
      </s-app-nav>
      <Outlet />
    </AppProvider>
  );
}

// Shopify needs React Router to catch some thrown responses, so that their headers are included in the response.
export function ErrorBoundary() {
  return boundary.error(useRouteError());
}

export const headers = (headersArgs: Route.HeadersArgs) => {
  return boundary.headers(headersArgs);
};
