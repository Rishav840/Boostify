// The settings sanitizers and maths shared by the admin pages and previews (app/*.js).
import { describe, expect, it } from "vitest";
import {
  BUNDLE_DEFAULTS,
  DISCOUNT_KEYS,
  MAX_BUNDLE_PRODUCTS,
  discountMetafields,
  sanitizeBundles,
  type BundleConfig,
  sanitizeProduct,
  savingsLine,
  storedBundles,
} from "../app/bundles";
import {
  CP_DEFAULTS,
  computeProgress,
  formatMoney,
  sanitizeCartProgress,
} from "../app/cartprogress";
import { STICKY_DEFAULTS, sanitizeSticky } from "../app/stickycart";
import { salePercent, sanitizeCartUpsell } from "../app/cartupsell";
import { zonedToUtc } from "../app/timezone";
import { safeHttpsUrl, safeUrl } from "../app/loose";
import {
  LOW_STOCK_DEFAULTS,
  sanitizeLowStock,
  settingsFor,
  stockMessage,
  storedLowStock,
} from "../app/lowstock";
import { sanitizeConfig } from "../app/announcement";

// The metafields of a config that fits (throws on the "too many bundles" error)
const metafields = (cfg: BundleConfig) => {
  const r = discountMetafields(cfg);
  if (!("values" in r) || !r.values) throw new Error(r.error);
  return r;
};

const product = (n: number, handle = `p-${n}`) => ({
  id: `gid://shopify/Product/${n}`,
  handle,
  title: `Product ${n}`,
});

