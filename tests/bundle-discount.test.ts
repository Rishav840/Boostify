// The bundle-discount Shopify Function (extensions/bundle-discount), run directly on sample carts.
import { describe, expect, it } from "vitest";
import { cartLinesDiscountsGenerateRun as run } from "../extensions/bundle-discount/src/cart_lines_discounts_generate_run";
import {
  DiscountClass,
  type CartInput,
  type CartLinesDiscountsGenerateRunResult,
  type ProductDiscountCandidate,
} from "../extensions/bundle-discount/generated/api";

type Line = CartInput["cart"]["lines"][number];
interface Options {
  bundles?: unknown[];
  bundles2?: unknown[];
  smart?: Record<string, unknown>;
  classes?: DiscountClass[];
}

const P = (n: number) => `gid://shopify/Product/${n}`;
const line = (
  id: string,
  product: number,
  quantity = 1,
  bundle?: string,
): Line => ({
  id,
  quantity,
  bundle: bundle ? { value: bundle } : null,
  merchandise: { product: { id: P(product) } },
});
const input = (
  lines: Line[],
  {
    bundles = [],
    bundles2,
    smart = {},
    classes = [DiscountClass.Product],
  }: Options = {},
): CartInput => ({
  cart: { lines },
  discount: {
    discountClasses: classes,
    bundles: { jsonValue: bundles },
    bundles2: bundles2 ? { jsonValue: bundles2 } : null,
    bundles3: null,
    bundles4: null,
    smart: { jsonValue: smart },
  },
});
const candidates = (
  result: CartLinesDiscountsGenerateRunResult,
): ProductDiscountCandidate[] => {
  const op = result.operations[0];
  return (
    (op && "productDiscountsAdd" in op && op.productDiscountsAdd?.candidates) ||
    []
  );
};
const targets = (c: ProductDiscountCandidate) =>
  c.targets.map((t) => [t.cartLine.id, t.cartLine.quantity]);

