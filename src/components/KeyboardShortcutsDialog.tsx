"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";

interface KeyboardShortcutsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const SHORTCUTS: Array<{ keys: string[]; description: string }> = [
  { keys: ["j", "k"], description: "Posun na další / předchozí událost" },
  { keys: ["v"], description: "Přepnout stav Viděno u aktivní události" },
  { keys: ["e", "r"], description: "Označit aktivní událost jako Přečteno" },
  { keys: ["o"], description: "Otevřít doporučený zdroj v nové záložce" },
  { keys: ["s"], description: "Uložit aktivní událost do seznamu" },
  { keys: ["/", "Ctrl+K"], description: "Zaměřit vyhledávání" },
  { keys: ["?"], description: "Zobrazit / zavřít tuto nápovědu" },
];

export function KeyboardShortcutsDialog({
  open,
  onOpenChange,
}: KeyboardShortcutsDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/45" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 text-[var(--text-primary)]">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
            <div>
              <Dialog.Title className="font-editorial text-xl font-medium">
                Klávesové zkratky
              </Dialog.Title>
              <Dialog.Description className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Aktivní mimo vstupní pole na desktopu.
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

          <ul className="mt-3 divide-y divide-[var(--border-subtle)]">
            {SHORTCUTS.map((item) => (
              <li
                key={item.description}
                className="flex items-center justify-between gap-4 py-2.5 text-sm"
              >
                <span className="text-[var(--text-secondary)]">
                  {item.description}
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  {item.keys.map((k) => (
                    <kbd
                      key={k}
                      className="font-meta rounded-[2px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)]"
                    >
                      {k}
                    </kbd>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