describe("bundles", () => {
  it("sanitizeProduct accepts a picker product and rejects bad ids, handles and image URLs", () => {
    expect(
      sanitizeProduct({
        ...product(5),
        image: "https://cdn.shopify.com/a.jpg",
      }),
    ).toEqual({
      gid: "gid://shopify/Product/5",
      id: 5,
      handle: "p-5",
      title: "Product 5",
      image: "https://cdn.shopify.com/a.jpg",
    });
    expect(sanitizeProduct({ id: 7, handle: "x" })?.gid).toBe(
      "gid://shopify/Product/7",
    );
    expect(
      sanitizeProduct({ id: "gid://shopify/Variant/1", handle: "x" }),
    ).toBeNull();
    expect(sanitizeProduct({ ...product(1), handle: "../evil" })).toBeNull();
    expect(
      sanitizeProduct({ ...product(1), image: "javascript:alert(1)" })?.image,
    ).toBe("");
  });

  it("sanitizeBundles falls back to defaults for junk input", () => {
    const cfg = sanitizeBundles({
      bg: "red",
      radius: 999,
      afterAdd: "nowhere",
      fontSize: "big",
      enabled: "yes",
    });
    expect(cfg.bg).toBe(BUNDLE_DEFAULTS.bg);
    expect(cfg.radius).toBe(40);
    expect(cfg.afterAdd).toBe(BUNDLE_DEFAULTS.afterAdd);
    expect(cfg.fontSize).toBe(BUNDLE_DEFAULTS.fontSize);
    expect(cfg.enabled).toBe(false);
    expect(sanitizeBundles(null).bundles).toEqual([]);
  });

  it("sanitizeBundles dedupes products, caps them, clamps percent and fixes bad ids", () => {
    const cfg = sanitizeBundles({
      bundles: [
        {
          id: "<script>",
          percent: 150,
          products: [
            product(1),
            product(1),
            product(2),
            product(3),
            product(4),
            product(5),
          ],
        },
      ],
    });
    const [b] = cfg.bundles;
    expect(b.id).toBe("b0");
    expect(b.percent).toBe(90);
    expect(b.products.map((p) => p.id)).toEqual([1, 2, 3, 4]);
    expect(b.products).toHaveLength(MAX_BUNDLE_PRODUCTS);
  });

  it("storedBundles keeps only id and handle per product", () => {
    const cfg = sanitizeBundles({
      bundles: [{ id: "b1", products: [product(1), product(2)] }],
    });
    expect(storedBundles(cfg).bundles[0].products).toEqual([
      { id: 1, handle: "p-1" },
      { id: 2, handle: "p-2" },
    ]);
  });

  it("discountMetafields only includes live bundles, and empties everything when the feature is off", () => {
    const cfg = sanitizeBundles({
      enabled: true,
      smartEnabled: true,
      smartPercent: 15,
      bundles: [
        {
          id: "on",
          percent: 10,
          title: "Duo",
          products: [product(1), product(2)],
        },
        {
          id: "off",
          enabled: false,
          percent: 10,
          products: [product(3), product(4)],
        },
        { id: "zero", percent: 0, products: [product(5), product(6)] },
        { id: "short", percent: 10, products: [product(7)] },
      ],
    });
    const { values, any } = metafields(cfg);
    const byKey = Object.fromEntries(
      values.map((v) => [v.key, JSON.parse(v.value)]),
    );
    expect(any).toBe(true);
    expect(byKey.bundles).toEqual([[10, "Duo", [1, 2]]]);
    expect(byKey.smart).toEqual({ p: 15, t: "Bundle discount", m: 3 });
    expect(Object.keys(byKey)).toEqual([...DISCOUNT_KEYS, "smart"]);

    const off = metafields({ ...cfg, enabled: false });
    expect(off.any).toBe(false);
    expect(off.values.every((v) => v.value === "[]" || v.value === "{}")).toBe(
      true,
    );
  });

  it("smartMax defaults to 3, is never below the minimum, and reaches the discount only with the builder", () => {
    expect(sanitizeBundles({}).smartMax).toBe(3);
    expect(sanitizeBundles({ smartMin: 4, smartMax: 3 }).smartMax).toBe(4);
    expect(sanitizeBundles({ smartMax: 99 }).smartMax).toBe(6);
    const on = {
      enabled: true,
      smartEnabled: true,
      smartPercent: 10,
      smartMin: 2,
      smartMax: 3,
    };
    const smartOf = (cfg: object) =>
      JSON.parse(
        metafields(sanitizeBundles(cfg)).values.find((v) => v.key === "smart")
          ?.value ?? "{}",
      );
    expect(smartOf({ ...on, smartBuilder: true }).x).toBe(3);
    expect(smartOf(on).x).toBeUndefined();
  });

  it("discountMetafields splits large data into shards under 10 KB each", () => {
    const bundles = Array.from({ length: 300 }, (_, n) => ({
      id: `b${n}`,
      percent: 10,
      title: "A fairly long bundle name xx",
      products: [1, 2, 3, 4].map((k) =>
        product(9_000_000_000_000 + n * 10 + k),
      ),
    }));
    const { values } = metafields(sanitizeBundles({ enabled: true, bundles }));
    const shards = values.filter((v) => v.key !== "smart");
    expect(shards.filter((v) => v.value !== "[]").length).toBeGreaterThan(1);
    for (const v of shards) expect(v.value.length).toBeLessThan(10_000);
    expect(shards.reduce((n, v) => n + JSON.parse(v.value).length, 0)).toBe(
      300,
    );
  });

  it("savingsLine fills {percent} and {amount}", () => {
    expect(savingsLine("Save {amount} ({percent})", 10, "$5.00")).toBe(
      "Save $5.00 (10%)",
    );
  });
});

describe("cart progress", () => {
  it("formatMoney handles Shopify money formats", () => {
    expect(formatMoney(123456, "${{amount}}")).toBe("$1,234.56");
    expect(formatMoney(123456, "Rs. {{amount_no_decimals}}")).toBe("Rs. 1,235");
    expect(formatMoney(123456, "{{amount_with_comma_separator}} €")).toBe(
      "1.234,56 €",
    );
    expect(formatMoney(123456, "{{amount_with_apostrophe_separator}}")).toBe(
      "1'234.56",
    );
    expect(formatMoney(500)).toBe("5.00");
  });

  const cfg = sanitizeCartProgress(CP_DEFAULTS); // goals at 500, 1000, 2000

  it("empty cart shows the first goal", () => {
    const p = computeProgress(cfg, 0, "${{amount}}");
    expect(p.state).toBe("empty");
    expect(p.message).toBe("Spend $500.00 for free shipping");
  });

  it("part way shows what is left for the next goal", () => {
    const p = computeProgress(cfg, 60000, "${{amount}}");
    expect(p.state).toBe("progress");
    expect(p.reachedCount).toBe(1);
    expect(p.message).toBe("Spend $400.00 more for 10% off");
    expect(p.pct).toBe(30);
  });

  it("all goals reached", () => {
    const p = computeProgress(cfg, 250000, "${{amount}}");
    expect(p.state).toBe("all");
    expect(p.pct).toBe(100);
    expect(p.message).toBe(cfg.allReachedText);
  });

  it("converts goals into the shopper's currency", () => {
    const p = computeProgress(cfg, 0, "{{amount}}", 2);
    expect(p.goals[0].cents).toBe(100000);
  });
});

