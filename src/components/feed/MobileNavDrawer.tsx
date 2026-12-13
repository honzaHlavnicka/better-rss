"use client";

import { useRef, useState, type ReactNode, type TouchEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Menu } from "lucide-react";

interface MobileNavDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}

const SWIPE_CLOSE_THRESHOLD_PX = 55;

export function MobileNavDrawer({
  open,
  onOpenChange,
  children,
}: MobileNavDrawerProps) {
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const horizontalLockRef = useRef<boolean | null>(null);

  function handleTouchStart(e: TouchEvent<HTMLDivElement>) {
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    horizontalLockRef.current = null;
    setIsDragging(false);
    setDragOffsetX(0);
  }

  function handleTouchMove(e: TouchEvent<HTMLDivElement>) {
    const start = touchStartRef.current;
    const touch = e.touches[0];
    if (!start || !touch) return;

    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;

    // Decide swipe axis once finger moves at least 10px
    if (horizontalLockRef.current === null) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      horizontalLockRef.current = Math.abs(dx) > Math.abs(dy) * 1.15;
    }

    if (!horizontalLockRef.current) return;

    // Only allow dragging left (negative X) to close
    if (dx < 0) {
      setIsDragging(true);
      setDragOffsetX(dx);
    } else {
      setDragOffsetX(0);
    }
  }

  function handleTouchEnd() {
    const shouldClose = dragOffsetX <= -SWIPE_CLOSE_THRESHOLD_PX;
    touchStartRef.current = null;
    horizontalLockRef.current = null;
    setIsDragging(false);
    setDragOffsetX(0);
    if (shouldClose) {
      onOpenChange(false);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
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
        <Dialog.Content
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          style={{
            transform: dragOffsetX < 0 ? `translateX(${dragOffsetX}px)` : undefined,
            transition: isDragging ? "none" : "transform 180ms ease-out",
          }}
          className="fixed inset-y-0 left-0 z-50 w-72 border-r border-[var(--border-strong)] bg-[var(--bg-canvas)] touch-pan-y lg:hidden"
        >
          <Dialog.Title className="sr-only">Navigace</Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
