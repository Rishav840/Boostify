import type { Route } from "./+types/app";
import { Outlet, useLoaderData, useRouteError } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { AppProvider } from "@shopify/shopify-app-react-router/react";
import { authenticate } from "../shopify.server";

export { shouldRevalidate } from "../settings";

const SHOP = `#graphql
  query BoostifyShop {
    shop { currencyFormats { moneyFormat } }
  }`;

// Loaded once for every page under /app (pages read it with useAppInfo / useMoney from settings.ts)
export const loader = async ({ request }: Route.LoaderArgs) => {
  const { admin, session } = await authenticate.admin(request);
  let moneyFormat = "${{amount}}";
  try {
    const res = await admin.graphql(SHOP);
    moneyFormat = (await res.json()).data?.shop?.currencyFormats?.moneyFormat || moneyFormat;
  } catch {
    // Previews fall back to a plain format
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
