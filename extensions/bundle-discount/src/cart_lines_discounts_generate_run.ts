// Bundle discount, written by the app (app/routes/app.bundles.tsx) to this discount's metafields:
//
// - $app:bundles, bundles_2, bundles_3, bundles_4: the merchant's own bundles, split over several
//   metafields because a function only receives metafield values up to 10 KB each. Each bundle is
//   [percent, title, [productId, ...]]. When every product of a bundle is in the cart, its
//   percentage comes off one of each; two of everything gets it twice, and so on.
// - $app:smart: { p: percent, t: title, m: minimum products } for smart bundles. The storefront adds
//   a smart bundle's products with the line property _boostify_bundle = "smart:<random id>"; lines
//   sharing that value (at least m different products, never fewer than 2, and with "build your
//   own" on at most x) get the smart percentage, one of each per complete set.
//
// Own bundles go first; a unit of a product is never discounted twice.

import {
  DiscountClass,
  ProductDiscountSelectionStrategy,
  type CartInput,
  type CartLinesDiscountsGenerateRunResult,
  type ProductDiscountCandidate,
  type ProductDiscountCandidateTarget,
} from "../generated/api";

type CartLine = CartInput["cart"]["lines"][number];
type Discount = CartInput["discount"];

/** A bundle as the function uses it: product ids are full gids. */
interface Bundle {
  percent: number;
  title: unknown;
  products: string[];
}

/** The $app:smart metafield: p = percent, t = title, m = minimum products, x = maximum (builder). */
interface SmartSettings {
  p?: unknown;
  t?: unknown;
  m?: unknown;
  x?: unknown;
}

const PRODUCT_GID = "gid://shopify/Product/";

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

// Both the current compact form and the first version's [{ title, percent, products: [gid] }].
// Bundles with a product that isn't in the cart can't apply, so they are skipped before anything
// is built for them (inCart: the cart's product gids).
function readBundles(
  discount: Discount,
  inCart: ReadonlySet<string>,
): Bundle[] {
  const out: Bundle[] = [];
  for (const field of [
    discount.bundles,
    discount.bundles2,
    discount.bundles3,
    discount.bundles4,
  ]) {
    const list = field?.jsonValue;
    if (!Array.isArray(list)) continue;
    for (const b of list as unknown[]) {
      if (Array.isArray(b)) {
        const ids: unknown[] = Array.isArray(b[2]) ? b[2] : [];
        const products: string[] = [];
        let complete = true;
        for (const id of ids) {
          const gid = PRODUCT_GID + String(id);
          if (!inCart.has(gid)) {
            complete = false;
            break;
          }
          products.push(gid);
        }
        if (!complete) continue;
        out.push({ percent: Number(b[0]), title: b[1], products });
      } else if (isRecord(b)) {
        const products = Array.isArray(b.products) ? b.products.map(String) : [];
        if (!products.every((id) => inCart.has(id))) continue;
        out.push({ percent: Number(b.percent), title: b.title, products });
      }
    }
  }
  return out;
}

export function cartLinesDiscountsGenerateRun(
  input: CartInput,
): CartLinesDiscountsGenerateRunResult {
  if (
    !input.discount.discountClasses.includes(DiscountClass.Product) ||
    !input.cart.lines.length
  ) {
    return { operations: [] };
  }
  const rawSmart = input.discount.smart?.jsonValue;
  const smart: SmartSettings = isRecord(rawSmart) ? rawSmart : {};
  const smartPercent = Number(smart.p);
  const smartMin = Math.max(2, Math.round(Number(smart.m)) || 2);
  // With "build your own" on, x is the most products a customer may put in one smart bundle
  const smartMax =
    Number(smart.x) >= smartMin ? Math.round(Number(smart.x)) : Infinity;

  // Units of each cart line not yet used by an earlier bundle
  const left = new Map<string, number>();
  const linesByProduct = new Map<string, CartLine[]>();
  const smartGroups = new Map<string, Map<string, CartLine[]>>();
  const push = <K>(map: Map<K, CartLine[]>, key: K, line: CartLine) => {
    const lines = map.get(key);
    if (lines) lines.push(line);
    else map.set(key, [line]);
  };
  for (const line of input.cart.lines) {
    const productId =
      "product" in line.merchandise ? line.merchandise.product.id : null;
    if (!productId) continue;
    left.set(line.id, line.quantity);
    push(linesByProduct, productId, line);
    const tag = line.bundle?.value;
    if (typeof tag === "string" && tag.startsWith("smart:")) {
      let group = smartGroups.get(tag);
      if (!group) smartGroups.set(tag, (group = new Map()));
      push(group, productId, line);
    }
  }

  const inCart = new Set(linesByProduct.keys());
  const bundles = readBundles(input.discount, inCart);

  const unitsLeft = (line: CartLine) => left.get(line.id) ?? 0;

  // Take `sets` units of every product from these lines; returns the discount targets
  const take = (
    productIds: string[],
    linesOf: (productId: string) => CartLine[],
    sets: number,
  ): ProductDiscountCandidateTarget[] => {
    const targets: ProductDiscountCandidateTarget[] = [];
    for (const productId of productIds) {
      let need = sets;
      for (const line of linesOf(productId)) {
        const n = Math.min(need, unitsLeft(line));
        if (n <= 0) continue;
        left.set(line.id, unitsLeft(line) - n);
        targets.push({ cartLine: { id: line.id, quantity: n } });
        need -= n;
        if (!need) break;
      }
    }
    return targets;
  };
  const unitsIn = (lines: CartLine[]) =>
    lines.reduce((sum, line) => sum + unitsLeft(line), 0);
  // Complete sets (one of each product) left; stops at the first product with none
  const completeSets = (
    productIds: string[],
    linesOf: (productId: string) => CartLine[],
  ): number => {
    let sets = Infinity;
    for (const productId of productIds) {
      const units = unitsIn(linesOf(productId));
      if (units <= 0) return 0;
      if (units < sets) sets = units;
    }
    return sets;
  };

  const candidates: ProductDiscountCandidate[] = [];
  const add = (
    title: unknown,
    percent: number,
    targets: ProductDiscountCandidateTarget[],
  ) =>
    candidates.push({
      message: title ? String(title).slice(0, 60) : "Bundle discount",
      targets,
      // Decimal is serialized as a string ("15")
      value: { percentage: { value: String(Math.min(100, percent)) } },
    });

  const ownLines = (id: string) => linesByProduct.get(id) ?? [];
  for (const bundle of bundles) {
    const products = [...new Set(bundle.products)];
    if (!(bundle.percent > 0) || products.length < 2) continue;
    const sets = completeSets(products, ownLines);
    if (!(sets > 0)) continue;
    add(bundle.title, bundle.percent, take(products, ownLines, sets));
  }

  if (smartPercent > 0) {
    for (const group of smartGroups.values()) {
      const products = [...group.keys()];
      if (products.length < smartMin || products.length > smartMax) continue;
      const groupLines = (id: string) => group.get(id) ?? [];
      const sets = completeSets(products, groupLines);
      if (!(sets > 0)) continue;
      add(smart.t, smartPercent, take(products, groupLines, sets));
    }
  }

  if (!candidates.length) return { operations: [] };
  return {
    operations: [
      {
        productDiscountsAdd: {
          candidates,
          selectionStrategy: ProductDiscountSelectionStrategy.All,
        },
      },
    ],
  };
}
