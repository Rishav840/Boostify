import type { CSSProperties } from "react";

/** Inline styles that also set CSS custom properties, e.g. { "--bd-bg": "#fff" } */
export type CssVars = CSSProperties & {
  [name: `--${string}`]: string | number | undefined;
};
