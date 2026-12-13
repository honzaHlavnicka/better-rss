import { redirect } from "next/navigation";
import { getFreshSessionUser, SUSPENDED_ERROR_MESSAGE } from "@/lib/auth";
import { getAppSettings } from "@/lib/settings";
import { LoginForm } from "@/components/LoginForm";

export const dynamic = "force-dynamic";

interface LoginPageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const [fresh, settings, params] = await Promise.all([
    getFreshSessionUser(),
    getAppSettings(),
    searchParams,
  ]);

  if (fresh.status === "authenticated") {
    redirect("/");
  }

  const initialError =
    params.error === "suspended" ? SUSPENDED_ERROR_MESSAGE : null;

  return (
    <LoginForm
      allowRegistration={settings.registrationEnabled}
      initialMode="login"
      initialError={initialError}
    />
  );
}
