import { PHONE, useMediaQuery } from "../hooks/useMediaQuery.js";

// Di ponsel aksi sekunder dilipat ke satu menu; di layar lebih besar tampil biasa.
export default function MoreMenu({ label = "Lainnya", children }) {
  const phone = useMediaQuery(PHONE);
  if (!phone) return children;
  return (
    <details className="more-menu">
      <summary className="btn btn-ghost">{label}</summary>
      <div onClick={(e) => { if (e.target.closest("button")) e.currentTarget.parentElement.open = false; }}>{children}</div>
    </details>
  );
}
