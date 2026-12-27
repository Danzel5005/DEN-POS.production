import { useCallback, useEffect, useRef, useState } from "react";
import Popup, { announceChange } from "./Popup.jsx";
import { MONTHS, addDays, addMonths, formatDate, fromKey, monthGrid, toKey } from "./date.js";

// DatePicker — pengganti <input type="date">. value "YYYY-MM-DD" atau "",
// onChange menerima { target: { value } }.
export default function DatePicker({ value, onChange, disabled = false, style, className = "", placeholder = "Pilih tanggal", "aria-label": label, ...props }) {
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(() => fromKey(value) || new Date());
  const buttonRef = useRef(null);
  const popupRef = useRef(null);
  const moveFocus = useRef(false);
  const close = useCallback(() => setOpen(false), []);

  const show = () => { setCursor(fromKey(value) || new Date()); moveFocus.current = true; setOpen(true); };
  const done = () => { setOpen(false); buttonRef.current?.focus(); };
  const pick = (next) => {
    done();
    if (next === (value || "")) return;
    announceChange(buttonRef.current);
    onChange?.({ target: { value: next } });
  };

  // Fokus mengikuti tanggal aktif saat dibuka dan saat digerakkan keyboard.
  useEffect(() => {
    if (!open || !moveFocus.current) return undefined;
    // Tunggu Popup terlihat; elemen tersembunyi tidak bisa difokus.
    const frame = requestAnimationFrame(() => {
      moveFocus.current = false;
      popupRef.current?.querySelector('.ui-day[tabindex="0"]')?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open, cursor]);

  const onKeyDown = (e) => {
    if (e.key === "Tab") { done(); return; }
    e.stopPropagation();
    e.nativeEvent.stopPropagation();
    if (e.key === "Escape") { e.preventDefault(); done(); return; }
    if (!e.target.classList.contains("ui-day")) return;
    const next = {
      ArrowLeft: () => addDays(cursor, -1),
      ArrowRight: () => addDays(cursor, 1),
      ArrowUp: () => addDays(cursor, -7),
      ArrowDown: () => addDays(cursor, 7),
      PageUp: () => addMonths(cursor, -1),
      PageDown: () => addMonths(cursor, 1),
    }[e.key];
    if (next) { e.preventDefault(); moveFocus.current = true; setCursor(next()); }
  };

  const active = toKey(cursor);
  const today = toKey(new Date());

  return (
    <>
      <button
        {...props}
        ref={buttonRef}
        type="button"
        aria-label={label && `${label}: ${formatDate(value) || "belum dipilih"}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-control
        disabled={disabled}
        className={`ui-control ${className}`}
        style={style}
        onClick={() => (open ? setOpen(false) : show())}
      >
        <span className="ui-control-text">{formatDate(value) || placeholder}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open && !disabled && (
        <Popup anchorRef={buttonRef} popupRef={popupRef} onClose={close} minWidth={300} role="dialog" aria-label={label || "Pilih tanggal"} onKeyDown={onKeyDown}>
          <div className="ui-calendar-head">
            <button type="button" className="btn btn-ghost" aria-label="Bulan sebelumnya" onClick={() => setCursor(addMonths(cursor, -1))}>‹</button>
            <strong aria-live="polite">{MONTHS[cursor.getMonth()]} {cursor.getFullYear()}</strong>
            <button type="button" className="btn btn-ghost" aria-label="Bulan berikutnya" onClick={() => setCursor(addMonths(cursor, 1))}>›</button>
          </div>
          <div className="ui-calendar">
            {["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((d) => <span key={d} className="ui-weekday">{d}</span>)}
            {monthGrid(cursor).map((d) => {
              const key = toKey(d);
              return (
                <button
                  key={key}
                  type="button"
                  className={`ui-day${d.getMonth() === cursor.getMonth() ? "" : " is-outside"}${key === today ? " is-today" : ""}`}
                  tabIndex={key === active ? 0 : -1}
                  aria-pressed={key === value}
                  aria-label={formatDate(key)}
                  onClick={() => pick(key)}
                >
                  {d.getDate()}
                </button>
              );
            })}
          </div>
          <div className="ui-calendar-head">
            <button type="button" className="btn btn-ghost" onClick={() => pick("")}>Hapus</button>
            <button type="button" className="btn btn-secondary" onClick={() => pick(today)}>Hari ini</button>
          </div>
        </Popup>
      )}
    </>
  );
}
