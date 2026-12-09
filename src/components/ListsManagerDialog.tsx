"use client";

import { useState, type FormEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import type { UserListDTO } from "@/types/news";

interface ListsManagerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lists: UserListDTO[];
  onCreateList: (name: string) => Promise<void>;
  onRenameList: (listId: string, name: string) => Promise<void>;
  onDeleteList: (listId: string) => Promise<void>;
}

export function ListsManagerDialog({
  open,
  onOpenChange,
  lists,
  onCreateList,
  onRenameList,
  onDeleteList,
}: ListsManagerDialogProps) {
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      await onCreateList(trimmed);
      setNewName("");
    } finally {
      setBusy(false);
    }
  }

  async function handleRename(listId: string) {
    const trimmed = editValue.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      await onRenameList(listId, trimmed);
      setEditingId(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(listId: string) {
    if (busy) return;
    setBusy(true);
    try {
      await onDeleteList(listId);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/45" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 text-[var(--text-primary)]">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
            <div>
              <Dialog.Title className="font-editorial text-xl font-medium">
                Správa vlastních seznamů
              </Dialog.Title>
              <Dialog.Description className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Seznamy jsou soukromé pro váš účet.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Zavřít"
                className="rounded-sm p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </Dialog.Close>
          </div>

          <form onSubmit={handleCreate} className="mt-4 flex gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Název nového seznamu…"
              maxLength={80}
              className="min-w-0 flex-1 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!newName.trim() || busy}
              className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--text-primary)] bg-[var(--text-primary)] px-3 py-1.5 text-xs font-medium text-[var(--bg-canvas)] transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Vytvořit</span>
            </button>
          </form>

          <div className="mt-4 max-h-72 divide-y divide-[var(--border-subtle)] overflow-y-auto border-t border-[var(--border-subtle)]">
            {lists.length === 0 ? (
              <p className="py-6 text-center text-sm text-[var(--text-muted)]">
                Zatím jste nevytvořili žádný seznam.
              </p>
            ) : (
              lists.map((list) => (
                <div
                  key={list.id}
                  className="flex items-center justify-between gap-2 py-2.5"
                >
                  {editingId === list.id ? (
                    <div className="flex flex-1 items-center gap-1.5">
                      <input
                        type="text"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleRename(list.id);
                          if (e.key === "Escape") setEditingId(null);
                        }}
                        autoFocus
                        maxLength={80}
                        className="min-w-0 flex-1 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 py-1 text-sm focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleRename(list.id)}
                        aria-label="Uložit název"
                        className="rounded-sm p-1 text-[var(--accent)] hover:bg-[var(--bg-hover)]"
                      >
                        <Check className="h-4 w-4" strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Zrušit úpravu"
                        className="rounded-sm p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                      >
                        <X className="h-4 w-4" strokeWidth={1.75} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-[var(--text-primary)]">
                          {list.name}
                        </p>
                        <p className="font-meta text-[var(--text-muted)]">
                          {list.itemCount} položek
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(list.id);
                            setEditValue(list.name);
                          }}
                          aria-label={`Přejmenovat seznam ${list.name}`}
                          className="rounded-sm p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                        >
                          <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDelete(list.id)}
                          aria-label={`Smazat seznam ${list.name}`}
                          className="rounded-sm p-1.5 text-[var(--text-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