describe("sticky add to cart", () => {
  it("cleans junk values and keeps defaults for missing ones", () => {
    const cfg = sanitizeSticky({
      position: "middle",
      btnBg: "url(x)",
      enabled: true,
    });
    expect(cfg.position).toBe(STICKY_DEFAULTS.position);
    expect(cfg.btnBg).toBe(STICKY_DEFAULTS.btnBg);
    expect(cfg.enabled).toBe(true);
    expect(cfg.buttonText).toBe(STICKY_DEFAULTS.buttonText);
  });
});

describe("cart recommendations", () => {
  it("salePercent", () => {
    expect(salePercent(800, 1000)).toBe(20);
    expect(salePercent(1000, 1000)).toBe(0);
    expect(salePercent(1000, 0)).toBe(0);
  });

  it("sanitizeCartUpsell drops bad products", () => {
    const cfg = sanitizeCartUpsell({ products: [product(1), { id: "bad" }] });
    expect(cfg.products.map((p) => p.id)).toEqual([1]);
  });
});

describe("store time zones (announcement bar schedules)", () => {
  it("zonedToUtc converts store time to UTC, including daylight saving", () => {
    expect(zonedToUtc("2026-01-15 12:00", "America/New_York")).toBe(
      Date.UTC(2026, 0, 15, 17, 0),
    );
    expect(zonedToUtc("2026-07-15 12:00", "America/New_York")).toBe(
      Date.UTC(2026, 6, 15, 16, 0),
    );
    expect(zonedToUtc("2026-11-30 23:59", "Asia/Kolkata")).toBe(
      Date.UTC(2026, 10, 30, 18, 29),
    );
  });

  it("zonedToUtc rejects impossible dates and falls back to UTC for unknown zones", () => {
    expect(zonedToUtc("2026-11-31 10:00", "UTC")).toBeNull();
    expect(zonedToUtc("2026-13-01 10:00", "UTC")).toBeNull();
    expect(zonedToUtc("not a date", "UTC")).toBeNull();
    expect(zonedToUtc("2026-01-01 00:00", "Not/AZone")).toBe(
      Date.UTC(2026, 0, 1),
    );
  });
});

describe("announcement bars", () => {
  it("keeps at most 5 bars and gives each a name", () => {
    const cfg = sanitizeConfig(
      { bars: Array.from({ length: 8 }, () => ({})) },
      "UTC",
    );
    expect(cfg.bars).toHaveLength(5);
    expect(cfg.bars.every((b) => b.name === "Untitled bar")).toBe(true);
  });
});

describe("low stock alert", () => {
  const cfg = sanitizeLowStock({ enabled: true, threshold: 10 });

  it("shows the real count only at or below the threshold", () => {
    expect(stockMessage(cfg, 3)).toEqual({ text: "Hurry! Only 3 left in stock", fill: 30 });
    expect(stockMessage(cfg, 10)?.fill).toBe(100);
    expect(stockMessage(cfg, 11)).toBeNull();
  });

  it("hides for sold out and untracked stock", () => {
    expect(stockMessage(cfg, 0)).toBeNull();
    expect(stockMessage(cfg, -2)).toBeNull();
    expect(stockMessage(cfg, null)).toBeNull();
  });

  it("uses the last-one message, falling back to the normal one when it's empty", () => {
    expect(stockMessage(cfg, 1)?.text).toBe("Last one in stock!");
    expect(stockMessage({ ...cfg, lastOneMessage: "" }, 1)?.text).toBe("Hurry! Only 1 left in stock");
  });

  it("can leave the number out", () => {
    expect(stockMessage({ ...cfg, display: "text" }, 2)?.text).toBe("Low stock - order soon");
  });

  it("keeps a sliver of bar visible and cleans junk settings", () => {
    expect(stockMessage(sanitizeLowStock({ threshold: 100 }), 1)?.fill).toBe(6);
    const junk = sanitizeLowStock({ threshold: 0, display: "fake", bg: "red", fontWeight: 900 });
    expect(junk.threshold).toBe(1);
    expect(junk.display).toBe("count");
    expect(junk.bg).toBe(LOW_STOCK_DEFAULTS.bg);
    expect(junk.fontWeight).toBe(LOW_STOCK_DEFAULTS.fontWeight);
    expect(junk.testStock).toBe(0);
    expect(junk.animation).toBe("none");
    expect(sanitizeLowStock({ animation: "blink" }).animation).toBe("blink");
    expect(sanitizeLowStock({ animation: "strobe" }).animation).toBe("none");
    expect(sanitizeLowStock({ testStock: 4 }).testStock).toBe(4);
    expect(sanitizeLowStock({ testStock: 999 }).testStock).toBe(100);
  });
});

