// The font choices every feature offers. The storefront scripts and Liquid snippets have the same
// three stacks (they can't import this file).

export const FONT_STACKS: Record<string, string> = {
  inherit: "inherit",
  serif: 'Georgia, "Times New Roman", serif',
  mono: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
};

/** The stored fontFamily values */
export const FONT_FAMILIES = Object.keys(FONT_STACKS);

/** [value, label] pairs for the Font dropdown */
export const FONT_OPTIONS: [string, string][] = [
  ["inherit", "Match my theme"],
  ["serif", "Serif"],
  ["mono", "Monospace"],
];
