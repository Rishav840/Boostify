// The client side of a feature's settings page: the form state, the Save button, toasts, and the
// theme editor link. Server side: settings.server.ts.
import { useEffect, useRef, useState } from "react";
import { useFetcher, useRouteLoaderData, type ShouldRevalidateFunction } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import type { SaveResult } from "./settings.server";
import { formatMoney } from "./cartprogress";

/**
 * Saving posts to the page's own action, which returns the stored settings; reloading the page's
 * data afterwards would only repeat the GraphQL calls, so skip it.
 */
export const shouldRevalidate: ShouldRevalidateFunction = ({ formMethod, defaultShouldRevalidate }) =>
  formMethod === "POST" ? false : defaultShouldRevalidate;

/**
 * Form state for a settings page. `cfg` is what the merchant is editing (`Draft` can be looser than
 * the stored type, e.g. half-typed numbers); `saved` is the last version the server stored.
 * Edits made while a save is running stay marked as unsaved.
 */
export function useSettingsForm<T, Draft = T>(initial: T) {
  const fetcher = useFetcher<SaveResult<T>>();
  const shopify = useAppBridge();
  // A stored config is always a valid draft (Draft only loosens some fields)
  const [cfg, setCfg] = useState<Draft>(initial as unknown as Draft);
  const [dirty, setDirty] = useState(false);
  const saved = useRef<T>(initial);
  const cfgJson = useRef("");
  const submitted = useRef<string | null>(null);
  cfgJson.current = JSON.stringify(cfg);

  useEffect(() => {
    const data = fetcher.data;
    if (fetcher.state !== "idle" || !data || submitted.current === null) return;
    const sent = submitted.current;
    submitted.current = null;
    if (!data.ok) {
      shopify.toast.show(data.error || "Could not save", { isError: true });
      return;
    }
    saved.current = data.config;
    if (data.warning) shopify.toast.show(data.warning, { isError: true, duration: 8000 });
    else shopify.toast.show("Saved");
    // Nothing changed since Save was pressed: show what the server stored (trimmed text, cleaned
    // values) and clear the unsaved state. Otherwise keep the newer edits as unsaved.
    if (cfgJson.current === sent) {
      setCfg(data.config as unknown as Draft);
      setDirty(false);
    }
  }, [fetcher.state, fetcher.data, shopify]);

  const set = (patch: Partial<Draft>) => {
    setCfg((c) => ({ ...c, ...patch }));
    setDirty(true);
  };
  const save = (value: unknown = cfg) => {
    submitted.current = JSON.stringify(value);
    fetcher.submit({ config: submitted.current }, { method: "POST" });
  };

  return {
    cfg,
    setCfg,
    set,
    dirty,
    setDirty,
    save,
    saving: fetcher.state !== "idle",
    /** The last settings the server stored */
    saved: () => saved.current,
    result: fetcher.data,
  };
}

interface AppInfo {
  shop: string;
  apiKey: string;
  /** The store's money format, e.g. "Rs. {{amount}}" or "${{amount}}" (may contain HTML) */
  moneyFormat: string;
}

/** The shop, API key and money format, loaded once by the parent route (routes/app.tsx). */
export function useAppInfo() {
  return useRouteLoaderData("routes/app") as AppInfo;
}

/** Formats cents in the store's own currency, for the previews' sample prices. */
export function useMoney() {
  const format = useAppInfo()?.moneyFormat.replace(/<[^>]*>/g, "") || "${{amount}}";
  return { format, money: (cents: number) => formatMoney(cents, format) };
}

/**
 * A link to the live theme's editor that opens the app embed (or app block) `handle` for the
 * merchant to switch on, optionally on a template such as "product".
 */
export function themeEditorUrl(
  { shop, apiKey }: { shop: string; apiKey: string },
  handle: string,
  template?: string,
) {
  const t = template ? `&template=${template}` : "";
  return `https://${shop}/admin/themes/current/editor?context=apps${t}&activateAppId=${apiKey}/${handle}`;
}
