"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";

interface LoginFormProps {
  allowRegistration: boolean;
  initialMode?: "login" | "register";
  initialError?: string | null;
}

export function LoginForm({
  allowRegistration,
  initialMode = "login",
  initialError = null,
}: LoginFormProps) {
  const router = useRouter();
  const mode = initialMode;
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(initialError);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (mode === "register") {
        const res = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email,
            name: name.trim() || undefined,
            password,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? "Registrace se nezdařila.");
          setSubmitting(false);
          return;
        }
      }

      const result = await signIn("credentials", {
        email,
        password,
        redirect: false,
      });

      if (result?.error) {
        if (result.code === "ACCOUNT_SUSPENDED") {
          setError("Váš účet byl pozastaven administrátorem.");
        } else {
          setError("Nesprávný e-mail nebo heslo.");
        }
        setSubmitting(false);
        return;
      }

      router.push("/");
      router.refresh();
    } catch {
      setError("Nastala neočekávaná chyba. Zkuste to znovu.");
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg-canvas)] px-4 py-12">
      <div className="w-full max-w-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 sm:p-8">
        <div className="border-b border-[var(--border-subtle)] pb-5">
          <div className="flex items-center justify-between">
            <span className="font-editorial text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
              PŘEHLED
            </span>
            <span className="inline-block h-1.5 w-6 bg-[var(--accent)]" />
          </div>
        </div>

        <h1 className="font-editorial mt-6 text-xl font-medium text-[var(--text-primary)]">
          {mode === "login" ? "Přihlášení k účtu" : "Vytvoření účtu"}
        </h1>

        {mode === "register" && !allowRegistration ? (
          <div className="mt-5 space-y-4">
            <p className="rounded-sm border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-3 text-xs leading-relaxed text-[var(--text-secondary)]">
              Veřejná registrace nových účtů je na tomto serveru aktuálně
              vypnutá. O založení přístupu požádejte administrátora.
            </p>
            <Link
              href="/login"
              className="inline-flex w-full items-center justify-center gap-2 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Zpět na přihlášení</span>
            </Link>
          </div>
        ) : (
          <>
            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {mode === "register" && (
                <div>
                  <label
                    htmlFor="name"
                    className="font-meta mb-1.5 block text-[var(--text-secondary)]"
                  >
                    Jméno (volitelné)
                  </label>
                  <input
                    id="name"
                    type="text"
                    maxLength={80}
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Jan Novák"
                    className="w-full rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="email"
                  className="font-meta mb-1.5 block text-[var(--text-secondary)]"
                >
                  E-mail
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="jmeno@domena.cz"
                  className="w-full rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="font-meta mb-1.5 block text-[var(--text-secondary)]"
                >
                  {mode === "register" ? "Heslo (min. 8 znaků)" : "Heslo"}
                </label>
                <input
                  id="password"
                  type="password"
                  required
                  minLength={mode === "register" ? 8 : 6}
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                />
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-sm border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--accent)]"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-sm border border-[var(--text-primary)] bg-[var(--text-primary)] px-4 py-2.5 text-sm font-medium text-[var(--bg-canvas)] transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <span>
                  {submitting
                    ? "Ověřuji…"
                    : mode === "login"
                      ? "Přihlásit se"
                      : "Zaregistrovat a přihlásit"}
                </span>
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </form>

            {mode === "login" && allowRegistration && (
              <div className="mt-5 border-t border-[var(--border-subtle)] pt-4 text-center text-xs text-[var(--text-secondary)]">
                <Link
                  href="/register"
                  className="underline underline-offset-4 hover:text-[var(--text-primary)]"
                >
                  Nemáte účet? Vytvořit nový účet
                </Link>
              </div>
            )}

            {mode === "register" && (
              <div className="mt-5 border-t border-[var(--border-subtle)] pt-4 text-center text-xs text-[var(--text-secondary)]">
                <Link
                  href="/login"
                  className="underline underline-offset-4 hover:text-[var(--text-primary)]"
                >
                  Již máte účet? Přihlásit se
                </Link>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
