import { useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";

const GAP = 4;

// Popup — panel mengambang untuk Select dan DatePicker. Ditaruh di modal
// terdekat (bila ada) supaya fokus tetap terkunci di sana, selain itu di body,
// jadi tidak terpotong overflow atau transform laci keranjang.
export default function Popup({ anchorRef, popupRef, onClose, minWidth = 0, children, ...props }) {
  const [style, setStyle] = useState({ visibility: "hidden" });

  useLayoutEffect(() => {
    const place = () => {
      const anchor = anchorRef.current;
      const popup = popupRef.current;
      if (!anchor || !popup) return;
      const a = anchor.getBoundingClientRect();
      const width = Math.min(Math.max(a.width, minWidth, popup.offsetWidth), window.innerWidth - 2 * GAP);
      const below = window.innerHeight - a.bottom - 2 * GAP;
      const above = a.top - 2 * GAP;
      const up = popup.scrollHeight > below && above > below;
      const maxHeight = Math.min(440, up ? above : below);
      setStyle({
        left: Math.max(GAP, Math.min(a.left, window.innerWidth - width - GAP)),
        width,
        maxHeight,
        ...(up ? { bottom: window.innerHeight - a.top + GAP } : { top: a.bottom + GAP }),
      });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchorRef, popupRef, minWidth]);

  useEffect(() => {
    const outside = (e) => {
      if (!popupRef.current?.contains(e.target) && !anchorRef.current?.contains(e.target)) onClose();
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [anchorRef, popupRef, onClose]);

  const host = anchorRef.current?.closest('[aria-modal="true"]') || document.body;
  return createPortal(
    <div {...props} ref={popupRef} data-control className="ui-popup" style={style} onClick={(e) => e.stopPropagation()}>
      {children}
    </div>,
    host,
  );
}

// Dipakai Modal untuk tahu ada isian yang diubah (kontrol ini bukan input).
export const announceChange = (node) => node?.dispatchEvent(new CustomEvent("ui-change", { bubbles: true }));
