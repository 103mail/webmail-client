// Dragging items of a list to another place in it, with a mouse or a finger.
//
// Pointer events rather than HTML5 drag and drop, which phones do not do. A
// mouse drags once it moved a few pixels. A finger has to rest on the item
// first, as on a phone's home screen, so that a swipe still scrolls.

import { useEffect, useMemo, useRef, useState } from "react";

export interface DragSort {
  /** Registers the element of an item, in a ref callback. */
  register: (key: string, el: HTMLElement | null) => void;
  /** Starts watching a press on an item. */
  pointerDown: (key: string, e: React.PointerEvent) => void;
}

export interface DragState {
  /** The item being dragged. */
  key: string | null;
  /** Where it would go: before keys[index], or last at keys.length. Null for where it is. */
  index: number | null;
}

interface Options {
  /** The items, in the order they are on screen. */
  keys: string[];
  enabled: boolean;
  /** Where an item may go when it is dropped at index; null for nowhere. */
  clamp?: (key: string, index: number) => number | null;
  onDrop: (key: string, index: number) => void;
}

const MOUSE_SLOP = 5;
const TOUCH_SLOP = 8;
const HOLD_MS = 400;
const EDGE = 48;

function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement ?? null; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

export function useDragSort(options: Options): [DragSort, DragState] {
  const opts = useRef(options);
  opts.current = options;
  const elements = useRef(new Map<string, HTMLElement>());
  const active = useRef(false);
  const [state, setState] = useState<DragState>({ key: null, index: null });

  // A finger that is dragging must not scroll the page. The listener is
  // there from the start, because one added during the touch comes too late
  // for some browsers; it does nothing unless a drag is on.
  useEffect(() => {
    const onTouchMove = (e: TouchEvent) => {
      if (active.current && e.cancelable) e.preventDefault();
    };
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => document.removeEventListener("touchmove", onTouchMove);
  }, []);

  const drag = useMemo<DragSort>(
    () => ({
      register(key, el) {
        if (el) elements.current.set(key, el);
        else elements.current.delete(key);
      },
      pointerDown(key, e) {
        if (!opts.current.enabled || active.current || e.button !== 0) return;
        // The buttons on an item keep their own job.
        const hit = e.target as Element;
        if (hit.closest("button, input, textarea, a, [data-no-drag]")) return;

        const pointerId = e.pointerId;
        const touch = e.pointerType !== "mouse";
        const startX = e.clientX;
        const startY = e.clientY;
        let lastY = startY;
        let started = false;
        let index: number | null = null;
        let scroller: HTMLElement | null = null;
        let scrollTimer = 0;

        const place = () => {
          const { keys, clamp } = opts.current;
          let i = keys.length;
          for (let k = 0; k < keys.length; k++) {
            const el = elements.current.get(keys[k]);
            if (!el) continue;
            const r = el.getBoundingClientRect();
            if (lastY < r.top + r.height / 2) {
              i = k;
              break;
            }
          }
          let at: number | null = clamp ? clamp(key, i) : i;
          const own = keys.indexOf(key);
          if (at === own || at === own + 1) at = null;
          if (at !== index) {
            index = at;
            setState({ key, index: at });
          }
        };

        const begin = () => {
          started = true;
          active.current = true;
          scroller = scrollParent(elements.current.get(key) ?? null);
          if (touch) navigator.vibrate?.(10);
          setState({ key, index: null });
          // Near the top or bottom of what scrolls, it scrolls.
          scrollTimer = window.setInterval(() => {
            if (!scroller) return;
            const r = scroller.getBoundingClientRect();
            const step = lastY < r.top + EDGE ? -12 : lastY > r.bottom - EDGE ? 12 : 0;
            if (step !== 0) {
              scroller.scrollTop += step;
              place();
            }
          }, 30);
        };

        const holdTimer = touch ? window.setTimeout(begin, HOLD_MS) : 0;

        const finish = (drop: boolean) => {
          window.clearTimeout(holdTimer);
          window.clearInterval(scrollTimer);
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onCancel);
          window.removeEventListener("keydown", onKey);
          window.removeEventListener("contextmenu", onContextMenu);
          if (!started) return;
          // The click that ends a drag does not also open the item.
          const swallow = (ev: MouseEvent) => {
            ev.stopPropagation();
            ev.preventDefault();
          };
          window.addEventListener("click", swallow, true);
          window.setTimeout(() => window.removeEventListener("click", swallow, true), 0);
          active.current = false;
          setState({ key: null, index: null });
          if (drop && index !== null) opts.current.onDrop(key, index);
        };

        const onMove = (ev: PointerEvent) => {
          if (ev.pointerId !== pointerId) return;
          lastY = ev.clientY;
          if (!started) {
            const d = Math.hypot(ev.clientX - startX, ev.clientY - startY);
            // A finger that moves before it has rested long enough scrolls.
            if (touch) {
              if (d > TOUCH_SLOP) finish(false);
              return;
            }
            if (d < MOUSE_SLOP) return;
            begin();
          }
          place();
        };
        const onUp = (ev: PointerEvent) => {
          if (ev.pointerId === pointerId) finish(true);
        };
        const onCancel = (ev: PointerEvent) => {
          if (ev.pointerId === pointerId) finish(false);
        };
        const onKey = (ev: KeyboardEvent) => {
          if (ev.key === "Escape") finish(false);
        };
        // A long press would open the browser's menu instead.
        const onContextMenu = (ev: Event) => {
          if (touch) ev.preventDefault();
        };

        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onCancel);
        window.addEventListener("keydown", onKey);
        window.addEventListener("contextmenu", onContextMenu);
      },
    }),
    [],
  );

  return [drag, state];
}
