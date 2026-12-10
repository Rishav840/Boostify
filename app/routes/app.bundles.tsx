import type { Route } from "./+types/app.bundles";
import { useState } from "react";
import { useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate, type AdminApi } from "../shopify.server";
import {
  graphqlError,
  loadSetting,
  postedSetting,
  saveSetting,
  setMetafields,
} from "../settings.server";
import { themeEditorUrl, useAppInfo, useSettingsForm } from "../settings";
import { withProductDetails } from "../products.server";
import { pickedProduct } from "../products";
import {
  MAX_BUNDLES,
  MAX_BUNDLE_PRODUCTS,
  discountMetafields,
  newBundle,
  sanitizeBundles,
  storedBundles,
  type Bundle,
  type BundleConfig,
} from "../bundles";
import { BundlePreview } from "../components/BundlePreview";
import { Check, Color, Num, SaveButton, Select, Text } from "../components/controls";
import { FONT_OPTIONS } from "../fonts";

// The checkout discount is one automatic app discount (extensions/bundle-discount) whose
// $app:bundles metafields hold every bundle. Its id is kept in boostify.bundles_discount.
const DISCOUNT_ID = `#graphql
  query BoostifyBundleDiscountId {
    currentAppInstallation {
      id
      discount: metafield(namespace: "boostify", key: "bundles_discount") { value }
    }
  }`;

const DISCOUNT_STATUS = `#graphql
  query BoostifyBundleDiscount($id: ID!) {
    discountNode(id: $id) {
      id
      discount {
        ... on DiscountAutomaticApp { status }
      }
    }
  }`;

const CREATE_DISCOUNT = `#graphql
  mutation BoostifyBundleDiscountCreate($discount: DiscountAutomaticAppInput!) {
    discountAutomaticAppCreate(automaticAppDiscount: $discount) {
      automaticAppDiscount { discountId }
      userErrors { field message }
    }
  }`;

export { shouldRevalidate } from "../settings";

/** The app installation's id and the stored discount id (if a discount was created). */
async function discountIds(admin: AdminApi) {
  const res = await admin.graphql(DISCOUNT_ID);
  const inst = (await res.json()).data?.currentAppInstallation;
  if (!inst?.id) throw new Error("Could not find the app installation");
  return { ownerId: inst.id as string, discountId: (inst.discount?.value as string | undefined) || null };
}

/** ACTIVE, SCHEDULED, EXPIRED…, or null when there's no discount (or it was deleted). */
async function discountStatus(admin: AdminApi, id: string | null): Promise<string | null> {
  if (!id) return null;
  try {
    const res = await admin.graphql(DISCOUNT_STATUS, { variables: { id } });
    return (await res.json()).data?.discountNode?.discount?.status || null;
  } catch {
    // Missing write_discounts scope or the discount is gone: shown as "not set up"
    return null;
  }
}

/** Every bundle's products with fresh titles and pictures, in one batched lookup. */
async function withBundleProductDetails(admin: AdminApi, cfg: BundleConfig): Promise<BundleConfig> {
  const fresh = new Map(
    (await withProductDetails(admin, cfg.bundles.flatMap((b) => b.products))).map((p) => [p.gid, p]),
  );
  return {
    ...cfg,
    bundles: cfg.bundles.map((b) => ({
      ...b,
      products: b.products.flatMap((p) => fresh.get(p.gid) || []),
    })),
  };
}

/** Writes the bundles to the discount, creating it the first time; returns an error message or null. */
async function syncDiscount(
  admin: AdminApi,
  ownerId: string,
  discountId: string | null,
  status: string | null,
  cfg: BundleConfig,
): Promise<string | null> {
  const data = discountMetafields(cfg);
  if (data.error !== undefined) return data.error;
  const fields = data.values.map((v) => ({ namespace: "$app", type: "json", ...v }));

  if (discountId && status) {
    return setMetafields(admin, fields.map((f) => ({ ownerId: discountId, ...f })));
  }

  // No discount yet (or the merchant deleted it): only create one once there's something to discount
  if (!data.any) return null;
  const res = await admin.graphql(CREATE_DISCOUNT, {
    variables: {
      discount: {
        title: "Boostify bundles",
        functionHandle: "bundle-discount",
        discountClasses: ["PRODUCT"],
        startsAt: new Date().toISOString(),
        combinesWith: {
          orderDiscounts: true,
          productDiscounts: false,
          shippingDiscounts: true,
        },
        metafields: fields,
      },
    },
  });
  const body = await res.json();
  const out = body.data?.discountAutomaticAppCreate;
  const err: string | null = out?.userErrors?.[0]?.message || graphqlError(body);
  if (err || !out?.automaticAppDiscount) return err || "Could not create the discount";

  // Remember the new discount; if this fails, the next save would create a second discount
  const stored = await setMetafields(admin, [
    {
      ownerId,
      namespace: "boostify",
      key: "bundles_discount",
      type: "single_line_text_field",
      value: out.automaticAppDiscount.discountId,
    },
  ]);
  return stored ? `The discount was created but couldn't be linked: ${stored}` : null;
}