describe("bundle-discount function", () => {
  it("does nothing for an empty cart or without the PRODUCT class", () => {
    expect(run(input([], { bundles: [[10, "B", [1, 2]]] }))).toEqual({
      operations: [],
    });
    expect(
      run(
        input([line("a", 1), line("b", 2)], {
          bundles: [[10, "B", [1, 2]]],
          classes: [DiscountClass.Order],
        }),
      ),
    ).toEqual({ operations: [] });
  });

  it("discounts one of each product when the whole bundle is in the cart", () => {
    const res = run(
      input([line("a", 1), line("b", 2)], { bundles: [[15, "Duo", [1, 2]]] }),
    );
    const [c] = candidates(res);
    expect(c.message).toBe("Duo");
    expect(c.value).toEqual({ percentage: { value: "15" } });
    expect(targets(c)).toEqual([
      ["a", 1],
      ["b", 1],
    ]);
    expect(res.operations[0]).toMatchObject({
      productDiscountsAdd: { selectionStrategy: "ALL" },
    });
  });

  it("does not discount an incomplete bundle", () => {
    expect(
      run(input([line("a", 1, 3)], { bundles: [[10, "B", [1, 2]]] })),
    ).toEqual({ operations: [] });
  });

  it("counts complete sets: 3 of A and 2 of B is 2 sets", () => {
    const [c] = candidates(
      run(
        input([line("a", 1, 3), line("b", 2, 2)], {
          bundles: [[10, "B", [1, 2]]],
        }),
      ),
    );
    expect(targets(c)).toEqual([
      ["a", 2],
      ["b", 2],
    ]);
  });

  it("collects units of one product spread over several lines (different variants)", () => {
    const [c] = candidates(
      run(
        input([line("a1", 1), line("a2", 1), line("b", 2, 2)], {
          bundles: [[10, "B", [1, 2]]],
        }),
      ),
    );
    expect(targets(c)).toEqual([
      ["a1", 1],
      ["a2", 1],
      ["b", 2],
    ]);
  });

  it("never discounts a unit twice when bundles overlap; the first bundle wins", () => {
    const res = run(
      input([line("a", 1), line("b", 2), line("c", 3)], {
        bundles: [
          [10, "First", [1, 2]],
          [20, "Second", [1, 3]],
        ],
      }),
    );
    const list = candidates(res);
    expect(list).toHaveLength(1);
    expect(list[0].message).toBe("First");
  });

  it("skips bundles with 0% or fewer than 2 distinct products", () => {
    expect(
      run(
        input([line("a", 1), line("b", 2)], {
          bundles: [
            [0, "Free", [1, 2]],
            [10, "Solo", [1, 1]],
          ],
        }),
      ),
    ).toEqual({ operations: [] });
  });

  it("reads bundles from every shard and the old object format", () => {
    const res = run(
      input([line("a", 1), line("b", 2), line("c", 3), line("d", 4)], {
        bundles: [{ title: "Old", percent: 5, products: [P(1), P(2)] }],
        bundles2: [[25, "Shard 2", [3, 4]]],
      }),
    );
    expect(candidates(res).map((c) => c.message)).toEqual(["Old", "Shard 2"]);
  });

  it("falls back to 'Bundle discount' and caps the title at 60 characters", () => {
    const res = run(
      input([line("a", 1), line("b", 2), line("c", 3), line("d", 4)], {
        bundles: [
          [10, "", [1, 2]],
          [10, "x".repeat(80), [3, 4]],
        ],
      }),
    );
    const [c1, c2] = candidates(res);
    expect(c1.message).toBe("Bundle discount");
    expect(c2.message).toHaveLength(60);
  });

  describe("smart bundles", () => {
    const smart = { p: 12, t: "Smart deal", m: 3 };

    it("discounts lines sharing a smart tag once the minimum is reached", () => {
      const [c] = candidates(
        run(
          input(
            [
              line("a", 1, 1, "smart:x"),
              line("b", 2, 1, "smart:x"),
              line("c", 3, 1, "smart:x"),
            ],
            { smart },
          ),
        ),
      );
      expect(c.message).toBe("Smart deal");
      expect(c.value).toEqual({ percentage: { value: "12" } });
      expect(targets(c)).toEqual([
        ["a", 1],
        ["b", 1],
        ["c", 1],
      ]);
    });

    it("ignores a smart group below the minimum, and untagged lines", () => {
      expect(
        run(
          input(
            [
              line("a", 1, 1, "smart:x"),
              line("b", 2, 1, "smart:x"),
              line("c", 3),
            ],
            { smart },
          ),
        ),
      ).toEqual({ operations: [] });
    });

    it("treats different smart tags as separate groups", () => {
      const res = run(
        input(
          [
            line("a", 1, 1, "smart:x"),
            line("b", 2, 1, "smart:x"),
            line("c", 3, 1, "smart:y"),
            line("d", 4, 1, "smart:y"),
          ],
          { smart: { ...smart, m: 2 } },
        ),
      );
      expect(candidates(res)).toHaveLength(2);
    });

    it("never uses a minimum below 2", () => {
      expect(
        run(input([line("a", 1, 3, "smart:x")], { smart: { ...smart, m: 1 } })),
      ).toEqual({ operations: [] });
    });

    it("lets the merchant's own bundles take units first", () => {
      const res = run(
        input([line("a", 1, 1, "smart:x"), line("b", 2, 1, "smart:x")], {
          bundles: [[10, "Own", [1, 2]]],
          smart: { ...smart, m: 2 },
        }),
      );
      expect(candidates(res).map((c) => c.message)).toEqual(["Own"]);
    });

    it("skips a built bundle with more products than the maximum (x)", () => {
      const four = [1, 2, 3, 4].map((n) => line(`l${n}`, n, 1, "smart:x"));
      expect(run(input(four, { smart: { ...smart, m: 2, x: 3 } }))).toEqual({
        operations: [],
      });
      expect(
        candidates(
          run(input(four.slice(0, 3), { smart: { ...smart, m: 2, x: 3 } })),
        ),
      ).toHaveLength(1);
      // no x (builder off, or saved before this setting existed): no maximum
      expect(
        candidates(run(input(four, { smart: { ...smart, m: 2 } }))),
      ).toHaveLength(1);
    });

    it("is off when the smart metafield is empty", () => {
      expect(
        run(
          input(
            [
              line("a", 1, 1, "smart:x"),
              line("b", 2, 1, "smart:x"),
              line("c", 3, 1, "smart:x"),
            ],
            {},
          ),
        ),
      ).toEqual({ operations: [] });
    });
  });
});
