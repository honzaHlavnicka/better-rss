"use client";

import Link from "next/link";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { signOut } from "next-auth/react";
import {
  Activity,
  Bookmark,
  CheckCircle2,
  Inbox,
  Keyboard,
  KeyRound,
  LogOut,
  Settings2,
  Shield,
  Trash2,
  User,
  X,
} from "lucide-react";
import { formatRelativeTimeCs } from "@/lib/format";
import type {
  CurrentUserDTO,
  FeedViewMode,
  PipelineRunDTO,
  UserListDTO,
} from "@/types/news";

export interface FeedCounts {
  unread: number;
  seen: number;
  read: number;
  junk: number;
  brokenSources: number;
}

interface FeedSidebarProps {
  currentUser: CurrentUserDTO;
  activePage?: "feed" | "system" | "admin" | "story";
  view?: FeedViewMode;
  activeListId?: string | null;
  counts: FeedCounts;
  lists: UserListDTO[];
  lastRun: PipelineRunDTO | null;
  onSelectNav: (nextView: FeedViewMode, listId?: string | null) => void;
  onCloseMobileNav: () => void;
  onCloseDrawer?: () => void;
  onOpenListsDialog?: () => void;
  onOpenShortcuts?: () => void;
  onOpenChangePassword: () => void;
}

