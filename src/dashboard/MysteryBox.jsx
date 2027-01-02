// React wrapper for the 3D box. Without WebGL, a flat drawing takes its place
// and everything still works.
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";

// three.js can't read "rgb(1 2 3)", so colors are handed over with commas
const readColor = (element, name) =>
  getComputedStyle(element).getPropertyValue(name).trim().replace(/^rgb\((\d+) (\d+) (\d+)\)$/, "rgb($1,$2,$3)");

const MAX_OPENING_MS = 4000; // never leave someone waiting on an animation

// `ref` gets open() and close(); open() resolves when the contents may be shown
export default forwardRef(function MysteryBox({ ink, onTap }, ref) {
  const canvas = useRef(null);
  const scene = useRef(null);
  const tap = useRef(onTap);
  const [flat, setFlat] = useState(false);
  useEffect(() => { tap.current = onTap; });

  const paint = () => scene.current?.setColors({
    ink: readColor(canvas.current, "--ink"), pop: readColor(canvas.current, "--pop"),
  });

  // ── Load three.js once the box is nearly on screen ────────────────────────
  useEffect(() => {
    let active = true;
    const near = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting) return;
      near.disconnect();
      try {
        const { createBoxScene } = await import("./boxScene");
        if (!active) return;
        scene.current = createBoxScene(canvas.current, {
          onTap: () => tap.current(),
          calm: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        });
        paint();
      } catch (error) {
        console.warn("3D box unavailable, using the flat one:", error);
        if (active) setFlat(true);
      }
    }, { rootMargin: "600px" });
    near.observe(canvas.current);
    return () => {
      active = false;
      near.disconnect();
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(paint, [ink]);

  useImperativeHandle(ref, () => ({
    open: () => Promise.race([
      scene.current?.open(),
      new Promise((resolve) => setTimeout(resolve, MAX_OPENING_MS)),
    ]),
    close: () => scene.current?.close(),
  }), []);

  return (
    <div className="box-stage" aria-hidden="true">
      <canvas ref={canvas} hidden={flat} />
      {flat && (
        <svg viewBox="0 0 240 200" onClick={onTap}>
          <rect x="30" y="80" width="180" height="100" rx="12" fill="var(--ink)" />
          <rect x="22" y="48" width="196" height="42" rx="12" fill="var(--pop)" />
          <circle cx="120" cy="135" r="30" fill="var(--text)" />
          <circle cx="120" cy="135" r="11" fill="var(--pop)" />
        </svg>
      )}
    </div>
  );
});
