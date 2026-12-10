import type { Route } from "./+types/route";
import { AppProvider } from "@shopify/shopify-app-react-router/react";
import { login } from "../../shopify.server";

// Shopify's library sends a request here when it needs the merchant to log in. With ?shop= from
// Shopify, login() redirects into the install / OAuth flow (it throws the redirect). Without it,
// there is deliberately no "enter your shop domain" form: the App Store requires installs to start
// from a Shopify surface, so point the merchant there instead.
export const loader = async ({ request }: Route.LoaderArgs) => {
  await login(request);
  return null;
};

export default function Auth() {
  return (
    <AppProvider embedded={false}>
      <s-page>
        <s-section heading="Open Boostify from Shopify">
          <s-paragraph>
            To use Boostify, open it from Apps in your Shopify admin. If you haven&apos;t
            installed it yet, install it from the Shopify App Store.
          </s-paragraph>
        </s-section>
      </s-page>
    </AppProvider>
  );
}