export const loader = async ({ request }: Route.LoaderArgs) => {
  const { admin } = await authenticate.admin(request);
  const [{ config }, ids] = await Promise.all([
    loadSetting(admin, "bundles", sanitizeBundles),
    discountIds(admin),
  ]);
  const [withDetails, status] = await Promise.all([
    withBundleProductDetails(admin, config).catch(() => config), // lookup failed: handles as names
    discountStatus(admin, ids.discountId),
  ]);
  return { config: withDetails, discountStatus: status };
};

export const action = async ({ request }: Route.ActionArgs) => {
  const { admin } = await authenticate.admin(request);
  const config = await postedSetting(request, sanitizeBundles);
  if (!config) return { ok: false as const, error: "Invalid data" };
  const { ownerId, discountId } = await discountIds(admin);
  const error = await saveSetting(admin, "bundles", storedBundles(config), ownerId);
  if (error) return { ok: false as const, error };

  // The storefront box is saved either way; a discount problem is reported separately
  let status = await discountStatus(admin, discountId);
  let discountError: string | null;
  try {
    discountError = await syncDiscount(admin, ownerId, discountId, status, config);
  } catch (e) {
    discountError = (e instanceof Error && e.message) || "Could not update the discount";
  }
  if (!status) status = await discountStatus(admin, (await discountIds(admin)).discountId);
  return {
    ok: true as const,
    config,
    discountStatus: status,
    ...(discountError ? { warning: `Saved, but the discount wasn't updated: ${discountError}` } : {}),
  };
};

