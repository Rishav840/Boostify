import { useCallback, useEffect, useRef, useState } from "react";

interface Edges {
  /** The row is wider than its box, so arrows are useful */
  show: boolean;
  /** Scrolled all the way to the start / end */
  start: boolean;
  end: boolean;
}

/**
 * ‹ › arrows for a sideways-scrolling row. Re-measures on scroll and whenever the row or its
 * content changes size (ResizeObserver), and only re-renders when an edge actually changes.
 * `deps`: what changes the row's items (e.g. their count), to re-measure and observe new items.
 */
export function useScrollEdges<T extends HTMLElement>(deps: readonly unknown[]) {
  const ref = useRef<T>(null);
  const [edges, setEdges] = useState<Edges>({ show: false, start: true, end: false });

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const next = { show: max > 2, start: el.scrollLeft <= 2, end: el.scrollLeft >= max - 2 };
    setEdges((e) => (e.show === next.show && e.start === next.start && e.end === next.end ? e : next));
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    update();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    // the content's width changes when items are added or removed
    Array.from(el.children).forEach((child) => observer.observe(child));
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-run only when the items change
  }, [update, ...deps]);

  /** Scrolls by one item (with the row's gap), or by most of the visible width */
  const scrollBy = (dir: number, byItem = false) => {
    const el = ref.current;
    if (!el) return;
    const first = el.firstElementChild;
    const step =
      byItem && first
        ? first.getBoundingClientRect().width + (parseFloat(getComputedStyle(el).columnGap) || 0)
        : Math.max(120, el.clientWidth * 0.8);
    el.scrollBy({ left: dir * step, behavior: "smooth" });
  };

  return { ref, edges, update, scrollBy };
}
