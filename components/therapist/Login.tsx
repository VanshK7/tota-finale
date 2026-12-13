"use client";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Ic } from "@/lib/icons";
import { login } from "./api";
import type { LoginResult } from "./api";

export type LoginCopy = { title: string; lede: string; expiredLede: string };

const THERAPIST_COPY: LoginCopy = {
  title: "Toto care",
  lede: "Sign in to hear recordings and see how your patient is doing.",
  expiredLede: "Your session ended. Sign in to carry on where you were.",
};

type Props = { expired: boolean; onSignedIn: () => void; signIn?: (password: string) => Promise<LoginResult>; copy?: LoginCopy };

export default function Login({ expired, onSignedIn, signIn = login, copy = THERAPIST_COPY }: Props) {
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [until, setUntil] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { input.current?.focus(); }, []);
  useEffect(() => {
    if (until == null) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= until) { setUntil(null); setError(null); }
    }, 250);
    return () => window.clearInterval(id);
  }, [until]);

  const wait = until == null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
  const locked = wait > 0;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || locked || !password) return;
    setBusy(true);
    setError(null);
    try {
      const r = await signIn(password);
      if (r.ok) { onSignedIn(); return; }
      if (r.reason === "wrong") {
        setError("That password is not right. Check it and try again.");
        setPassword("");
        input.current?.focus();
      } else {
        const t = Date.now();
        setNow(t);
        setUntil(t + r.retryAfter * 1000);
        setError("Too many tries. Please wait a moment before trying again.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="tp-login">
      <form className="tp-login-card" onSubmit={submit} noValidate>
        <img className="tp-login-toto" src="/tota_proud.png" alt="" width={132} height={132} />
        <h1>{copy.title}</h1>
        <p className="tp-lede">{expired ? copy.expiredLede : copy.lede}</p>
        <label className="tp-label" htmlFor="care-password">Password</label>
        <div className="tp-field">
          <input
            id="care-password" ref={input} className="tp-input" type={shown ? "text" : "password"} value={password}
            autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            aria-invalid={error != null && !locked} aria-describedby={error ? "care-login-error" : undefined}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button type="button" className="tp-icon-btn tp-field-btn" aria-label={shown ? "Hide password" : "Show password"} aria-pressed={shown} onClick={() => setShown((v) => !v)}>
            <Ic n={shown ? "eyeoff" : "eye"} s={22} />
          </button>
        </div>
        <div className="tp-form-msg" id="care-login-error" role="alert">{error}</div>
        <button type="submit" className="tp-btn primary block" disabled={busy || locked || !password}>
          {locked ? `Try again in ${wait} s` : busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}
