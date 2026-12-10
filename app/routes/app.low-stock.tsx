import type { Route } from "./+types/app.low-stock";
import { useState } from "react";
import { useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { loadSetting, saveFeature } from "../settings.server";
import { themeEditorUrl, useAppInfo, useSettingsForm } from "../settings";
import { withProductDetails } from "../products.server";
import { pickedProduct } from "../products";
import {
  MAX_LOW_STOCK_PRODUCTS,
  sanitizeLowStock,
  settingsFor,
  storedLowStock,
  type LowStockRule,
} from "../lowstock";
import { LowStockPreview } from "../components/LowStockPreview";
import { Check, Color, Num, SaveButton, Select, Text } from "../components/controls";
import { FONT_OPTIONS } from "../fonts";

export { shouldRevalidate } from "../settings";

export const loader = async ({ request }: Route.LoaderArgs) => {
  const { admin } = await authenticate.admin(request);
  const { config } = await loadSetting(admin, "low_stock", sanitizeLowStock);
  try {
    config.products = await withProductDetails(admin, config.products);
  } catch {
    // Product lookup failed: the rules still show, with handles as names.
  }
  return { config };
};

export const action = async ({ request }: Route.ActionArgs) => {
  const { admin } = await authenticate.admin(request);
  return saveFeature(admin, request, "low_stock", sanitizeLowStock, storedLowStock);
};

export default function LowStock() {
  const { config: initial } = useLoaderData<typeof loader>();
  const shopify = useAppBridge();
  const { cfg, set, dirty, save, saving } = useSettingsForm(initial);
  const [sample, setSample] = useState(3);
  const [previewProduct, setPreviewProduct] = useState("main"); // "main" or a product id
  const editor = themeEditorUrl(useAppInfo(), "low-stock", "product");
  const setRule = (id: number, patch: Partial<LowStockRule>) =>
    set({ products: cfg.products.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const pickProducts = async () => {
    const picked = await shopify.resourcePicker({
      type: "product",
      multiple: MAX_LOW_STOCK_PRODUCTS,
      action: "select",
      filter: { variants: false, draft: false, archived: false },
      selectionIds: cfg.products.map((r) => ({ id: r.gid })),
    });
    if (!picked) return;
    const existing = new Map(cfg.products.map((r) => [r.gid, r]));
    set({
      products: picked.slice(0, MAX_LOW_STOCK_PRODUCTS).map(
        (p): LowStockRule =>
          existing.get(p.id) || {
            ...pickedProduct(p),
            show: true,
            threshold: 0,
            display: "default",
            message: "",
            textMessage: "",
          },
      ),
    });
  };
  const previewRule = cfg.products.find((r) => String(r.id) === previewProduct);
  const previewCfg =
    previewProduct === "main"
      ? cfg.scope === "chosen"
        ? null
        : cfg
      : settingsFor(cfg, previewRule ? previewRule.id : null);
  const samples = [...new Set([1, 3, cfg.threshold, cfg.threshold + 5])].sort((a, b) => a - b);

  return (
    <s-page heading="Low Stock Alert">
      <SaveButton saving={saving} dirty={dirty} onSave={() => save()} />

      <s-section heading="Preview">
        <s-stack gap="base">
          <Select
            label="Show the preview with this many in stock"
            value={sample}
            onValue={(v) => setSample(Number(v))}
            options={samples.map((n) => [n, `${n} in stock`])}
          />
          {cfg.products.length ? (
            <Select
              label="Preview for"
              value={previewProduct}
              onValue={(v) => setPreviewProduct(v)}
              options={[
                ["main", "Any other product (main settings)"],
                ...cfg.products.map((r): [string, string] => [String(r.id), r.title]),
              ]}
            />
          ) : null}
          <LowStockPreview
            cfg={previewCfg}
            base={cfg}
            stock={sample}
            title={previewRule?.title}
          />
        </s-stack>
      </s-section>

      <s-section heading="Turn it on">
        <s-stack gap="base">
          <Check
            label="Show a low stock alert on product pages"
            checked={cfg.enabled}
            onValue={(v) => set({ enabled: v })}
          />
          <s-paragraph>
            The alert also needs the Boostify Low Stock app embed switched on in your
            theme (one time). To put it somewhere else on the page, add the Boostify
            Low Stock Alert block to your product template instead.
          </s-paragraph>
          <div>
            <s-button href={editor} target="_blank">
              Open theme editor
            </s-button>
          </div>
          <s-banner tone="info">
            The alert always shows your real inventory for the variant the customer
            picked. It only appears for products that track inventory in Shopify, and
            never for sold-out variants.
          </s-banner>
        </s-stack>
      </s-section>

      <s-section heading="When to show it">
        <s-stack gap="base">
          <Num
            label="Show when stock is at or below"
            details="For example 10: shows at 10, 9, … 1 left, and stays hidden above that."
            min={1}
            max={100}
            step={1}
            value={cfg.threshold}
            onValue={(v) => set({ threshold: Math.max(1, Math.min(100, Math.round(Number(v) || 1))) })}
          />
        </s-stack>
      </s-section>

      <s-section heading="Products">
        <s-stack gap="base">
          <Select
            label="Show the alert on"
            value={cfg.scope}
            onValue={(v) => set({ scope: v })}
            options={[
              ["all", "All products (the ones below can be turned off or changed)"],
              ["chosen", "Only the products below"],
            ]}
          />
          <s-text color="subdued">
            {cfg.scope === "all"
              ? "Add a product to turn the alert off for it, or give it its own threshold, number setting or message. Products you don't add use the main settings."
              : "Only these products show the alert. Each can have its own threshold, number setting or message; empty fields use the main settings."}
          </s-text>
          {cfg.products.map((r) => (
            <div
              key={r.id}
              style={{ border: "1px solid #e1e3e5", borderRadius: 8, padding: 12 }}
            >
              <s-stack gap="base">
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  {r.image ? (
                    <img
                      src={r.image}
                      alt=""
                      width={40}
                      height={40}
                      style={{ objectFit: "cover", borderRadius: 6 }}
                    />
                  ) : (
                    <div style={{ width: 40, height: 40, borderRadius: 6, background: "#f1f2f4" }} />
                  )}
                  <span style={{ flex: 1, fontWeight: 600 }}>{r.title}</span>
                  <s-button variant="tertiary" onClick={() => setPreviewProduct(String(r.id))}>
                    Preview
                  </s-button>
                  <s-button
                    variant="tertiary"
                    tone="critical"
                    onClick={() => set({ products: cfg.products.filter((x) => x.id !== r.id) })}
                  >
                    Remove
                  </s-button>
                </div>
                <Check
                  label="Show the alert on this product"
                  checked={r.show}
                  onValue={(v) => setRule(r.id, { show: v })}
                />
                {r.show ? (
                  <>
                    <Num
                      label="Show when stock is at or below (0 = main setting)"
                      min={0}
                      max={100}
                      step={1}
                      value={r.threshold}
                      onValue={(v) =>
                        setRule(r.id, {
                          threshold: Math.max(0, Math.min(100, Math.round(Number(v) || 0))),
                        })
                      }
                    />
                    <Select
                      label="Show the number left?"
                      value={r.display}
                      onValue={(v) => setRule(r.id, { display: v })}
                      options={[
                        ["default", "Main setting"],
                        ["count", "Yes - show the number"],
                        ["text", "No - just a message"],
                      ]}
                    />
                    {(r.display === "default" ? cfg.display : r.display) === "count" ? (
                      <Text
                        label="Message (empty = main message)"
                        details="{count} = how many are left"
                        placeholder={cfg.message}
                        value={r.message}
                        onValue={(v) => setRule(r.id, { message: v })}
                      />
                    ) : (
                      <Text
                        label="Message (empty = main message)"
                        placeholder={cfg.textMessage}
                        value={r.textMessage}
                        onValue={(v) => setRule(r.id, { textMessage: v })}
                      />
                    )}
                  </>
                ) : null}
              </s-stack>
            </div>
          ))}
          <div>
            <s-button onClick={pickProducts}>
              {cfg.products.length ? "Add or remove products" : "Choose products"}
            </s-button>
          </div>
        </s-stack>
      </s-section>

      <s-section heading="Test mode">
        <s-stack gap="base">
          <Num
            label="Test stock number (0 = off)"
            details="Shows this number on every product, but only in the preview above and in your theme editor, so you can check the look without changing inventory. Shoppers on your live store always see real stock."
            min={0}
            max={100}
            step={1}
            value={cfg.testStock}
            onValue={(v) => {
              const n = Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
              set({ testStock: n });
              if (n > 0) setSample(n);
            }}
          />
          {cfg.testStock > 0 ? (
            <s-banner tone="warning">
              {`Test mode is on: the theme editor shows “${cfg.testStock} in stock” on every product. Your live store is not affected. Set it back to 0 when you're done.`}
            </s-banner>
          ) : null}
        </s-stack>
      </s-section>

      <s-section heading="Text">
        <s-stack gap="base">
          <Select
            label="Show the number left?"
            value={cfg.display}
            onValue={(v) => set({ display: v })}
            options={[
              ["count", "Yes - e.g. “Only 3 left in stock”"],
              ["text", "No - just a message, e.g. “Selling fast - order soon” (your stock level stays private)"],
            ]}
          />
          {cfg.display === "count" ? (
            <>
              <Text
                label="Message"
                details="{count} = how many are left"
                value={cfg.message}
                onValue={(v) => set({ message: v })}
              />
              <Text
                label="Message when only 1 is left"
                details="Leave empty to use the message above."
                value={cfg.lastOneMessage}
                onValue={(v) => set({ lastOneMessage: v })}
              />
            </>
          ) : (
            <Text
              label="Message"
              value={cfg.textMessage}
              onValue={(v) => set({ textMessage: v })}
            />
          )}
          <Text
            label="Icon"
            details="An emoji, or leave empty for none."
            value={cfg.icon}
            onValue={(v) => set({ icon: v })}
          />
        </s-stack>
      </s-section>

      <s-section heading="Look">
        <s-stack gap="base">
          {cfg.display === "count" ? (
            <Check
              label="Stock bar (empties as stock runs out)"
              checked={cfg.showBar}
              onValue={(v) => set({ showBar: v })}
            />
          ) : (
            <s-text color="subdued">
              {
                "Without the number there's no stock bar either, and your store pages only say that stock is low, never how many you have."
              }
            </s-text>
          )}
          <Select
            label="Animation"
            details="Slow and gentle, so it catches the eye without being harsh. Turned off automatically for visitors who ask their device for reduced motion."
            value={cfg.animation}
            onValue={(v) => set({ animation: v })}
            options={[
              ["none", "None"],
              ["blink", "Blink - the message fades in and out"],
              ["pulse", "Pulse - a glowing ring around the alert"],
            ]}
          />
          <Check
            label="Thin outline"
            checked={cfg.border}
            onValue={(v) => set({ border: v })}
          />
          <Color label="Background" value={cfg.bg} onValue={(v) => set({ bg: v })} />
          <Color
            label="Text color"
            value={cfg.textColor}
            onValue={(v) => set({ textColor: v })}
          />
          <Color label="Bar color" value={cfg.barColor} onValue={(v) => set({ barColor: v })} />
          <Color
            label="Bar background"
            value={cfg.trackColor}
            onValue={(v) => set({ trackColor: v })}
          />
          <Select
            label="Corners"
            value={cfg.radius}
            onValue={(v) => set({ radius: Number(v) })}
            options={[
              [0, "Square"],
              [4, "Slightly rounded"],
              [8, "Rounded"],
              [16, "Very rounded"],
            ]}
          />
          <Select
            label="Font"
            value={cfg.fontFamily}
            onValue={(v) => set({ fontFamily: v })}
            options={FONT_OPTIONS}
          />
          <Select
            label="Font size"
            value={cfg.fontSize}
            onValue={(v) => set({ fontSize: Number(v) })}
            options={[12, 13, 14, 15, 16, 17, 18].map((n) => [n, `${n}px`])}
          />
          <Select
            label="Font weight"
            value={cfg.fontWeight}
            onValue={(v) => set({ fontWeight: Number(v) })}
            options={[
              [400, "Regular"],
              [500, "Medium"],
              [600, "Semi-bold"],
              [700, "Bold"],
            ]}
          />
          <Select
            label="Position on the product page"
            value={cfg.position}
            onValue={(v) => set({ position: v })}
            options={[
              ["after_title", "Below the product title"],
              ["after_price", "Below the price"],
              ["before_form", "Above the Add to Cart button"],
              ["after_form", "Below the Add to Cart button"],
            ]}
          />
        </s-stack>
      </s-section>
    </s-page>
  );
}

export const headers = (headersArgs: Route.HeadersArgs) => boundary.headers(headersArgs);
