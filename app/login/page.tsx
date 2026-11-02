import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Loading } from "@/components/Loading";
import { LoginScreen } from "@/components/LoginScreen";
import { getSession } from "@/lib/auth";
import { isDemoMode } from "@/lib/config";
import { DEMO_PEOPLE } from "@/lib/fixtures/people";
import { demoSignInAction, sendCodeAction, verifyCodeAction } from "./actions";

async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getSession()) redirect("/today");
  const { error } = await searchParams;
  const demo = isDemoMode();
  return (
    <LoginScreen
      view={{
        mode: demo ? "demo" : "email",
        demoPeople: demo ? DEMO_PEOPLE.map(({ id, name, role }) => ({ id, name, role })) : [],
        error: error === "link" ? "That sign-in link expired or was already used. Send a new code." : null,
      }}
      onSendCode={sendCodeAction}
      onVerify={verifyCodeAction}
      onDemo={demoSignInAction}
    />
  );
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <Suspense fallback={<Loading />}>
      <Login searchParams={searchParams as Promise<{ error?: string }>} />
    </Suspense>
  );
}