export function FeedSidebar({
  currentUser,
  activePage = "feed",
  view,
  activeListId = null,
  counts,
  lists,
  lastRun,
  onSelectNav,
  onCloseMobileNav,
  onCloseDrawer,
  onOpenListsDialog,
  onOpenShortcuts,
  onOpenChangePassword,
}: FeedSidebarProps) {
  const isAdmin = currentUser.role === "ADMIN";
  const canViewSystem = isAdmin || currentUser.canViewSystem;

  return (
    <div className="flex h-full flex-col justify-between overflow-y-auto">
      <div>
        {/* Editorial Masthead — cleanly aligns close button on mobile without overlapping the red bar */}
        <div className="border-b border-[var(--border-subtle)] px-5 py-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="font-editorial text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                PŘEHLED
              </span>
              {onCloseDrawer && (
                <span className="inline-block h-1.5 w-4 bg-[var(--accent)]" />
              )}
            </div>

            {onCloseDrawer ? (
              <button
                type="button"
                onClick={onCloseDrawer}
                aria-label="Zavřít navigaci"
                className="rounded-sm p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            ) : (
              <span className="inline-block h-1.5 w-5 bg-[var(--accent)]" />
            )}
          </div>
        </div>

        {/* Primary navigation */}
        <nav aria-label="Hlavní navigace" className="px-3 py-4">
          <ul className="space-y-0.5">
            <li>
              <button
                type="button"
                onClick={() => onSelectNav("unread")}
                className={`flex w-full items-center justify-between rounded-sm px-2.5 py-2 text-sm transition-colors ${
                  activePage === "feed" && view === "unread"
                    ? "bg-[var(--bg-surface)] font-medium text-[var(--text-primary)] ring-1 ring-[var(--border-subtle)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Inbox
                    className={`h-4 w-4 ${activePage === "feed" && view === "unread" ? "text-[var(--accent)]" : ""}`}
                    strokeWidth={1.75}
                  />
                  <span>Nepřečtené</span>
                </span>
                <span className="font-meta text-[var(--text-muted)]">
                  {counts.unread}
                </span>
              </button>
            </li>

            <li>
              <button
                type="button"
                onClick={() => onSelectNav("read")}
                className={`flex w-full items-center justify-between rounded-sm px-2.5 py-2 text-sm transition-colors ${
                  activePage === "feed" && view === "read"
                    ? "bg-[var(--bg-surface)] font-medium text-[var(--text-primary)] ring-1 ring-[var(--border-subtle)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
                  <span>Přečtené</span>
                </span>
                <span className="font-meta text-[var(--text-muted)]">
                  {counts.read}
                </span>
              </button>
            </li>

            <li>
              <button
                type="button"
                onClick={() => onSelectNav("junk")}
                className={`flex w-full items-center justify-between rounded-sm px-2.5 py-2 text-sm transition-colors ${
                  activePage === "feed" && view === "junk"
                    ? "bg-[var(--bg-surface)] font-medium text-[var(--text-primary)] ring-1 ring-[var(--border-subtle)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                  <span>Skrytá složka</span>
                </span>
                <span className="font-meta text-[var(--text-muted)]">
                  {counts.junk}
                </span>
              </button>
            </li>

            {canViewSystem && (
              <li>
                <Link
                  href="/system"
                  onClick={onCloseMobileNav}
                  className={`flex w-full items-center justify-between rounded-sm px-2.5 py-2 text-sm transition-colors ${
                    activePage === "system"
                      ? "bg-[var(--bg-surface)] font-medium text-[var(--text-primary)] ring-1 ring-[var(--border-subtle)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Activity
                      className={`h-4 w-4 ${activePage === "system" ? "text-[var(--accent)]" : ""}`}
                      strokeWidth={1.75}
                    />
                    <span>Systém &amp; Zdroje</span>
                  </span>
                  {counts.brokenSources > 0 && (
                    <span
                      title={`${counts.brokenSources} zdroj(ů) opakovaně selhává`}
                      className="font-meta inline-flex items-center gap-1 text-[var(--accent)]"
                    >
                      <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                      {counts.brokenSources}
                    </span>
                  )}
                </Link>
              </li>
            )}

            {isAdmin && (
              <li>
                <Link
                  href="/admin"
                  onClick={onCloseMobileNav}
                  className={`flex w-full items-center justify-between rounded-sm px-2.5 py-2 text-sm transition-colors ${
                    activePage === "admin"
                      ? "bg-[var(--bg-surface)] font-medium text-[var(--text-primary)] ring-1 ring-[var(--border-subtle)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Shield
                      className={`h-4 w-4 ${activePage === "admin" ? "text-[var(--accent)]" : ""}`}
                      strokeWidth={1.75}
                    />
                    <span>Administrace</span>
                  </span>
                </Link>
              </li>
            )}
          </ul>

          {/* Custom Lists Section */}
          <div className="mt-7">
            <div className="mb-2 flex items-center justify-between px-2.5">
              <span className="font-meta text-[var(--text-muted)]">
                Moje seznamy
              </span>
              {onOpenListsDialog && (
                <button
                  type="button"
                  onClick={() => {
                    onCloseMobileNav();
                    onOpenListsDialog();
                  }}
                  title="Spravovat seznamy"
                  aria-label="Spravovat seznamy"
                  className="rounded-sm p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <Settings2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              )}
            </div>

            {lists.length === 0 ? (
              onOpenListsDialog ? (
                <button
                  type="button"
                  onClick={onOpenListsDialog}
                  className="w-full rounded-sm px-2.5 py-2 text-left text-xs text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  + Vytvořit první seznam
                </button>
              ) : (
                <p className="px-2.5 py-1 text-xs text-[var(--text-muted)]">
                  Žádné seznamy
                </p>
              )
            ) : (
              <ul className="space-y-0.5">
                {lists.map((list) => {
                  const active =
                    activePage === "feed" &&
                    view === "list" &&
                    activeListId === list.id;
                  return (
                    <li key={list.id}>
                      <button
                        type="button"
                        onClick={() => onSelectNav("list", list.id)}
                        className={`flex w-full items-center justify-between rounded-sm px-2.5 py-1.5 text-sm transition-colors ${
                          active
                            ? "bg-[var(--bg-surface)] font-medium text-[var(--text-primary)] ring-1 ring-[var(--border-subtle)]"
                            : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Bookmark
                            className={`h-3.5 w-3.5 shrink-0 ${active ? "text-[var(--accent)]" : ""}`}
                            strokeWidth={1.75}
                          />
                          <span className="truncate">{list.name}</span>
                        </span>
                        <span className="font-meta ml-2 text-[var(--text-muted)]">
                          {list.itemCount}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </nav>
      </div>

      {/* Bottom account, keyboard hint & status footer */}
      <div className="border-t border-[var(--border-subtle)] px-4 py-3.5">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          {lastRun ? (
            <p className="font-meta truncate text-[10px] text-[var(--text-muted)]">
              Aktualizace:{" "}
              {formatRelativeTimeCs(lastRun.finishedAt ?? lastRun.startedAt)}
            </p>
          ) : (
            <span />
          )}
          {onOpenShortcuts && (
            <button
              type="button"
              onClick={onOpenShortcuts}
              title="Klávesové zkratky (?)"
              aria-label="Zobrazit klávesové zkratky"
              className="hidden rounded-sm p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] lg:inline-flex"
            >
              <Keyboard className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          )}
        </div>

        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-2 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-left text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <span className="flex min-w-0 items-center gap-2">
                <User className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span className="truncate">
                  {currentUser.name || currentUser.email}
                </span>
              </span>
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="start"
              sideOffset={6}
              className="z-50 w-56 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1 text-xs text-[var(--text-primary)]"
            >
              <div className="border-b border-[var(--border-subtle)] px-2.5 py-2 text-[var(--text-muted)]">
                Přihlášen jako
                <div className="truncate font-medium text-[var(--text-primary)]">
                  {currentUser.email}
                </div>
              </div>
              <DropdownMenu.Item
                onSelect={() => {
                  onCloseMobileNav();
                  onOpenChangePassword();
                }}
                className="mt-1 flex cursor-pointer items-center gap-2 rounded-sm px-2.5 py-2 text-[var(--text-secondary)] outline-none hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Změnit heslo</span>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => signOut({ callbackUrl: "/login" })}
                className="flex cursor-pointer items-center gap-2 rounded-sm px-2.5 py-2 text-[var(--accent)] outline-none hover:bg-[var(--accent-soft)]"
              >
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Odhlásit se</span>
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    </div>
  );
}
