import type { BundleProduct } from "./bundles";

/** What the admin's resource picker gives for a product (the fields Boostify uses). */
interface PickedProduct {
  id: string;
  handle: string;
  title: string;
  images?: { originalSrc?: string; url?: string }[];
}

/** A product chosen with the resource picker, in the shape the settings store. */
export function pickedProduct(p: PickedProduct): BundleProduct {
  return {
    gid: p.id,
    id: Number(String(p.id).split("/").pop()),
    handle: p.handle,
    title: p.title,
    image: p.images?.[0]?.originalSrc || p.images?.[0]?.url || "",
  };
}
