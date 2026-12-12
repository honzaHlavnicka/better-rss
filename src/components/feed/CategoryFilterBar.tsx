"use client";

import { STORY_CATEGORIES } from "@/lib/constants";

const ORDERED_CATEGORIES = [
  "Vše",
  "Praha 6 & Praha",
  ...STORY_CATEGORIES.filter((c) => c !== "Praha 6 & Praha"),
] as const;

interface CategoryFilterBarProps {
  category: string;
  onSelectCategory: (next: string) => void;
}

export function CategoryFilterBar({
  category,
  onSelectCategory,
}: CategoryFilterBarProps) {
  return (
    <div
      role="tablist"
      aria-label="Filtry rubrik"
      className="mb-4 flex flex-wrap items-center gap-x-1 gap-y-1.5 border-b border-[var(--border-subtle)] pb-3"
    >
      {ORDERED_CATEGORIES.map((cat) => {
        const active = category === cat;
        const isPraha = cat === "Praha 6 & Praha";
        return (
          <button
            key={cat}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSelectCategory(cat)}
            className={`font-meta inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1 transition-colors ${
              active
                ? isPraha
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "bg-[var(--text-primary)] text-[var(--bg-canvas)]"
                : isPraha
                  ? "text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            }`}
          >
            {isPraha && (
              <span
                className="inline-block h-1.5 w-1.5 rounded-[1px] bg-[var(--accent)]"
                aria-hidden="true"
              />
            )}
            {cat}
          </button>
        );
      })}
    </div>
  );
}
