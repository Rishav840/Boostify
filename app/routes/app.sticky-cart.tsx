import type { Route } from "./+types/app.sticky-cart";
import { useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { loadSetting, saveFeature } from "../settings.server";
import { themeEditorUrl, useAppInfo, useSettingsForm } from "../settings";
import { sanitizeSticky } from "../stickycart";
import { StickyPreview } from "../components/StickyPreview";
import { Check, Color, Select, Text, SaveButton } from "../components/controls";
import { FONT_OPTIONS } from "../fonts";

export { shouldRevalidate } from "../settings";

export const loader = async ({ request }: Route.LoaderArgs) => {
  const { admin } = await authenticate.admin(request);
  const { config } = await loadSetting(admin, "sticky_atc", sanitizeSticky);
  return { config };
};

export const action = async ({ request }: Route.ActionArgs) => {
  const { admin } = await authenticate.admin(request);
  return saveFeature(admin, request, "sticky_atc", sanitizeSticky);
};

export default function StickyCart() {
  const { config: initial } = useLoaderData<typeof loader>();
  const { cfg, set, dirty, save, saving } = useSettingsForm(initial);
  const editor = themeEditorUrl(useAppInfo(), "sticky-add-to-cart", "product");

  return (
    <s-page heading="Sticky Add to Cart">
      <SaveButton saving={saving} dirty={dirty} onSave={() => save()} />

      <s-section heading="Preview">
        <StickyPreview cfg={cfg} />
        <div style={{ marginTop: 10 }}>
          <s-text color="subdued">
            On your store this bar slides in on product pages once the visitor
            scrolls past the normal Add to Cart button.
          </s-text>
        </div>
      </s-section>

      <s-section heading="Turn it on">
        <s-stack gap="base">
          <Check
            label="Show the sticky Add to Cart bar on product pages"
            checked={cfg.enabled}
            onValue={(v) => set({ enabled: v })}
          />
          <s-paragraph>
            The bar also needs the Boostify app embed switched on in your theme
            (one time).
          </s-paragraph>
          <div>
            <s-button href={editor} target="_blank">
              Open theme editor
            </s-button>
          </div>
        </s-stack>
      </s-section>

      <s-section heading="What to show">
        <s-stack gap="base">
          <Check
            label="Product image"
            checked={cfg.showImage}
            onValue={(v) => set({ showImage: v })}
          />
          <Check
            label="Product title"
            checked={cfg.showTitle}
            onValue={(v) => set({ showTitle: v })}
          />
          <Check
            label="Price"
            checked={cfg.showPrice}
            onValue={(v) => set({ showPrice: v })}
          />
          <Check
            label="Original price (crossed out, when on sale)"
            checked={cfg.showCompare}
            onValue={(v) => set({ showCompare: v })}
          />
          <Check
            label="Quantity selector"
            checked={cfg.showQuantity}
            onValue={(v) => set({ showQuantity: v })}
          />
        </s-stack>
      </s-section>

      <s-section heading="Button">
        <s-stack gap="base">
          <Text
            label="Button text"
            value={cfg.buttonText}
            onValue={(v) => set({ buttonText: v })}
          />
          <Text
            label="Sold-out text"
            value={cfg.soldOutText}
            onValue={(v) => set({ soldOutText: v })}
          />
          <Text
            label="“Added” text"
            value={cfg.addedText}
            onValue={(v) => set({ addedText: v })}
          />
          <Select
            label="After the customer adds to cart"
            value={cfg.afterAdd}
            onValue={(v) => set({ afterAdd: v })}
            options={[
              ["stay", "Stay on the page and show “Added”"],
              ["cart", "Go to the cart page"],
              ["checkout", "Go straight to checkout"],
            ]}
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
        </s-stack>
      </s-section>

      <s-section heading="Look">
        <s-stack gap="base">
          <Color
            label="Bar background"
            value={cfg.bg}
            onValue={(v) => set({ bg: v })}
          />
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
          <Select
            label="Corners"
            value={cfg.radius}
            onValue={(v) => set({ radius: Number(v) })}
            options={[
              [0, "Square"],
              [8, "Slightly rounded"],
              [12, "Rounded"],
              [24, "Very rounded"],
            ]}
          />
          <Select
            label="Space around the bar"
            value={cfg.inset}
            onValue={(v) => set({ inset: Number(v) })}
            options={[
              [0, "None (edge to edge)"],
              [8, "Small"],
              [12, "Medium"],
              [20, "Large"],
            ]}
          />
          <Check
            label="Limit the width on large screens"
            checked={cfg.boxed}
            onValue={(v) => set({ boxed: v })}
          />
          <Check
            label="Drop shadow"
            checked={cfg.shadow}
            onValue={(v) => set({ shadow: v })}
          />
          <Check
            label="Thin outline"
            checked={cfg.border}
            onValue={(v) => set({ border: v })}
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
            options={[13, 14, 15, 16, 17, 18].map((n) => [n, `${n}px`])}
          />
        </s-stack>
      </s-section>

      <s-section heading="Position and devices">
        <s-stack gap="base">
          <Select
            label="Position"
            value={cfg.position}
            onValue={(v) => set({ position: v })}
            options={[
              ["bottom", "Bottom of the screen"],
              ["top", "Top of the screen"],
            ]}
          />
          <Select
            label="Show on"
            value={cfg.devices}
            onValue={(v) => set({ devices: v })}
            options={[
              ["both", "Phones and computers"],
              ["mobile", "Phones only"],
              ["desktop", "Computers only"],
            ]}
          />
          <Select
            label="When to show"
            value={cfg.appear}
            onValue={(v) => set({ appear: v })}
            options={[
              [
                "scroll",
                "After the normal Add to Cart button scrolls out of view",
              ],
              ["always", "Always visible"],
            ]}
          />
        </s-stack>
      </s-section>
    </s-page>
  );
}

export const headers = (headersArgs: Route.HeadersArgs) => boundary.headers(headersArgs);
