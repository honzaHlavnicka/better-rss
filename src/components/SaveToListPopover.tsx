"use client";

import { useState, type FormEvent } from "react";
import * as Popover from "@radix-ui/react-popover";
import { Bookmark, Check, Plus } from "lucide-react";
import type { UserListDTO } from "@/types/news";

interface SaveToListPopoverProps {
  clusterId: string;
  lists: UserListDTO[];
  selectedListIds: string[];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onToggleList: (
    clusterId: string,
    listId: string,
    currentlySaved: boolean
  ) => Promise<void>;
  onCreateAndAdd: (clusterId: string, name: string) => Promise<void>;
}

export function SaveToListPopover({
  clusterId,
  lists,
  selectedListIds,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  onToggleList,
  onCreateAndAdd,
}: SaveToListPopoverProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const [newListName, setNewListName] = useState("");
  const [busyListId, setBusyListId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = controlledOnOpenChange ?? setInternalOpen;

  const isSavedSomewhere = selectedListIds.length > 0;

  async function handleToggle(listId: string) {
    const saved = selectedListIds.includes(listId);
    setBusyListId(listId);
    try {
      await onToggleList(clusterId, listId, saved);
    } finally {
      setBusyListId(null);
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    const trimmed = newListName.trim();
    if (!trimmed || creating) return;
    setCreating(true);
    try {
      await onCreateAndAdd(clusterId, trimmed);
      setNewListName("");
    } finally {
      setCreating(false);
    }
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className={`inline-flex items-center gap-1.5 rounded-sm px-2 py-1 text-xs transition-colors ${
            isSavedSomewhere
              ? "text-[var(--accent)] hover:bg-[var(--accent-soft)]"
              : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          }`}
          aria-label="Uložit do seznamu"
        >
          <Bookmark
            className="h-3.5 w-3.5"
            strokeWidth={1.75}
            fill={isSavedSomewhere ? "currentColor" : "none"}
          />
          <span>
            {isSavedSomewhere
              ? `Uloženo (${selectedListIds.length})`
              : "Uložit"}
          </span>
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          className="z-50 w-64 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 text-[var(--text-primary)]"
        >
          <div className="mb-2 flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
            <span className="font-meta text-[var(--text-muted)]">
              Uložit do seznamu
            </span>
          </div>

          <div className="max-h-48 space-y-1 overflow-y-auto">
            {lists.length === 0 ? (
              <p className="py-2 text-xs text-[var(--text-muted)]">
                Zatím nemáte žádné seznamy.
              </p>
            ) : (
              lists.map((list) => {
                const checked = selectedListIds.includes(list.id);
                const busy = busyListId === list.id;
                return (
                  <button
                    key={list.id}
                    type="button"
                    disabled={busy}
                    onClick={() => handleToggle(list.id)}
                    className="flex w-full items-center justify-between rounded-sm px-2 py-1.5 text-left text-sm transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[2px] border transition-colors ${
                          checked
                            ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                            : "border-[var(--border-strong)] bg-transparent"
                        }`}
                      >
                        {checked && (
                          <Check className="h-3 w-3" strokeWidth={2.2} />
                        )}
                      </span>
                      <span className="truncate">{list.name}</span>
                    </span>
                    <span className="font-meta ml-2 text-[var(--text-muted)]">
                      {list.itemCount}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <form
            onSubmit={handleCreate}
            className="mt-2.5 flex items-center gap-1.5 border-t border-[var(--border-subtle)] pt-2.5"
          >
            <input
              type="text"
              value={newListName}
              onChange={(e) => setNewListName(e.target.value)}
              placeholder="Nový seznam…"
              maxLength={80}
              className="min-w-0 flex-1 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!newListName.trim() || creating}
              aria-label="Vytvořit seznam a uložit"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </form>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
