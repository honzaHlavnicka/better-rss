import { redirect } from "next/navigation";
import { getFreshSessionUser } from "@/lib/auth";
import { getAppSettings } from "@/lib/settings";
import { LoginForm } from "@/components/LoginForm";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const [fresh, settings] = await Promise.all([
    getFreshSessionUser(),
    getAppSettings(),
  ]);

  if (fresh.status === "authenticated") {
    redirect("/");
  }

  return (
    <LoginForm
      allowRegistration={settings.registrationEnabled}
      initialMode="register"
    />
  );
}
