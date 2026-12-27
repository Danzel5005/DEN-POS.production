import { Children, useCallback, useEffect, useId, useRef, useState } from "react";
import Popup, { announceChange } from "./Popup.jsx";

const textOf = (node) => Children.toArray(node).join("");

// Select — pengganti <select>. Pemakaiannya sama: anak <option value>, dan
// onChange menerima { target: { value } } berisi string.
export default function Select({ value, onChange, children, disabled = false, style, className = "", ...props }) {
  const options = Children.toArray(children).map((o) => ({ value: String(o.props.value ?? textOf(o.props.children)), label: textOf(o.props.children) }));
  const selected = options.findIndex((o) => o.value === String(value ?? ""));
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const buttonRef = useRef(null);
  const popupRef = useRef(null);
  const id = useId();
  const close = useCallback(() => setOpen(false), []);

  const show = () => { setActive(Math.max(selected, 0)); setOpen(true); };
  const choose = (option) => {
    setOpen(false);
    buttonRef.current?.focus();
    if (!option || option.value === String(value ?? "")) return;
    announceChange(buttonRef.current);
    onChange?.({ target: { value: option.value } });
  };

  useEffect(() => {
    if (open) popupRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const onKeyDown = (e) => {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); show(); }
      return;
    }
    if (e.key === "Tab") { setOpen(false); return; }
    // Selagi terbuka, tombol tidak boleh sampai ke modal atau hotkey.
    e.stopPropagation();
    e.nativeEvent.stopPropagation();
    const last = options.length - 1;
    const move = { ArrowDown: Math.min(active + 1, last), ArrowUp: Math.max(active - 1, 0), Home: 0, End: last }[e.key];
    if (move !== undefined) { e.preventDefault(); setActive(move); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(options[active]); }
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); }
    else if (e.key.length === 1) {
      const order = options.map((_, i) => (active + 1 + i) % options.length);
      const hit = order.find((i) => options[i].label.toLowerCase().startsWith(e.key.toLowerCase()));
      if (hit !== undefined) setActive(hit);
    }
  };

  return (
    <>
      <button
        {...props}
        ref={buttonRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        data-control
        disabled={disabled}
        className={`ui-control ${className}`}
        style={style}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
      >
        <span className="ui-control-text">{options[selected]?.label ?? options[0]?.label ?? ""}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open && !disabled && (
        <Popup anchorRef={buttonRef} popupRef={popupRef} onClose={close} id={id} role="listbox">
          {options.map((option, i) => (
            <div
              key={option.value}
              id={`${id}-${i}`}
              data-index={i}
              role="option"
              aria-selected={i === selected}
              className={`ui-option${i === active ? " is-active" : ""}`}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(option)}
            >
              <span>{option.label}</span>
              {i === selected && <span aria-hidden="true">✓</span>}
            </div>
          ))}
        </Popup>
      )}
    </>
  );
}