export default function Bundles() {
  const { config: initial, discountStatus: loadedStatus } = useLoaderData<typeof loader>();
  const shopify = useAppBridge();
  const form = useSettingsForm(initial);
  const { cfg, set, setCfg, setDirty, dirty, save, saving } = form;
  // The discount's status as of the last save (it may have just been created), else from loading
  const status =
    form.result?.ok && "discountStatus" in form.result
      ? (form.result.discountStatus as string | null)
      : loadedStatus;
  const [previewId, setPreviewId] = useState<string | null>(initial.bundles[0]?.id || null);

  const setBundle = (id: string, patch: Partial<Bundle>) => {
    setCfg((c) => ({
      ...c,
      bundles: c.bundles.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    }));
    setDirty(true);
  };
  const addBundle = () => {
    const b = newBundle(cfg.bundles.length);
    set({ bundles: [...cfg.bundles, b] });
    setPreviewId(b.id);
  };
  const removeBundle = (id: string) =>
    set({ bundles: cfg.bundles.filter((b) => b.id !== id) });

  const pickProducts = async (b: Bundle) => {
    const picked = await shopify.resourcePicker({
      type: "product",
      multiple: MAX_BUNDLE_PRODUCTS,
      action: "select",
      filter: { variants: false, draft: false, archived: false },
      selectionIds: b.products.map((p) => ({ id: p.gid })),
    });
    if (!picked) return;
    setBundle(b.id, {
      products: picked.slice(0, MAX_BUNDLE_PRODUCTS).map(pickedProduct),
    });
    setPreviewId(b.id);
  };

  const previewBundle =
    cfg.bundles.find((b) => b.id === previewId) || cfg.bundles[0] || null;
  const editor = themeEditorUrl(useAppInfo(), "product-bundle", "product");
  const discounted =
    (cfg.smartEnabled && cfg.smartPercent > 0) ||
    cfg.bundles.some((b) => b.enabled && b.percent > 0 && b.products.length >= 2);
  const showSmart = previewId === "smart";

  return (
    <s-page heading="Product Bundles">
      <SaveButton saving={saving} dirty={dirty} onSave={() => save()} />

      <s-section heading="Preview">
        <BundlePreview
          cfg={cfg}
          bundle={showSmart ? null : previewBundle}
          smart={showSmart}
        />
        <div style={{ marginTop: 10 }}>
          <s-text color="subdued">
            On your store the box shows on the product page of every product in
            a bundle, with that product listed first. Prices here are samples.
          </s-text>
        </div>
      </s-section>

      <s-section heading="Turn it on">
        <s-stack gap="base">
          <Check
            label="Show bundles on product pages"
            checked={cfg.enabled}
            onValue={(v) => set({ enabled: v })}
          />
          <s-paragraph>
            The box also needs the Boostify Bundles app embed switched on in
            your theme (one time). To put it somewhere else on the page, add
            the Boostify Bundle block to your product template instead.
          </s-paragraph>
          <div>
            <s-button href={editor} target="_blank">
              Open theme editor
            </s-button>
          </div>
          {discounted ? (
            status === "ACTIVE" ? (
              <s-banner tone="success">
                The bundle discount is live: it comes off automatically in the
                cart and at checkout when every product of a bundle is in the
                cart.
              </s-banner>
            ) : status ? (
              <s-banner tone="warning">
                {`The "Boostify bundles" discount is ${status.toLowerCase()}. Turn it on in Discounts so customers get the bundle price.`}
              </s-banner>
            ) : (
              <s-banner tone="info">
                The bundle discount is created in your Discounts when you save.
              </s-banner>
            )
          ) : null}
        </s-stack>
      </s-section>

      <s-section heading="Smart bundles">
        <s-stack gap="base">
          <Check
            label="Make bundles automatically"
            details="Every product page without one of your own bundles gets a bundle of that product and 2 products Shopify recommends with it."
            checked={cfg.smartEnabled}
            onValue={(v) => {
              set({ smartEnabled: v });
              if (v) setPreviewId("smart");
            }}
          />
          {cfg.smartEnabled ? (
            <>
              <Num
                label="Smart bundle discount (%)"
                details="0 = no discount, just sold together"
                min={0}
                max={90}
                step={1}
                value={cfg.smartPercent}
                onValue={(v) =>
                  set({
                    smartPercent: Math.max(0, Math.min(90, Math.round(Number(v) || 0))),
                  })
                }
              />
              <Select
                label="Minimum products in a smart bundle"
                details="The smart discount only applies from this many products."
                value={cfg.smartMin}
                onValue={(v) => {
                  const min = Number(v);
                  set({ smartMin: min, smartMax: Math.max(min, cfg.smartMax) });
                }}
                options={[2, 3, 4, 5].map((n) => [n, `${n} products`])}
              />
              <Check
                label="Let customers build their own bundle"
                details="Customers can untick products they don't want and add others from a row of suggestions, up to the most you allow. The bundle can only be added once it has the minimum."
                checked={cfg.smartBuilder}
                onValue={(v) => {
                  set({ smartBuilder: v });
                  setPreviewId("smart");
                }}
              />
              {cfg.smartBuilder ? (
                <>
                  <Select
                    label="Most products in a bundle"
                    details="Customers can't add more than this. Can't be lower than the minimum."
                    value={cfg.smartMax}
                    onValue={(v) => {
                      set({ smartMax: Number(v) });
                      setPreviewId("smart");
                    }}
                    options={[2, 3, 4, 5, 6]
                      .filter((n) => n >= cfg.smartMin)
                      .map((n) => [n, `${n} products`])}
                  />
                  <Check
                    label="Let customers search for any product"
                    details="Adds a search box above the suggestions, so customers can add any product from your store, not only the recommended ones."
                    checked={cfg.builderSearch}
                    onValue={(v) => {
                      set({ builderSearch: v });
                      setPreviewId("smart");
                    }}
                  />
                  {cfg.builderSearch ? (
                    <Text
                      label="Search box text"
                      value={cfg.searchText}
                      onValue={(v) => set({ searchText: v })}
                    />
                  ) : null}
                  <Text
                    label="Message when the bundle is full"
                    details="{max} = the most products allowed. Leave empty to hide."
                    value={cfg.fullHint}
                    onValue={(v) => set({ fullHint: v })}
                  />
                  <Text
                    label="Suggestions heading"
                    value={cfg.moreHeading}
                    onValue={(v) => set({ moreHeading: v })}
                  />
                  <Text
                    label="Message while the bundle is too small"
                    details="{count} = products still needed, {percent} = the discount, {min} = the minimum"
                    value={cfg.builderHint}
                    onValue={(v) => set({ builderHint: v })}
                  />
                </>
              ) : null}
              <s-stack direction="inline" gap="small">
                <s-button onClick={() => setPreviewId("smart")}>Preview</s-button>
              </s-stack>
              <s-text color="subdued">
                Recommendations come from Shopify (products often bought or viewed
                together). Your own bundles below always come first.
              </s-text>
            </>
          ) : null}
        </s-stack>
      </s-section>

      <s-section heading={`Your bundles (${cfg.bundles.length})`}>
        <s-stack gap="base">
          {cfg.bundles.length === 0 ? (
            <s-paragraph>
              No bundles yet. A bundle is 2 to {MAX_BUNDLE_PRODUCTS} products
              sold together, with an optional discount.
            </s-paragraph>
          ) : null}
          {cfg.bundles.map((b, n) => (
            <div
              key={b.id}
              style={{
                border: "1px solid #e1e3e5",
                borderRadius: 8,
                padding: 12,
                outline:
                  !showSmart && previewBundle?.id === b.id ? "2px solid #005bd3" : "none",
              }}
            >
              <s-stack gap="base">
                <s-stack direction="inline" gap="small" align-items="center">
                  <s-text type="strong">{`Bundle #${n + 1}`}</s-text>
                  <s-badge tone={b.enabled ? "success" : "neutral"}>
                    {b.enabled ? "On" : "Off"}
                  </s-badge>
                  {b.products.length < 2 ? (
                    <s-badge tone="critical">Pick at least 2 products</s-badge>
                  ) : null}
                </s-stack>

                {b.products.length ? (
                  <div style={{ display: "grid", gap: 8 }}>
                    {b.products.map((p) => (
                      <div
                        key={p.gid}
                        style={{ display: "flex", alignItems: "center", gap: 10 }}
                      >
                        {p.image ? (
                          <img
                            src={p.image}
                            alt=""
                            width={40}
                            height={40}
                            style={{ objectFit: "cover", borderRadius: 6 }}
                          />
                        ) : (
                          <div
                            style={{
                              width: 40,
                              height: 40,
                              borderRadius: 6,
                              background: "#f1f2f4",
                            }}
                          />
                        )}
                        <span style={{ flex: 1 }}>{p.title}</span>
                        <s-button
                          variant="tertiary"
                          onClick={() =>
                            setBundle(b.id, {
                              products: b.products.filter((x) => x.gid !== p.gid),
                            })
                          }
                        >
                          Remove
                        </s-button>
                      </div>
                    ))}
                  </div>
                ) : null}

                <div>
                  <s-button onClick={() => pickProducts(b)}>
                    {b.products.length ? "Change products" : "Choose products"}
                  </s-button>
                </div>

                <Text
                  label="Name (shown as the discount name at checkout)"
                  placeholder="Bundle discount"
                  value={b.title}
                  onValue={(v) => setBundle(b.id, { title: v })}
                />
                <Num
                  label="Bundle discount (%)"
                  details="0 = no discount, just sold together"
                  min={0}
                  max={90}
                  step={1}
                  value={b.percent}
                  onValue={(v) =>
                    setBundle(b.id, {
                      percent: Math.max(0, Math.min(90, Math.round(Number(v) || 0))),
                    })
                  }
                />
                <Check
                  label="Show this bundle"
                  checked={b.enabled}
                  onValue={(v) => setBundle(b.id, { enabled: v })}
                />
                <s-stack direction="inline" gap="small">
                  <s-button onClick={() => setPreviewId(b.id)}>Preview</s-button>
                  <s-button tone="critical" onClick={() => removeBundle(b.id)}>
                    Delete bundle
                  </s-button>
                </s-stack>
              </s-stack>
            </div>
          ))}
          {cfg.bundles.length < MAX_BUNDLES ? (
            <div>
              <s-button onClick={addBundle}>Add bundle</s-button>
            </div>
          ) : (
            <s-banner tone="info">
              {`You've reached ${MAX_BUNDLES} bundles, the most Shopify's discount data can hold. Delete a bundle to add another, or turn on smart bundles to cover the rest of your products.`}
            </s-banner>
          )}
          <s-text color="subdued">
            A product page shows the first bundle (top of this list) that
            contains its product.
          </s-text>
        </s-stack>
      </s-section>

      <s-section heading="Text">
        <s-stack gap="base">
          <Text
            label="Heading"
            value={cfg.heading}
            onValue={(v) => set({ heading: v })}
          />
          <Text
            label="Total label"
            value={cfg.totalLabel}
            onValue={(v) => set({ totalLabel: v })}
          />
          <Text
            label="Savings badge"
            details="{amount} = money saved, {percent} = the bundle discount. Leave empty to hide."
            value={cfg.savingsText}
            onValue={(v) => set({ savingsText: v })}
          />
          <Text
            label="Button text"
            value={cfg.buttonText}
            onValue={(v) => set({ buttonText: v })}
          />
          <Text
            label="“Added” text"
            value={cfg.addedText}
            onValue={(v) => set({ addedText: v })}
          />
          <Text
            label="Sold-out text"
            value={cfg.soldOutText}
            onValue={(v) => set({ soldOutText: v })}
          />
          <Select
            label="After the customer adds the bundle"
            value={cfg.afterAdd}
            onValue={(v) => set({ afterAdd: v })}
            options={[
              ["drawer", "Open the cart drawer (cart page if the theme has none)"],
              ["cart", "Go to the cart page"],
              ["checkout", "Go straight to checkout"],
              ["stay", "Stay on the page and show “Added”"],
            ]}
          />
        </s-stack>
      </s-section>

      <s-section heading="Look">
        <s-stack gap="base">
          <Check
            label="Original prices (crossed out)"
            checked={cfg.showCompare}
            onValue={(v) => set({ showCompare: v })}
          />
          <Check
            label="Tick boxes, so customers can leave products out"
            details="The bundle discount only applies when every product is ticked (smart bundles: at least 2)."
            checked={cfg.checkboxes}
            onValue={(v) => set({ checkboxes: v })}
          />
          <Check
            label="“+” between products"
            checked={cfg.showPlus}
            onValue={(v) => set({ showPlus: v })}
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
          <Color
            label="Price color"
            value={cfg.priceColor}
            onValue={(v) => set({ priceColor: v })}
          />
          <Color
            label="Original price color"
            value={cfg.compareColor}
            onValue={(v) => set({ compareColor: v })}
          />
          <Color
            label="Savings badge color"
            value={cfg.badgeBg}
            onValue={(v) => set({ badgeBg: v })}
          />
          <Color
            label="Savings badge text color"
            value={cfg.badgeText}
            onValue={(v) => set({ badgeText: v })}
          />
          <Color
            label="Button color"
            value={cfg.btnBg}
            onValue={(v) => set({ btnBg: v })}
          />
          <Color
            label="Button text color"
            value={cfg.btnText}
            onValue={(v) => set({ btnText: v })}
          />
          <Select
            label="Corners"
            value={cfg.radius}
            onValue={(v) => set({ radius: Number(v) })}
            options={[
              [0, "Square"],
              [6, "Slightly rounded"],
              [12, "Rounded"],
              [20, "Very rounded"],
            ]}
          />
          <Select
            label="Button corners"
            value={cfg.btnRadius}
            onValue={(v) => set({ btnRadius: Number(v) })}
            options={[
              [0, "Square"],
              [6, "Slightly rounded"],
              [10, "Rounded"],
              [999, "Pill"],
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
            label="Position on the product page"
            value={cfg.position}
            onValue={(v) => set({ position: v })}
            options={[
              ["after_form", "Below the Add to Cart button"],
              ["before_form", "Above the Add to Cart button"],
            ]}
          />
        </s-stack>
      </s-section>
    </s-page>
  );
}

export const headers = (headersArgs: Route.HeadersArgs) => boundary.headers(headersArgs);
