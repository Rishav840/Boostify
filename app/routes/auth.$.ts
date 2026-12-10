import type { Route } from "./+types/auth.$";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }: Route.LoaderArgs) => {
  await authenticate.admin(request);

  return null;
};

export const headers = (headersArgs: Route.HeadersArgs) => {
  return boundary.headers(headersArgs);
};
