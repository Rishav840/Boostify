import { useMoney } from "../settings";
import lowStockCss from "../low-stock.generated.css?raw";
import { FONT_STACKS } from "../fonts";
import { stockMessage, type LowStockConfig } from "../lowstock";
import type { CssVars } from "./cssVars";

// Same markup and CSS as the storefront snippet (boostify-low-stock.liquid), on a sample product
// page with a title, a price and an Add to Cart button, so each position shows where it lands.
// `cfg` is the settings for the product being previewed (settingsFor), or null when the alert is
// off for it. `stock` is the sample stock level.
export function LowStockPreview({
  cfg,
  stock,
  title = "Ceramide Lotion - 200 ml",
  base,
}: {
  cfg: LowStockConfig | null;
  stock: number;
  title?: string;
  /** The main settings, for the look and position when the alert is off for this product */
  base: LowStockConfig;
}) {
  const look = cfg || base;
  const { money } = useMoney();
  const msg = cfg ? stockMessage(cfg, stock) : null;
  const vars: CssVars = {
    "--ls-bg": look.bg,
    "--ls-text": look.textColor,
    "--ls-bar": look.barColor,
    "--ls-track": look.trackColor,
    "--ls-radius": `${look.radius}px`,
    "--ls-size": `${look.fontSize}px`,
    "--ls-weight": look.fontWeight,
    "--ls-font": FONT_STACKS[look.fontFamily] || "inherit",
  };

  const alert = msg ? (
    <div
      className={[
        "boostify-ls",
        look.border ? "boostify-ls--border" : "",
        look.animation !== "none" ? `boostify-ls--${look.animation}` : "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={vars}
    >
      <p className="boostify-ls__line">
        {look.icon ? (
          <span className="boostify-ls__icon" aria-hidden="true">
            {look.icon}
          </span>
        ) : null}
        <span className="boostify-ls__text">{msg.text}</span>
      </p>
      {look.showBar && cfg?.display !== "text" ? (
        <div className="boostify-ls__track" aria-hidden="true">
          <div className="boostify-ls__fill" style={{ width: `${msg.fill}%` }} />
        </div>
      ) : null}
    </div>
  ) : (
    <p style={{ margin: "12px 0", color: "#616161", fontSize: 13 }}>
      {!cfg
        ? "The alert is turned off for this product."
        : `Nothing shows at ${stock} in stock: the alert only appears at ${cfg.threshold} or fewer.`}
    </p>
  );
  const at = (position: string) => (look.position === position ? alert : null);

  return (
    <div
      style={{
        padding: 16,
        borderRadius: 10,
        border: "1px solid #e1e3e5",
        background: "#f1f2f4",
      }}
    >
      <style>{lowStockCss}</style>
      <div style={{ maxWidth: 420, background: "#fff", padding: 16, borderRadius: 8 }}>
        <div style={{ fontWeight: 600, fontSize: 18 }}>{title}</div>
        {at("after_title")}
        <div style={{ margin: "6px 0 12px" }}>
          {money(99900)} <s style={{ color: "#8a8a8a", marginLeft: 6 }}>{money(149900)}</s>
        </div>
        {at("after_price")}
        {at("before_form")}
        <div
          style={{
            padding: "12px 16px",
            borderRadius: 8,
            background: "#111",
            color: "#fff",
            textAlign: "center",
            fontWeight: 600,
          }}
        >
          Add to cart
        </div>
        {at("after_form")}
      </div>
    </div>
  );
}
