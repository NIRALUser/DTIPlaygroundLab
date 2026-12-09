// Selection logic of the file list (click, ctrl/meta-click, shift-click, keyboard, select all). Pure functions over the
// list shown: items are identified by their path; only selectable items are ever selected.

export interface SelItem { path: string; selectable: boolean }

export interface Selection {
  paths: string[]; // in selection order
  anchor: number | null; // index shift-click / shift-arrow extend from
}

export const emptySelection = (): Selection => ({ paths: [], anchor: null });

export interface ClickMods { ctrl?: boolean; shift?: boolean }

// A click (or keyboard move with the modifiers) on item *index*.
// Single mode: the item alone (nothing if it is not selectable). Multiple mode: ctrl toggles the item, shift selects
// the range from the anchor (added to the selection with ctrl+shift), plain click selects the item alone.
export function clickSelect(items: SelItem[], sel: Selection, index: number, multiple: boolean, mods: ClickMods = {}): Selection {
  const item = items[index];
  if (!item) return sel;
  if (!multiple || (!mods.ctrl && !mods.shift)) {
    return { paths: item.selectable ? [item.path] : [], anchor: index };
  }
  if (mods.shift) {
    const anchor = sel.anchor !== null && sel.anchor < items.length ? sel.anchor : index;
    const [lo, hi] = anchor <= index ? [anchor, index] : [index, anchor];
    const range = items.slice(lo, hi + 1).filter((x) => x.selectable).map((x) => x.path);
    const base = mods.ctrl ? sel.paths : [];
    return { paths: unique([...base, ...range]), anchor };
  }
  // ctrl: toggle
  if (!item.selectable) return { ...sel, anchor: index };
  const has = sel.paths.includes(item.path);
  return { paths: has ? sel.paths.filter((p) => p !== item.path) : [...sel.paths, item.path], anchor: index };
}

// Checkbox: toggle the item, keep the rest.
export function toggleSelect(items: SelItem[], sel: Selection, index: number): Selection {
  return clickSelect(items, sel, index, true, { ctrl: true });
}

export function selectAll(items: SelItem[]): Selection {
  return { paths: items.filter((x) => x.selectable).map((x) => x.path), anchor: items.length ? 0 : null };
}

// Keep only the selected paths that are still shown (after filtering or a new listing).
export function retainSelection(items: SelItem[], sel: Selection): Selection {
  const shown = new Set(items.filter((x) => x.selectable).map((x) => x.path));
  const paths = sel.paths.filter((p) => shown.has(p));
  return { paths, anchor: sel.anchor !== null && sel.anchor < items.length ? sel.anchor : null };
}

// Index of the next focus for an arrow key (clamped).
export function moveFocus(count: number, focus: number, delta: number): number {
  if (count <= 0) return -1;
  if (focus < 0) return delta > 0 ? 0 : count - 1;
  return Math.max(0, Math.min(count - 1, focus + delta));
}

function unique(paths: string[]): string[] {
  return [...new Set(paths)];
}
