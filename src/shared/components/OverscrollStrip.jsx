import { useEffect, useRef } from "react";

const MAX_REVEAL = 52;
const MAX_RAW = 200;

function hasScrolledAncestor(target, direction) {
  let node = target instanceof Element ? target : null;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    const scrollable =
      style.overflowY === "auto" ||
      style.overflowY === "scroll" ||
      style.overflowY === "overlay";
    if (scrollable && node.scrollHeight > node.clientHeight + 2) {
      if (direction === "up" && node.scrollTop > 0) return true;
      if (
        direction === "down" &&
        node.scrollTop + node.clientHeight < node.scrollHeight - 2
      ) {
        return true;
      }
    }
    node = node.parentElement;
  }
  return false;
}

function isAtTop() {
  return window.scrollY <= 1;
}

function isAtBottom() {
  const doc = document.documentElement;
  return window.scrollY + window.innerHeight >= doc.scrollHeight - 2;
}

export default function OverscrollStrip({ children }) {
  const pageRef = useRef(null);

  useEffect(() => {
    const page = pageRef.current;
    if (!page) return undefined;

    let rawOffset = 0; // positive = pull down (reveal top), negative = pull up (reveal bottom)
    let resetTimer = null;
    let clearTimer = null;
    let touchStartY = null;
    let touching = false;

    const applyOffset = (raw, immediate = false) => {
      if (clearTimer) {
        window.clearTimeout(clearTimer);
        clearTimer = null;
      }
      const clamped = Math.max(-MAX_RAW, Math.min(raw, MAX_RAW));
      const sign = clamped < 0 ? -1 : 1;
      const abs = Math.abs(clamped);
      const px =
        abs === 0
          ? 0
          : sign * Math.round(MAX_REVEAL * (1 - Math.exp(-abs / 65)) * 10) / 10;

      if (immediate) {
        page.style.transition = "none";
      } else {
        page.style.transition = "transform 280ms cubic-bezier(0.22, 1, 0.36, 1)";
      }
      page.style.transform = `translate3d(0, ${px}px, 0)`;

      if (px === 0 && !immediate) {
        clearTimer = window.setTimeout(() => {
          if (rawOffset === 0) {
            page.style.transform = "";
            page.style.transition = "";
          }
        }, 300);
      }
    };

    const scheduleSpringBack = (delay = 170) => {
      if (resetTimer) window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        rawOffset = 0;
        applyOffset(0, false);
      }, delay);
    };

    const onWheel = (e) => {
      if (e.ctrlKey || e.metaKey || e.deltaY === 0) return;

      if (e.deltaY < 0) {
        // Scrolling up
        if (rawOffset < 0) {
          rawOffset = Math.min(0, rawOffset - e.deltaY * 1.2);
          applyOffset(rawOffset, true);
          scheduleSpringBack(120);
          return;
        }
        if (isAtTop() && !hasScrolledAncestor(e.target, "up")) {
          rawOffset = Math.min(
            MAX_RAW,
            rawOffset + Math.min(Math.abs(e.deltaY), 40) * 0.75,
          );
          applyOffset(rawOffset, true);
          scheduleSpringBack(170);
        }
      } else {
        // Scrolling down
        if (rawOffset > 0) {
          rawOffset = Math.max(0, rawOffset - e.deltaY * 1.2);
          applyOffset(rawOffset, true);
          scheduleSpringBack(120);
          return;
        }
        if (isAtBottom() && !hasScrolledAncestor(e.target, "down")) {
          rawOffset = Math.max(
            -MAX_RAW,
            rawOffset - Math.min(e.deltaY, 40) * 0.75,
          );
          applyOffset(rawOffset, true);
          scheduleSpringBack(170);
        }
      }
    };

    const onTouchStart = (e) => {
      if (e.touches.length !== 1) return;
      touchStartY = e.touches[0].clientY;
      touching = true;
    };

    const onTouchMove = (e) => {
      if (!touching || touchStartY === null || e.touches.length !== 1) return;
      const dy = e.touches[0].clientY - touchStartY;

      if (dy > 0 && isAtTop() && !hasScrolledAncestor(e.target, "up")) {
        rawOffset = Math.min(MAX_RAW, dy * 0.65);
        applyOffset(rawOffset, true);
      } else if (dy < 0 && isAtBottom() && !hasScrolledAncestor(e.target, "down")) {
        rawOffset = Math.max(-MAX_RAW, dy * 0.65);
        applyOffset(rawOffset, true);
      } else if (rawOffset !== 0) {
        rawOffset = 0;
        applyOffset(0, true);
      }
    };

    const onTouchEnd = () => {
      if (!touching) return;
      touching = false;
      touchStartY = null;
      if (rawOffset !== 0) {
        rawOffset = 0;
        applyOffset(0, false);
      }
    };

    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true });

    return () => {
      if (resetTimer) window.clearTimeout(resetTimer);
      if (clearTimer) window.clearTimeout(clearTimer);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
    };
  }, []);

  const stripContent = (
    <div className="mta-overscroll-inner">
      <span className="mta-overscroll-line left" />
      <div className="mta-overscroll-brand">
        <span className="mta-overscroll-crest">
          <img src="/academy-mark.png" alt="" width="18" height="18" />
        </span>
        <span className="mta-overscroll-label">
          <strong>MOTHER TERESA ACADEMY</strong>
          <span className="mta-overscroll-dot" aria-hidden="true">·</span>
          <em>BARAUT</em>
        </span>
      </div>
      <span className="mta-overscroll-line right" />
    </div>
  );

  return (
    <>
      <div className="mta-overscroll-strip top" aria-hidden="true">
        {stripContent}
      </div>
      <div className="mta-overscroll-strip bottom" aria-hidden="true">
        {stripContent}
      </div>
      <div ref={pageRef} className="mta-page-layer">
        {children}
      </div>
    </>
  );
}
