// The colour of a task's category, the same in every client: a name whose
// first word is one of the six colours has that colour, and any other name
// the one its FNV-1a hash picks.
//
// This file imports nothing, so that it can be checked on its own.

export const CATEGORY_COLORS = [
  { name: "blue", color: "#2564CF" },
  { name: "green", color: "#498205" },
  { name: "orange", color: "#CA5010" },
  { name: "purple", color: "#8764B8" },
  { name: "red", color: "#D13438" },
  { name: "yellow", color: "#C19C00" },
] as const;

/** The categories a picker offers before any is used: "Blue category" and so on. */
export const DEFAULT_CATEGORIES = CATEGORY_COLORS.map(
  (c) => `${c.name[0].toUpperCase()}${c.name.slice(1)} category`,
);

/** At most this many on a task, each at most MAX_CATEGORY_BYTES long. */
export const MAX_CATEGORIES = 25;
export const MAX_CATEGORY_BYTES = 255;

/** FNV-1a, 32 bits, of the bytes of s in UTF-8. */
export function fnv1a32(s: string): number {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(s)) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** The index in CATEGORY_COLORS of a category's colour. */
export function categoryColorIndex(name: string): number {
  const lower = name.toLowerCase();
  const first = lower.trim().split(/\s+/)[0] ?? "";
  const i = CATEGORY_COLORS.findIndex((c) => c.name === first);
  if (i >= 0) return i;
  return fnv1a32(lower) % CATEGORY_COLORS.length;
}

/** The colour of a category on a light background. */
export function categoryColor(name: string): string {
  return CATEGORY_COLORS[categoryColorIndex(name)].color;
}

/** The same name, case ignored. */
export function sameCategory(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/** Whether a name can be a category: not empty, trimmed, and short enough. */
export function validCategory(name: string): boolean {
  return name !== "" && name === name.trim() && new TextEncoder().encode(name).length <= MAX_CATEGORY_BYTES;
}

/** The categories a picker offers: the defaults, then the others in use, by name. */
export function knownCategories(used: Iterable<string>): string[] {
  const out = [...DEFAULT_CATEGORIES];
  const extra: string[] = [];
  for (const name of used) {
    if (!out.some((c) => sameCategory(c, name)) && !extra.some((c) => sameCategory(c, name))) extra.push(name);
  }
  extra.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  return [...out, ...extra];
}
