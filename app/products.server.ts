// Saved settings keep only each product's id and handle, so pages look titles and pictures up again
// when they load. Deleted products drop out; renamed handles and new pictures are picked up.
import type { AdminApi } from "./shopify.server";

const PRODUCTS = `#graphql
  query BoostifyProducts($ids: [ID!]!) {
    nodes(ids: $ids) {
      ... on Product { id handle title featuredMedia { preview { image { url } } } }
    }
  }`;

interface ProductNode {
  id: string;
  handle: string;
  title: string;
  featuredMedia?: { preview?: { image?: { url?: string } } } | null;
}

/** Products (anything with a product gid) with fresh handle, title and image; missing ones removed. */
export async function withProductDetails<
  P extends { gid: string; handle: string; title: string; image: string },
>(admin: AdminApi, products: P[]): Promise<P[]> {
  if (!products.length) return products;
  const ids = [...new Set(products.map((p) => p.gid))];
  const found = new Map<string, ProductNode>();
  // nodes() takes at most 250 ids per call
  for (let n = 0; n < ids.length; n += 250) {
    const res = await admin.graphql(PRODUCTS, { variables: { ids: ids.slice(n, n + 250) } });
    const nodes: (ProductNode | null)[] = (await res.json()).data?.nodes || [];
    for (const node of nodes) if (node?.id) found.set(node.id, node);
  }
  return products.flatMap((p) => {
    const node = found.get(p.gid);
    if (!node) return [];
    return [
      {
        ...p,
        handle: node.handle,
        title: node.title,
        image: node.featuredMedia?.preview?.image?.url || "",
      },
    ];
  });
}
