// Settings for the Low Stock Alert. Shared by the dashboard and its live preview; the storefront
// (extensions/boostify-theme/assets/low-stock.js) reads the same shape from the app metafield
// boostify.low_stock and has its own copy of stockMessage.
//
// The count shown is always the product's real inventory. Merchants choose when the alert appears
// (the threshold) and how it reads, never the number itself: a made-up stock level would be false
// scarcity, which consumer-protection rules treat as a deceptive practice.

import { FONT_FAMILIES } from "./fonts";
import { asArray, asRecord, bool, clamp, color, oneOf, optional, text } from "./loose";
import { sanitizeProduct, type BundleProduct } from "./bundles";

export const MAX_LOW_STOCK_PRODUCTS = 250;

/** Per-product settings. 0 / "default" / "" mean "use the main setting". */
export interface LowStockRule extends BundleProduct {
  show: boolean;
  threshold: number;
  display: string; // default | count | text
  message: string;
  textMessage: string;
}

export const LOW_STOCK_DEFAULTS = {
  version: 1,
  enabled: false,

  // When: only at or below this many in stock (and above 0)
  threshold: 10,

  // How it reads. count = "Only 3 left"; text = no number, e.g. "Low stock - order soon"
  display: "count",
  message: "Hurry! Only {count} left in stock",
  lastOneMessage: "Last one in stock!", // when exactly 1 is left; empty = use the message
  textMessage: "Low stock - order soon",
  icon: "🔥",
  showBar: true, // a bar that empties as stock runs out
  animation: "none", // none | blink (text fades in and out) | pulse (glowing ring)

  // Look
  bg: "#fff4f2",
  textColor: "#b42318",
  barColor: "#e5484d",
  trackColor: "#f6d5d1",
  border: false,
  radius: 8,
  fontFamily: "inherit",
  fontSize: 14,
  fontWeight: 600,

  // Which products: all, or only the ones in `products`
  scope: "all", // all | chosen
  products: [] as LowStockRule[],

  // Where it shows when it isn't placed with the theme editor block
  position: "after_form", // after_title | after_price | before_form | after_form

  // Testing only: pretend every variant has this many in stock (0 = off). Applies in the theme
  // editor only (request.design_mode), never on the live store, so shoppers always see real stock.
  testStock: 0,
};

const D = LOW_STOCK_DEFAULTS;

export type LowStockConfig = ReturnType<typeof sanitizeLowStock>;

// Run on the server before saving, so the storefront only ever sees clean data.
export function sanitizeLowStock(input: unknown) {
  const i = asRecord(input);
  return {
    version: 1,
    enabled: bool(i.enabled, D.enabled),
    threshold: Math.round(clamp(i.threshold, 1, 100, D.threshold)),
    display: oneOf(i.display, ["count", "text"], D.display),
    message: text(i.message, 80, D.message),
    lastOneMessage: optional(i.lastOneMessage, 80, D.lastOneMessage),
    textMessage: text(i.textMessage, 80, D.textMessage),
    icon: optional(i.icon, 8, D.icon),
    showBar: bool(i.showBar, D.showBar),
    animation: oneOf(i.animation, ["none", "blink", "pulse"], D.animation),
    bg: color(i.bg, D.bg),
    textColor: color(i.textColor, D.textColor),
    barColor: color(i.barColor, D.barColor),
    trackColor: color(i.trackColor, D.trackColor),
    border: bool(i.border, D.border),
    radius: clamp(i.radius, 0, 24, D.radius),
    fontFamily: oneOf(i.fontFamily, FONT_FAMILIES, D.fontFamily),
    fontSize: clamp(i.fontSize, 12, 20, D.fontSize),
    fontWeight: oneOf(Number(i.fontWeight), [400, 500, 600, 700], D.fontWeight),
    scope: oneOf(i.scope, ["all", "chosen"], D.scope),
    products: sanitizeRules(i.products),
    position: oneOf(i.position, ["after_title", "after_price", "before_form", "after_form"], D.position),
    testStock: Math.round(clamp(i.testStock, 0, 100, D.testStock)),
  };
}

function sanitizeRules(input: unknown): LowStockRule[] {
  const seen = new Set<number>();
  const out: LowStockRule[] = [];
  for (const raw of asArray(input)) {
    const r = asRecord(raw);
    const product = sanitizeProduct(r);
    if (!product || seen.has(product.id)) continue;
    seen.add(product.id);
    out.push({
      ...product,
      show: bool(r.show, true),
      threshold: Math.round(clamp(r.threshold, 0, 100, 0)),
      display: oneOf(r.display, ["default", "count", "text"], "default"),
      message: optional(r.message, 80, ""),
      textMessage: optional(r.textMessage, 80, ""),
    });
    if (out.length >= MAX_LOW_STOCK_PRODUCTS) break;
  }
  return out;
}

// What the storefront metafield keeps of each rule: the product id and handle, not its title and
// picture (the dashboard looks those up again when it loads, see app.low-stock.tsx).
export function storedLowStock(cfg: LowStockConfig) {
  return {
    ...cfg,
    products: cfg.products.map((r) => ({
      id: r.id,
      handle: r.handle,
      show: r.show,
      threshold: r.threshold,
      display: r.display,
      message: r.message,
      textMessage: r.textMessage,
    })),
  };
}

/**
 * The settings that apply to one product (its own rule over the main settings), or null when the
 * alert is off for it. The storefront snippet (boostify-low-stock.liquid) does the same lookup.
 */
export function settingsFor(cfg: LowStockConfig, productId: number | null): LowStockConfig | null {
  const rule = productId === null ? undefined : cfg.products.find((r) => r.id === productId);
  if (cfg.scope === "chosen" && !rule) return null;
  if (!rule) return cfg;
  if (!rule.show) return null;
  return {
    ...cfg,
    threshold: rule.threshold > 0 ? rule.threshold : cfg.threshold,
    display: rule.display === "default" ? cfg.display : rule.display,
    message: rule.message || cfg.message,
    textMessage: rule.textMessage || cfg.textMessage,
  };
}

/**
 * The alert for a real stock level, or null when it shouldn't show: stock above the threshold,
 * sold out, or not tracked (null). `fill` is how full the bar is, in percent.
 */
export function stockMessage(
  cfg: Pick<LowStockConfig, "threshold" | "display" | "message" | "lastOneMessage" | "textMessage">,
  stock: number | null,
): { text: string; fill: number } | null {
  if (stock === null || !(stock > 0) || stock > cfg.threshold) return null;
  const fill = Math.max(6, Math.round((stock / cfg.threshold) * 100));
  if (cfg.display === "text") return { text: cfg.textMessage, fill };
  const tpl = stock === 1 && cfg.lastOneMessage ? cfg.lastOneMessage : cfg.message;
  return { text: tpl.replace(/\{count\}/g, String(stock)), fill };
}
