// Settings arrive as untrusted JSON (a form post, or a metafield that may be from an older version),
// so the sanitizers read them as plain records of unknown values and check every field with the
// helpers below. Each returns the cleaned value, or the fallback when the input doesn't fit.

type Loose = Record<string, unknown>;

/** The value as a record to read fields from, or an empty one for anything that isn't an object. */
export const asRecord = (v: unknown): Loose =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Loose) : {};

/** The value as an array, or an empty one. */
export const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** A finite number kept between min and max. */
export const clamp = (n: unknown, min: number, max: number, fallback: number) => {
  const v = Number(n);
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
};

/** A hex colour such as #fff or #11223344. */
export const color = (v: unknown, fallback: string) =>
  typeof v === "string" && /^#[0-9a-f]{3,8}$/i.test(v.trim()) ? v.trim() : fallback;

/** Text that must not be empty: trimmed and cut to max, else the fallback. */
export const text = (v: unknown, max: number, fallback: string) =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : fallback;

/** Text that may be empty (the merchant cleared it): trimmed and cut to max. */
export const optional = (v: unknown, max: number, fallback: string) =>
  typeof v === "string" ? v.trim().slice(0, max) : fallback;

/** A string cut to max, untrimmed, or "". */
export const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);

/** One of a fixed list of values. */
export const oneOf = <T,>(v: unknown, list: readonly T[], fallback: T): T =>
  list.includes(v as T) ? (v as T) : fallback;

// URLs end up in href attributes and CSS url("..."), so anything that could break out of those
// (quotes, backslashes, whitespace, angle brackets) is refused outright.
const UNSAFE_URL_CHARS = /["'\\<>\s]/;

/** An https:// or http:// link, or a path on the store ("/collections/all"), never "//other-host". */
export const safeUrl = (v: unknown) => {
  const u = typeof v === "string" ? v.trim().slice(0, 500) : "";
  return /^(https?:\/\/|\/(?!\/))/i.test(u) && !UNSAFE_URL_CHARS.test(u) ? u : "";
};

/** An https:// URL only (images from Shopify's CDN). */
export const safeHttpsUrl = (v: unknown) => {
  const u = typeof v === "string" ? v.trim().slice(0, 500) : "";
  return /^https:\/\//i.test(u) && !UNSAFE_URL_CHARS.test(u) ? u : "";
};
