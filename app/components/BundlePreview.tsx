import { useMoney } from "../settings";
import { FONT_STACKS } from "../fonts";
import { useState, type ReactNode } from "react";
import { useScrollEdges } from "./useScrollEdges";
import bundleCss from "../bundle.generated.css?raw";
import { savingsLine, type Bundle, type BundleConfig } from "../bundles";
import type { CssVars } from "./cssVars";

const MAX_ITEMS = 6; // same as bundle.js

// Prices aren't loaded in the dashboard, so the preview uses sample prices.
interface SampleItem {
  title: string;
  price: number;
  compare: number;
  emoji: string;
  image?: string;
}
const SAMPLE: SampleItem[] = [
  {
    title: "Ceramide Lotion - 200 ml",
    price: 99900,
    compare: 199600,
    emoji: "🧴",
  },
  {
    title: "Vitamin C Serum with Aloe",
    price: 139900,
    compare: 199900,
    emoji: "🍊",
  },
  { title: "Hand Lotion", price: 8000, compare: 24900, emoji: "🖐️" },
  { title: "Ginger Mist", price: 10000, compare: 29000, emoji: "🌿" },
  { title: "Lip Balm", price: 19900, compare: 0, emoji: "💄" },
  { title: "Sunscreen SPF 50", price: 34900, compare: 49900, emoji: "☀️" },
];

function Item({
  it,
  cfg,
  money,
  toggle,
  tick,
  inBundle,
}: {
  it: SampleItem;
  cfg: BundleConfig;
  money: (cents: number) => string;
  toggle?: ReactNode;
  tick?: ReactNode;
  inBundle?: boolean;
}) {
  return (
    <div className="boostify-bd__item">
      {tick}
      {!tick && cfg.checkboxes && !toggle ? (
        <label className="boostify-bd__tick">
          <input
            type="checkbox"
            className="boostify-bd__check"
            checked
            readOnly
            tabIndex={-1}
            aria-label={it.title}
          />
        </label>
      ) : null}
      {it.image ? (
        <img className="boostify-bd__img" src={it.image} alt="" />
      ) : (
        <div
          className="boostify-bd__img"
          style={{
            display: "grid",
            placeItems: "center",
            fontSize: inBundle ? 26 : 20,
          }}
        >
          {it.emoji}
        </div>
      )}
      <div className="boostify-bd__info">
        <span className="boostify-bd__title">{it.title}</span>
        <div className="boostify-bd__price">
          <span className="boostify-bd__now">{money(it.price)}</span>
          {cfg.showCompare && it.compare ? (
            <s className="boostify-bd__compare">{money(it.compare)}</s>
          ) : null}
        </div>
      </div>
      {toggle}
    </div>
  );
}

