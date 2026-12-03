"use client";

import { useSyncExternalStore } from "react";

const storageKey = "procurex-theme";
type Appearance = "light" | "dark" | "system";

function readAppearance(): Appearance {
  const value = document.documentElement.dataset.appearance;
  return value === "light" || value === "dark" ? value : "system";
}

function subscribe(callback: () => void) {
  window.addEventListener("procurex-appearance", callback);
  return () => window.removeEventListener("procurex-appearance", callback);
}

export function ThemeSwitch() {
  const appearance = useSyncExternalStore(subscribe, readAppearance, () => "system");

  function changeAppearance(value: Appearance) {
    document.documentElement.dataset.appearance = value;
    try { window.localStorage.setItem(storageKey, value); } catch { /* Keep the current page choice if storage is blocked. */ }
    window.dispatchEvent(new Event("procurex-appearance"));
  }

  return (
    <label className="inline-flex h-9 items-center rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] text-xs font-semibold text-[var(--color-text)]">
      <span className="sr-only">Color theme</span>
      <select aria-label="Color theme" className="h-full cursor-pointer rounded-md bg-transparent px-2" value={appearance}
        onChange={(event) => changeAppearance(event.target.value as Appearance)}>
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
