"use client";

import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

type ThemePref = "system" | "light" | "dark";

export function ThemeToggle() {
  const [pref, setPref] = useState<ThemePref>("system");

  useEffect(() => {
    const stored = localStorage.getItem("theme-preference") as ThemePref | null;
    if (stored === "light" || stored === "dark" || stored === "system") {
      setPref(stored);
    }
  }, []);

  function applyTheme(next: ThemePref) {
    setPref(next);
    localStorage.setItem("theme-preference", next);
    const root = document.documentElement;
    if (next === "dark") {
      root.classList.add("dark");
      root.classList.remove("light");
    } else if (next === "light") {
      root.classList.add("light");
      root.classList.remove("dark");
    } else {
      root.classList.remove("dark", "light");
    }
  }

  function cycleTheme() {
    const order: ThemePref[] = ["system", "light", "dark"];
    const next = order[(order.indexOf(pref) + 1) % order.length];
    applyTheme(next);
  }

  const label =
    pref === "system"
      ? "Systémové téma"
      : pref === "light"
        ? "Světlý režim"
        : "Tmavý režim";

  return (
    <button
      type="button"
      onClick={cycleTheme}
      title={`${label} (kliknutím přepnete)`}
      aria-label={label}
      className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--border-subtle)] bg-transparent px-2 py-1 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
    >
      {pref === "system" && <Monitor className="h-3.5 w-3.5" strokeWidth={1.75} />}
      {pref === "light" && <Sun className="h-3.5 w-3.5" strokeWidth={1.75} />}
      {pref === "dark" && <Moon className="h-3.5 w-3.5" strokeWidth={1.75} />}
      <span className="font-meta hidden sm:inline">
        {pref === "system" ? "Auto" : pref === "light" ? "Světlý" : "Tmavý"}
      </span>
    </button>
  );
}
