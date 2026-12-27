import { useEffect, useRef } from "react";

// Modal — lapisan bersama semua dialog: Escape, klik di luar, fokus terkunci di
// dalam, dan fokus kembali ke pemicu. Bukan <dialog>.showModal() supaya toast
// (position: fixed) tidak tertutup di belakangnya.
//
// onClose kosong = tidak bisa ditutup dari luar (mis. sedang diproses). Begitu
// ada isian yang diubah, Escape dan klik di luar juga diabaikan; pakai tombol
// Batal. Kolom pencarian ditandai data-nodirty.
const stack = [];
const FOCUSABLE = 'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

export default function Modal({ onClose, label, children, ...props }) {
  const ref = useRef(null);
  const dirty = useRef(false);
  const pressedBackdrop = useRef(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  // Pemicu dibaca saat render pertama, sebelum autoFocus di dalam modal jalan.
  const opener = useRef(undefined);
  if (opener.current === undefined) opener.current = typeof document === "undefined" ? null : document.activeElement;

  const tryClose = () => { if (!dirty.current) closeRef.current?.(); };

  useEffect(() => {
    const node = ref.current;
    stack.push(node);
    const focusables = () => [...node.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
    if (!node.contains(document.activeElement)) node.focus();
    const onKey = (e) => {
      if (stack[stack.length - 1] !== node) return;
      if (e.key === "Escape") { e.preventDefault(); tryClose(); return; }
      if (e.key !== "Tab") return;
      const list = focusables();
      if (!list.length) { e.preventDefault(); return; }
      const first = list[0];
      const last = list[list.length - 1];
      const inside = node.contains(document.activeElement) && document.activeElement !== node;
      if (e.shiftKey && (!inside || document.activeElement === first)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (!inside || document.activeElement === last)) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    const onControl = () => { dirty.current = true; };
    node.addEventListener("ui-change", onControl);
    return () => {
      document.removeEventListener("keydown", onKey);
      node.removeEventListener("ui-change", onControl);
      stack.splice(stack.indexOf(node), 1);
      if (opener.current?.isConnected) opener.current.focus?.();
    };
  }, []);

  const markDirty = (e) => { if (!e.target.closest("[data-nodirty]")) dirty.current = true; };

  return (
    <div
      {...props}
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      tabIndex={-1}
      onChange={markDirty}
      onMouseDown={(e) => { pressedBackdrop.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (pressedBackdrop.current && e.target === e.currentTarget) tryClose(); }}
    >
      {children}
    </div>
  );
}
