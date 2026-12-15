import Link from "next/link";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function StoryNotFound() {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="font-editorial text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              PŘEHLED
            </span>
            <span className="inline-block h-1.5 w-4 bg-[var(--accent)]" />
          </div>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <p className="font-meta text-[var(--accent)]">404</p>
        <h1 className="font-editorial mt-2 text-2xl font-medium text-[var(--text-primary)]">
          Událost nebyla nalezena
        </h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          Odkaz je neplatný nebo událost již není dostupná.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
        >
          Přejít na PŘEHLED
        </Link>
      </main>
    </div>
  );
}