describe("low stock alert per product", () => {
  const rule = (n: number, extra: object = {}) => ({ ...product(n), ...extra });
  const cfg = sanitizeLowStock({
    threshold: 10,
    display: "count",
    products: [
      rule(1, { show: false }),
      rule(2, { threshold: 3, display: "text", textMessage: "Selling fast" }),
      rule(3),
      rule(3), // duplicate: dropped
      { id: "bad" },
    ],
  });

  it("keeps valid, unique product rules", () => {
    expect(cfg.products.map((r) => r.id)).toEqual([1, 2, 3]);
  });

  it("uses the main settings for products without a rule, and turns it off when asked", () => {
    expect(settingsFor(cfg, 99)).toBe(cfg);
    expect(settingsFor(cfg, 1)).toBeNull();
  });

  it("applies a product's own threshold, number setting and message", () => {
    const s = settingsFor(cfg, 2);
    expect(s?.threshold).toBe(3);
    expect(stockMessage(s!, 2)?.text).toBe("Selling fast");
    expect(stockMessage(s!, 5)).toBeNull(); // above its own threshold of 3
    expect(settingsFor(cfg, 3)?.threshold).toBe(10); // 0 = main setting
  });

  it("with 'only chosen products', products without a rule get no alert", () => {
    const chosen = { ...cfg, scope: "chosen" };
    expect(settingsFor(chosen, 99)).toBeNull();
    expect(settingsFor(chosen, 3)).not.toBeNull();
  });

  it("stores only id, handle and the rule fields", () => {
    expect(storedLowStock(cfg).products[1]).toEqual({
      id: 2,
      handle: "p-2",
      show: true,
      threshold: 3,
      display: "text",
      message: "",
      textMessage: "Selling fast",
    });
  });

  it("accepts the title and price positions", () => {
    expect(sanitizeLowStock({ position: "after_price" }).position).toBe("after_price");
    expect(sanitizeLowStock({ position: "after_title" }).position).toBe("after_title");
    expect(sanitizeLowStock({ position: "footer" }).position).toBe("after_form");
  });
});

describe("URL checks (links and images merchants enter)", () => {
  it("accepts store paths and http(s) links", () => {
    expect(safeUrl("/collections/all")).toBe("/collections/all");
    expect(safeUrl("https://example.com/x?y=1")).toBe("https://example.com/x?y=1");
  });

  it("refuses links to other hosts disguised as paths, and anything that breaks out of href or CSS", () => {
    expect(safeUrl("//evil.example/x")).toBe("");
    expect(safeUrl("javascript:alert(1)")).toBe("");
    expect(safeUrl('https://a.com/x") ; background:url("//evil')).toBe("");
    expect(safeUrl("https://a.com/x y")).toBe("");
    expect(safeUrl("/x<script>")).toBe("");
  });

  it("image URLs must be https", () => {
    expect(safeHttpsUrl("https://cdn.shopify.com/a.png")).toBe("https://cdn.shopify.com/a.png");
    expect(safeHttpsUrl("http://cdn.shopify.com/a.png")).toBe("");
    expect(safeHttpsUrl("/a.png")).toBe("");
  });

  it("a bar's background image can't inject CSS", () => {
    const cfg = sanitizeConfig({ bars: [{ bgImage: 'https://a.com/i.png") , url("//evil' }] }, "UTC");
    expect(cfg.bars[0].bgImage).toBe("");
  });
});
