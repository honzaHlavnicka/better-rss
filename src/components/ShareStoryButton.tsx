"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Check, Share2 } from "lucide-react";
import { buildStoryShareUrl } from "@/lib/story-share";

interface ShareStoryButtonProps {
  clusterId: string;
}

type FeedbackState = "idle" | "copied" | "failed";

let lastStatusAnnouncement = "";

function legacyCopy(text: string): boolean {
  const previousFocus =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.cssText = "position:fixed;inset-block-start:0;opacity:0";
  document.body.append(field);
  field.select();
  try {
    return document.execCommand("copy");
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacyCopy
  }
  return legacyCopy(text);
}

export function ShareStoryButton({ clusterId }: ShareStoryButtonProps) {
  const [feedback, setFeedback] = useState<FeedbackState>("idle");
  const [statusMessage, setStatusMessage] = useState("");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  function showStatus(nextState: Exclude<FeedbackState, "idle">) {
    if (timerRef.current) clearTimeout(timerRef.current);
    let msg =
      nextState === "copied"
        ? "Odkaz zkopírován"
        : "Kopírování odkazu se nezdařilo";
    if (msg === lastStatusAnnouncement) {
      msg += "\u00A0";
    }
    lastStatusAnnouncement = msg;

    setFeedback(nextState);
    setStatusMessage(msg);

    timerRef.current = setTimeout(() => {
      setFeedback("idle");
      setStatusMessage("");
    }, 2000);
  }

  async function handleShare(e: MouseEvent<HTMLButtonElement>) {
    e.stopPropagation();

    const shareUrl = buildStoryShareUrl(window.location.origin, clusterId);

    // Directly open the native share dialog with ONLY the link (no surrounding text)
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ url: shareUrl });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        // Fall back to clipboard copy if share is unavailable/blocked in this context
      }
    }

    const copied = await copyText(shareUrl);
    showStatus(copied ? "copied" : "failed");
  }

  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        onClick={handleShare}
        aria-label="Sdílet odkaz"
        title="Sdílet odkaz"
        data-copied={feedback === "copied" ? "" : undefined}
        data-failed={feedback === "failed" ? "" : undefined}
        className={`inline-flex min-h-7 min-w-7 items-center justify-center rounded-sm p-1.5 text-xs transition-colors ${
          feedback === "copied"
            ? "text-[var(--accent)] hover:bg-[var(--accent-soft)]"
            : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        }`}
      >
        {feedback === "copied" ? (
          <Check className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <Share2
            className="h-3.5 w-3.5"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        )}
      </button>

      <span
        role="status"
        className={`pointer-events-none absolute left-full top-1/2 z-20 ml-1.5 -translate-y-1/2 whitespace-nowrap rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] text-[var(--text-primary)] transition-opacity duration-150 ${
          statusMessage ? "opacity-100" : "opacity-0"
        }`}
      >
        {statusMessage}
      </span>
    </span>
  );
}
