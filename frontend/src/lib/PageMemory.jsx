import React, { createContext, useCallback, useContext, useLayoutEffect, useState } from "react";

const Memory = createContext(null);

// The authenticated shell owns this map. Logout and reload discard it.
export function PageMemory({ route, children }) {
  const [values] = useState(() => new Map());

  useLayoutEffect(() => {
    const key = route + ".scroll";
    const top = values.get(key) || 0;
    let lastScroll = top;
    const remember = () => { lastScroll = window.scrollY; };
    window.addEventListener("scroll", remember, { passive: true });
    const main = document.getElementById("main-content");
    const observer = new ResizeObserver(restore);
    function restore() {
      window.scrollTo({ top, behavior: "instant" });
      if (window.scrollY >= top - 1) observer.disconnect();
    }
    const stop = () => observer.disconnect();
    if (main && top) observer.observe(main);
    restore();
    const timer = setTimeout(stop, 5000);
    const events = ["wheel", "touchstart", "pointerdown", "keydown"];
    events.forEach(event => window.addEventListener(event, stop));
    return () => {
      window.removeEventListener("scroll", remember);
      values.set(key, lastScroll);
      clearTimeout(timer);
      stop();
      events.forEach(event => window.removeEventListener(event, stop));
    };
  }, [route, values]);

  return <Memory.Provider value={values}>{children}</Memory.Provider>;
}

// Only remember deliberate UI choices, never requests or server responses.
export function usePageState(key, initial) {
  const values = useContext(Memory);
  const [value, setValue] = useState(() => values.has(key) ? values.get(key)
    : typeof initial === "function" ? initial() : initial);
  useLayoutEffect(() => {
    if (!values.has(key)) values.set(key, value);
  }, [values, key, value]);
  const update = useCallback(next => {
    const result = typeof next === "function" ? next(values.get(key)) : next;
    values.set(key, result);
    setValue(result);
  }, [values, key]);
  return [value, update];
}