// Same markup and CSS as the storefront snippet (boostify-bundle.liquid) and bundle.js.
// smart = a smart bundle: the product plus Shopify's recommendations (samples here). With the
// builder on, the preview works like the store: unticking moves a product to the suggestions,
// + Add puts a suggestion in, up to the most products allowed.
export function BundlePreview({
  cfg,
  bundle,
  smart = false,
}: {
  cfg: BundleConfig;
  bundle: Bundle | null;
  smart?: boolean;
}) {
  const builder = smart && cfg.smartBuilder;
  const min = smart ? cfg.smartMin : 0;
  const max = builder
    ? Math.max(min, Math.min(MAX_ITEMS, cfg.smartMax))
    : MAX_ITEMS;
  const start = Math.min(max, Math.max(3, min));
  const [picks, setChosen] = useState(() =>
    SAMPLE.map((_, n) => n).slice(0, start),
  );
  const chosen = picks.slice(0, max); // the maximum may have been lowered after products were added
  const full = chosen.length >= max;
  const ids = builder
    ? chosen
    : SAMPLE.map((_, n) => n).slice(0, smart ? start : 2);

  const picked =
    !smart && bundle && bundle.products.length >= 2 ? bundle.products : null;
  const items: SampleItem[] = picked
    ? picked.map((p, n) => ({
        ...SAMPLE[n % SAMPLE.length],
        title: p.title,
        image: p.image,
      }))
    : ids.map((n) => SAMPLE[n]);
  const suggestions = builder
    ? SAMPLE.map((it, n) => ({ ...it, n })).filter(
        (it) => !chosen.includes(it.n),
      )
    : [];

  // Search box: on the store it searches every product; here it filters the samples
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const found = SAMPLE.map((it, n) => ({ ...it, n })).filter(
    (it) => it.n !== 0 && it.title.toLowerCase().includes(q), // not the page's own product
  );

  // ‹ › arrows over the suggestions row
  const row = useScrollEdges<HTMLDivElement>([suggestions.length, builder]);

  const missing = builder ? Math.max(0, min - items.length) : 0;
  const pct = smart
    ? items.length >= min
      ? cfg.smartPercent
      : 0
    : bundle
      ? bundle.percent
      : 10;
  const total = items.reduce((s, i) => s + i.price, 0);
  const regular = items.reduce((s, i) => s + (i.compare || i.price), 0);
  const bundlePrice = Math.round((total * (100 - pct)) / 100);
  const saved = total - bundlePrice;
  const { money } = useMoney();

  const vars: CssVars = {
    "--bd-bg": cfg.bg,
    "--bd-text": cfg.textColor,
    "--bd-price": cfg.priceColor,
    "--bd-compare": cfg.compareColor,
    "--bd-btn-bg": cfg.btnBg,
    "--bd-btn-text": cfg.btnText,
    "--bd-badge-bg": cfg.badgeBg,
    "--bd-badge-text": cfg.badgeText,
    "--bd-radius": `${cfg.radius}px`,
    "--bd-btn-radius": `${cfg.btnRadius}px`,
    "--bd-size": `${cfg.fontSize}px`,
    "--bd-font": FONT_STACKS[cfg.fontFamily] || "inherit",
  };
  const classes = [
    "boostify-bd",
    cfg.border ? "boostify-bd--border" : "",
    builder || cfg.checkboxes ? "boostify-bd--checks" : "",
    builder ? "boostify-bd--builder" : "",
  ].filter(Boolean);

  return (
    <div
      style={{
        padding: 16,
        borderRadius: 10,
        border: "1px solid #e1e3e5",
        background: "#f1f2f4",
      }}
    >
      <style>{bundleCss}</style>
      <div style={{ maxWidth: 440 }}>
        <div className={classes.join(" ")} style={{ ...vars, margin: 0 }}>
          {cfg.heading ? (
            <p className="boostify-bd__heading">{cfg.heading}</p>
          ) : null}
          <div className="boostify-bd__items">
            {items.map((it, n) => (
              <div key={builder ? ids[n] : n} style={{ display: "contents" }}>
                {cfg.showPlus && n > 0 ? (
                  <div className="boostify-bd__plus" aria-hidden="true">
                    +
                  </div>
                ) : null}
                <Item
                  it={it}
                  cfg={cfg}
                  money={money}
                  inBundle
                  tick={
                    builder ? (
                      <label className="boostify-bd__tick">
                        <input
                          type="checkbox"
                          className="boostify-bd__check"
                          checked
                          disabled={n === 0}
                          aria-label={
                            n === 0 ? it.title : `Keep in bundle: ${it.title}`
                          }
                          onChange={() =>
                            setChosen((c) => c.filter((x) => x !== ids[n]))
                          }
                        />
                      </label>
                    ) : null
                  }
                />
              </div>
            ))}
          </div>
          {builder && (suggestions.length || cfg.builderSearch) ? (
            <div className="boostify-bd__more">
              {cfg.moreHeading ? (
                <p className="boostify-bd__more-title">{cfg.moreHeading}</p>
              ) : null}
              {cfg.builderSearch ? (
                <div className="boostify-bd__search">
                  <input
                    type="search"
                    className="boostify-bd__search-input"
                    placeholder={cfg.searchText}
                    aria-label={cfg.searchText}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  {query.trim().length >= 2 ? (
                    <div className="boostify-bd__results">
                      {found.length ? (
                        found.map((it) => (
                          <div className="boostify-bd__result" key={it.n}>
                            <div
                              className="boostify-bd__result-img"
                              style={{ display: "grid", placeItems: "center" }}
                            >
                              {it.emoji}
                            </div>
                            <span className="boostify-bd__result-title">
                              {it.title}
                            </span>
                            <button
                              type="button"
                              className="boostify-bd__toggle boostify-bd__toggle--add"
                              disabled={chosen.includes(it.n) || full}
                              onClick={() => {
                                setChosen((c) => [...c.slice(0, max), it.n]);
                                setQuery("");
                              }}
                            >
                              {chosen.includes(it.n) ? "In bundle ✓" : "+ Add"}
                            </button>
                          </div>
                        ))
                      ) : (
                        <p className="boostify-bd__results-empty">
                          No products found
                        </p>
                      )}
                    </div>
                  ) : null}
                </div>
              ) : null}
              {full && cfg.fullHint ? (
                <p className="boostify-bd__full">
                  {cfg.fullHint.replace(/\{max\}/g, String(max))}
                </p>
              ) : null}
              <div className="boostify-bd__rail" hidden={!suggestions.length}>
                <button
                  type="button"
                  className="boostify-bd__arrow boostify-bd__arrow--prev"
                  aria-label="Previous products"
                  hidden={row.edges.start}
                  onClick={() => row.scrollBy(-1)}
                >
                  ‹
                </button>
                <button
                  type="button"
                  className="boostify-bd__arrow boostify-bd__arrow--next"
                  aria-label="More products"
                  hidden={!row.edges.show || row.edges.end}
                  onClick={() => row.scrollBy(1)}
                >
                  ›
                </button>
                <div
                  className="boostify-bd__more-list"
                  ref={row.ref}
                  onScroll={row.update}
                >
                  {suggestions.map((it) => (
                    <Item
                      key={it.n}
                      it={it}
                      cfg={cfg}
                      money={money}
                      toggle={
                        <button
                          type="button"
                          className="boostify-bd__toggle boostify-bd__toggle--add"
                          aria-label={`Add to bundle: ${it.title}`}
                          disabled={full}
                          onClick={() =>
                            setChosen((c) => [...c.slice(0, max), it.n])
                          }
                        >
                          + Add
                        </button>
                      }
                    />
                  ))}
                </div>
              </div>
            </div>
          ) : null}
          <div className="boostify-bd__footer">
            <div className="boostify-bd__total">
              {cfg.totalLabel ? (
                <span className="boostify-bd__label">{cfg.totalLabel}</span>
              ) : null}
              <strong className="boostify-bd__sum">{money(bundlePrice)}</strong>
              {cfg.showCompare && regular > bundlePrice ? (
                <s className="boostify-bd__was">{money(regular)}</s>
              ) : null}
              {pct > 0 && cfg.savingsText ? (
                <span className="boostify-bd__badge">
                  {savingsLine(cfg.savingsText, pct, money(saved))}
                </span>
              ) : null}
            </div>
            {missing ? (
              <p className="boostify-bd__hint">
                {cfg.builderHint
                  .replace(/\{count\}/g, String(missing))
                  .replace(/\{percent\}/g, `${cfg.smartPercent}%`)
                  .replace(/\{min\}/g, String(min))}
              </p>
            ) : null}
            <button
              type="button"
              className="boostify-bd__btn"
              tabIndex={-1}
              disabled={missing > 0}
            >
              {cfg.buttonText}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
