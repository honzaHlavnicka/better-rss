"use client";

import type { ReactNode, RefObject } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { CheckCheck, Menu, RefreshCw, Search, X } from "lucide-react";
import type { FeedViewMode, ManualRefreshQuotaDTO } from "@/types/news";
import { ThemeToggle } from "../ThemeToggle";

interface FeedHeaderProps {
  view: FeedViewMode;
  seenCount: number;
  clearingSeen: boolean;
  pipelineRunning: boolean;
  pipelineStage: string | null;
  pipelineProgressText: string | null;
  refreshQuota: ManualRefreshQuotaDTO | null;
  searchInput: string;
  searchInputRef: RefObject<HTMLInputElement | null>;
  mobileNavOpen: boolean;
  sidebarContent: ReactNode;
  onMobileNavOpenChange: (open: boolean) => void;
  onSearchChange: (value: string) => void;
  onClearSeen: () => void;
  onManualRefresh: () => void;
}

export function FeedHeader({
  view,
  seenCount,
  clearingSeen,
  pipelineRunning,
  pipelineStage,
  pipelineProgressText,
  refreshQuota,
  searchInput,
  searchInputRef,
  mobileNavOpen,
  sidebarContent,
  onMobileNavOpenChange,
  onSearchChange,
  onClearSeen,
  onManualRefresh,
}: FeedHeaderProps) {
  const showRefreshButton = Boolean(refreshQuota?.canRefresh);
  const inCooldown = Boolean(
    refreshQuota?.canRefresh &&
      !refreshQuota.isAdmin &&
      refreshQuota.inCooldown &&
      !pipelineRunning
  );

  const cooldownTooltip = inCooldown && refreshQuota
    ? `Aktualizováno před ${refreshQuota.minutesSinceLastRun ?? 0} min · další za ${refreshQuota.retryAfterMinutes} min`
    : undefined;

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 backdrop-blur-xs">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          {/* Mobile Nav Drawer Trigger */}
          <Dialog.Root
            open={mobileNavOpen}
            onOpenChange={onMobileNavOpenChange}
          >
            <Dialog.Trigger asChild>
              <button
                type="button"
                aria-label="Otevřít navigaci"
                className="rounded-sm border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] lg:hidden"
              >
                <Menu className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-50 bg-black/45 lg:hidden" />
              <Dialog.Content className="fixed inset-y-0 left-0 z-50 w-72 border-r border-[var(--border-strong)] bg-[var(--bg-canvas)] lg:hidden">
                <Dialog.Title className="sr-only">Navigace</Dialog.Title>
                <div className="absolute right-3 top-4">
                  <Dialog.Close asChild>
                    <button
                      type="button"
                      aria-label="Zavřít navigaci"
                      className="rounded-sm p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                    >
                      <X className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  </Dialog.Close>
                </div>
                {sidebarContent}
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>

          {/* Search Input */}
          <div className="relative flex-1 sm:w-72">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
              strokeWidth={1.75}
            />
            <input
              ref={searchInputRef}
              type="search"
              value={searchInput}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Hledat v nadpisech a perexech…"
              title="Hledat (/ nebo Ctrl+K)"
              aria-label="Vyhledávat zprávy"
              className="w-full rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 pl-8 pr-8 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
            />
            {searchInput ? (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label="Vymazat hledání"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            ) : (
              <kbd className="font-meta pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded-[2px] border border-[var(--border-subtle)] px-1 py-0.5 text-[10px] text-[var(--text-muted)] sm:inline-block">
                /
              </kbd>
            )}
          </div>
        </div>

        {/* Right Controls: Clear Seen + Permission-gated Manual Refresh + Theme Toggle */}
        <div className="flex shrink-0 items-center gap-2">
          {view === "unread" && seenCount > 0 && (
            <button
              type="button"
              onClick={onClearSeen}
              disabled={clearingSeen}
              title="Přesune všechny viděné události do přečtených"
              className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-60"
            >
              <CheckCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Uklidit viděné ({seenCount})</span>
            </button>
          )}

          {showRefreshButton && (
            <button
              type="button"
              onClick={onManualRefresh}
              disabled={pipelineRunning || inCooldown}
              title={
                cooldownTooltip ||
                pipelineProgressText ||
                "Okamžitě spustit stažení a AI zpracování zpráv na pozadí"
              }
              className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${pipelineRunning ? "animate-spin text-[var(--accent)]" : ""}`}
                strokeWidth={1.75}
              />
              <span className="hidden sm:inline">
                {pipelineRunning
                  ? pipelineStage ?? "Aktualizuji…"
                  : inCooldown && refreshQuota
                    ? `Za ${refreshQuota.retryAfterMinutes} min`
                    : "Aktualizovat"}
              </span>
            </button>
          )}

          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
