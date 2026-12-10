// Loading and saving a feature's settings: one JSON app metafield per feature (namespace
// "boostify"), which the storefront reads as app.metafields.boostify.<key>. Every page uses these,
// so a failed save is always reported instead of shown as "Saved".
import type { AdminApi } from "./shopify.server";

const LOAD = `#graphql
  query BoostifySettingLoad($key: String!) {
    shop { ianaTimezone }
    currentAppInstallation {
      metafield(namespace: "boostify", key: $key) { value }
    }
  }`;

const TIMEZONE = `#graphql
  query BoostifyTimezone {
    shop { ianaTimezone }
  }`;

const INSTALLATION = `#graphql
  query BoostifyInstallation {
    currentAppInstallation { id }
  }`;

const SAVE = `#graphql
  mutation BoostifySettingSave($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) {
      metafields { id }
      userErrors { field message }
    }
  }`;

/** A GraphQL response body; the client usually throws on errors, but a body can still carry them. */
interface GraphqlBody<T> {
  data?: T | null;
  errors?: { message?: string }[];
}

/** The first top-level GraphQL error message, if any. */
export const graphqlError = (body: GraphqlBody<unknown>) => body.errors?.[0]?.message || null;

/**
 * A feature's settings, cleaned by its sanitizer (a missing or corrupt value gives the defaults),
 * plus the store's time zone for features that schedule things.
 */
export async function loadSetting<T>(
  admin: AdminApi,
  key: string,
  sanitize: (raw: unknown, timezone: string) => T,
): Promise<{ config: T; timezone: string }> {
  const res = await admin.graphql(LOAD, { variables: { key } });
  const body: GraphqlBody<{
    shop?: { ianaTimezone?: string };
    currentAppInstallation?: { metafield?: { value?: string } | null };
  }> = await res.json();
  const timezone = body.data?.shop?.ianaTimezone || "UTC";
  const raw = body.data?.currentAppInstallation?.metafield?.value;
  let parsed: unknown = {};
  try {
    if (raw) parsed = JSON.parse(raw);
  } catch {
    // Corrupt value: fall back to defaults rather than crash the page.
  }
  return { config: sanitize(parsed, timezone), timezone };
}

/** The store's time zone (scheduled times are typed in it); never taken from the browser. */
export async function shopTimezone(admin: AdminApi): Promise<string> {
  const res = await admin.graphql(TIMEZONE);
  const body: GraphqlBody<{ shop?: { ianaTimezone?: string } }> = await res.json();
  return body.data?.shop?.ianaTimezone || "UTC";
}

/** The app installation's id, the owner of all of Boostify's settings metafields. */
export async function installationId(admin: AdminApi): Promise<string> {
  const res = await admin.graphql(INSTALLATION);
  const body: GraphqlBody<{ currentAppInstallation?: { id?: string } }> = await res.json();
  const id = body.data?.currentAppInstallation?.id;
  if (!id) throw new Error(graphqlError(body) || "Could not find the app installation");
  return id;
}

export interface MetafieldWrite {
  ownerId: string;
  namespace: string;
  key: string;
  type: string;
  value: string;
}

/** Writes metafields; returns an error message, or null when every write succeeded. */
export async function setMetafields(admin: AdminApi, metafields: MetafieldWrite[]): Promise<string | null> {
  const res = await admin.graphql(SAVE, { variables: { metafields } });
  const body: GraphqlBody<{
    metafieldsSet?: { metafields?: unknown[]; userErrors?: { message: string }[] } | null;
  }> = await res.json();
  const result = body.data?.metafieldsSet;
  if (!result) return graphqlError(body) || "Could not save";
  return result.userErrors?.[0]?.message || null;
}

/** Saves a feature's settings as its JSON app metafield; returns an error message or null. */
export async function saveSetting(
  admin: AdminApi,
  key: string,
  value: unknown,
  ownerId?: string,
): Promise<string | null> {
  return setMetafields(admin, [
    {
      ownerId: ownerId || (await installationId(admin)),
      namespace: "boostify",
      key,
      type: "json",
      value: JSON.stringify(value),
    },
  ]);
}

/** The settings a page posted (as JSON in the "config" form field), cleaned; null when unreadable. */
export async function postedSetting<T>(
  request: Request,
  sanitize: (raw: unknown, timezone: string) => T,
  timezone = "UTC",
): Promise<T | null> {
  const form = await request.formData();
  try {
    return sanitize(JSON.parse(String(form.get("config") || "{}")), timezone);
  } catch {
    return null;
  }
}

/** The usual action result: the cleaned settings on success, so the page shows what was stored. */
export type SaveResult<T> =
  | { ok: true; config: T; warning?: string }
  | { ok: false; error: string };

/** The whole save step for a simple feature page. */
export async function saveFeature<T>(
  admin: AdminApi,
  request: Request,
  key: string,
  sanitize: (raw: unknown, timezone: string) => T,
  store: (config: T) => unknown = (c) => c,
): Promise<SaveResult<T>> {
  const config = await postedSetting(request, sanitize);
  if (!config) return { ok: false, error: "Invalid data" };
  const error = await saveSetting(admin, key, store(config));
  return error ? { ok: false, error } : { ok: true, config };
}
