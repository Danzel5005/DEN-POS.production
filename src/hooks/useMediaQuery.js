import { useEffect, useState } from "react";

const match = (query) => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(query).matches : false);

export function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => match(query));
  useEffect(() => {
    const mql = window.matchMedia?.(query);
    if (!mql) return undefined;
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

export const PHONE = "(max-width: 600px)";
