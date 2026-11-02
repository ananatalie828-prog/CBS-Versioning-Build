"use client";
import { useState, useTransition } from "react";
import { errorMessage } from "@/lib/messages";
import type { ActionResult } from "@/lib/types";
import type { LoginView } from "@/lib/view-models";

export function LoginScreen({
  view,
  onSendCode,
  onVerify,
  onDemo,
}: {
  view: LoginView;
  onSendCode: (email: string) => Promise<ActionResult>;
  onVerify: (email: string, code: string) => Promise<ActionResult>;
  onDemo: (personId: string) => Promise<ActionResult>;
}) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState<string | null>(view.error);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult>, onOk?: () => void) =>
    start(async () => {
      setMessage(null);
      const r = await fn();
      if (r.ok) onOk?.();
      else setMessage(r.error === "invalid_input" && sent ? "That code didn't work. Check it or send a new one." : errorMessage(r));
    });

  if (view.mode === "demo") {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold">MSJ Hub (demo)</h1>
        <p className="text-sm">Fake data only. Pick someone to sign in as.</p>
        <ul className="flex flex-col gap-2" data-testid="demo-people">
          {view.demoPeople.map((p) => (
            <li key={p.id}>
              <button type="button" disabled={pending} className="min-h-11 w-full rounded border px-3 text-left" data-testid={`demo-${p.role}`} onClick={() => run(() => onDemo(p.id))}>
                {p.name} · {p.role === "msj" ? "MSJ" : p.role === "social" ? "Social team" : "Admin"}
              </button>
            </li>
          ))}
        </ul>
        {message && <p role="alert">{message}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">MSJ Hub</h1>
      {!sent ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => onSendCode(email), () => setSent(true));
          }}
        >
          <label className="flex flex-col text-sm">
            Work email
            <input type="email" autoComplete="email" required data-testid="login-email" value={email} onChange={(e) => setEmail(e.target.value)} className="min-h-11 w-full min-w-0 rounded border px-2" />
          </label>
          <button type="submit" disabled={pending} className="min-h-11 rounded border px-3 disabled:opacity-50" data-testid="login-send">
            Email me a sign-in code
          </button>
        </form>
      ) : (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => onVerify(email, code));
          }}
        >
          <p>If {email} is on the invite list, a code and a link are on the way. Type the code here, or tap the link in the email.</p>
          <label className="flex flex-col text-sm">
            Code
            <input inputMode="numeric" autoComplete="one-time-code" required data-testid="login-code" value={code} onChange={(e) => setCode(e.target.value)} className="min-h-11 w-full min-w-0 rounded border px-2" />
          </label>
          <button type="submit" disabled={pending} className="min-h-11 rounded border px-3 disabled:opacity-50" data-testid="login-verify">
            Sign in
          </button>
          <button type="button" className="min-h-11 text-sm" onClick={() => setSent(false)}>
            Use a different email
          </button>
        </form>
      )}
      {message && <p role="alert">{message}</p>}
    </div>
  );
}
