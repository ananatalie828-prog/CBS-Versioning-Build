"use client";
import { useState, useTransition } from "react";
import { errorMessage } from "@/lib/messages";
import type { ActionResult } from "@/lib/types";
import type { LoginView } from "@/lib/view-models";
import { Avatar, btn, field, Notice } from "./ui";

function Brand({ subtitle }: { subtitle: string }) {
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <p className="text-sm text-ink-2">CBS Stations</p>
      <h1 className="text-5xl font-bold tracking-tight">MSJ Hub</h1>
      <p className="text-lg text-ink-2">{subtitle}</p>
    </div>
  );
}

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
      <div className="mx-auto flex min-h-[80dvh] max-w-sm flex-col justify-center gap-8">
        <Brand subtitle="An AI hub for multi-skilled journalists." />
        <Notice tone="blue">Demo: fake data only. Pick someone to sign in as.</Notice>
        <ul className="flex flex-col gap-2" data-testid="demo-people">
          {view.demoPeople.map((p) => (
            <li key={p.id}>
              <button type="button" disabled={pending} className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-surface px-4 text-left transition-colors duration-200 hover:bg-surface-2 disabled:opacity-50" data-testid={`demo-${p.role}`} onClick={() => run(() => onDemo(p.id))}>
                <Avatar name={p.name} />
                <span className="flex flex-col">
                  <span className="font-semibold">{p.name}</span>
                  <span className="text-sm text-ink-2">{p.role === "msj" ? "MSJ" : p.role === "social" ? "Social team" : "Admin"}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {message && (
          <Notice tone="red" role="alert">
            {message}
          </Notice>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-[80dvh] max-w-sm flex-col justify-center gap-8">
      <Brand subtitle="Sign in with your CBS email." />
      {!sent ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => onSendCode(email), () => setSent(true));
          }}
        >
          <label className="flex flex-col gap-1 text-sm font-medium">
            Work email
            <input type="email" autoComplete="email" required data-testid="login-email" value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
          </label>
          <button type="submit" disabled={pending} className={`${btn.base} ${btn.primary}`} data-testid="login-send">
            Email me a sign-in code
          </button>
        </form>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => onVerify(email, code));
          }}
        >
          <p className="text-ink-2">If {email} is on the invite list, a code and a link are on the way. Type the code here, or tap the link in the email.</p>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Code
            <input inputMode="numeric" autoComplete="one-time-code" required data-testid="login-code" value={code} onChange={(e) => setCode(e.target.value)} className={field} />
          </label>
          <button type="submit" disabled={pending} className={`${btn.base} ${btn.primary}`} data-testid="login-verify">
            Sign in
          </button>
          <button type="button" className={`${btn.base} ${btn.ghost}`} onClick={() => setSent(false)}>
            Use a different email
          </button>
        </form>
      )}
      {message && (
        <Notice tone="red" role="alert">
          {message}
        </Notice>
      )}
    </div>
  );
}
