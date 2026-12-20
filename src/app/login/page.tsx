"use client";

import React, { Suspense, useState, useTransition } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Eye, EyeOff, Lock, Mail, Timer, User } from "lucide-react";
import { linkGoogleAccount, loginUser, registerUser } from "@/actions/auth";

const OAUTH_ERRORS: Record<string, string> = {
  google_not_configured:
    "Google sign-in is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in your environment.",
  google_state_invalid: "Google sign-in expired or failed verification. Try again.",
  google_token_failed: "Could not complete Google sign-in. Try again.",
  google_profile_failed: "Could not read your Google profile. Try again.",
  google_email_unverified: "Your Google account email must be verified.",
  google_oauth_error: "Something went wrong with Google sign-in. Try again.",
};

function LoginForm() {
  const searchParams = useSearchParams();
  const isLinkFlow = searchParams.get("link") === "1";
  const linkEmail = searchParams.get("email") || "";
  const oauthErrorKey = searchParams.get("error") || "";

  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(
    oauthErrorKey ? OAUTH_ERRORS[oauthErrorKey] || "Google sign-in failed." : null
  );
  const [isPending, startTransition] = useTransition();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    startTransition(async () => {
      if (isLinkFlow) {
        const res = await linkGoogleAccount(password);
        if (res && "error" in res && res.error) setError(res.error);
        return;
      }

      if (mode === "register") {
        const res = await registerUser(name, email, password);
        if (res && "error" in res && res.error) setError(res.error);
      } else {
        const res = await loginUser(email, password);
        if (res && "error" in res && res.error) setError(res.error);
      }
    });
  };

  return (
    <div className="w-full max-w-md rounded-(--radius-card) border border-line bg-card p-6 sm:p-8 shadow-(--shadow-card)">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-white shadow-lg shadow-orange-500/25">
          <Timer className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-ink">FocusToDo</h1>
          <p className="text-xs text-ink-muted">
            {isLinkFlow
              ? "Confirm your password to link Google"
              : "Sync your tasks & focus history across devices"}
          </p>
        </div>
      </div>

      {!isLinkFlow && (
        <div className="mb-5 grid grid-cols-2 gap-1 rounded-(--radius-control) border border-line bg-canvas p-1">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={`min-h-10 rounded-(--radius-control) text-sm font-semibold transition ${
              mode === "login"
                ? "bg-accent text-white"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setError(null);
            }}
            className={`min-h-10 rounded-(--radius-control) text-sm font-semibold transition ${
              mode === "register"
                ? "bg-accent text-white"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            Create Account
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-(--radius-control) border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-sm text-rose-200"
        >
          {error}
        </div>
      )}

      {isLinkFlow && (
        <div className="mb-4 rounded-(--radius-control) border border-accent/40 bg-accent/10 px-3.5 py-2.5 text-sm text-ink">
          An account already exists for <strong>{linkEmail}</strong>. Enter your
          password once to link Google sign-in securely.
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {!isLinkFlow && mode === "register" && (
          <label className="block space-y-1.5 text-xs font-medium text-ink-muted">
            Name
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="min-h-11 w-full rounded-(--radius-control) border border-line bg-canvas pl-10 pr-3 text-sm text-ink placeholder:text-ink-muted/60 outline-none focus:border-accent"
              />
            </div>
          </label>
        )}

        {!isLinkFlow && (
          <label className="block space-y-1.5 text-xs font-medium text-ink-muted">
            Email
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="min-h-11 w-full rounded-(--radius-control) border border-line bg-canvas pl-10 pr-3 text-sm text-ink placeholder:text-ink-muted/60 outline-none focus:border-accent"
              />
            </div>
          </label>
        )}

        <label className="block space-y-1.5 text-xs font-medium text-ink-muted">
          {isLinkFlow ? "Existing Password" : "Password"}
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              type={showPassword ? "text" : "password"}
              required
              minLength={isLinkFlow || mode === "login" ? 1 : 6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === "register" ? "6+ characters" : "Your password"}
              className="min-h-11 w-full rounded-(--radius-control) border border-line bg-canvas pl-10 pr-11 text-sm text-ink placeholder:text-ink-muted/60 outline-none focus:border-accent"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-ink-muted hover:text-ink"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
        </label>

        <button
          type="submit"
          disabled={isPending}
          className="min-h-11 w-full rounded-(--radius-control) bg-accent text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-60"
        >
          {isPending
            ? "Please wait..."
            : isLinkFlow
              ? "Verify Password & Link Google"
              : mode === "register"
                ? "Create Account"
                : "Sign In"}
        </button>
      </form>

      {!isLinkFlow && (
        <>
          <div className="my-5 flex items-center gap-3 text-xs text-ink-muted">
            <div className="h-px flex-1 bg-line" />
            <span>or</span>
            <div className="h-px flex-1 bg-line" />
          </div>

          <a
            href="/api/auth/google"
            className="flex min-h-11 w-full items-center justify-center gap-2.5 rounded-(--radius-control) border border-line bg-raised text-sm font-medium text-ink hover:bg-card"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.3 14.7 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
              />
            </svg>
            Continue with Google
          </a>
        </>
      )}

      <div className="mt-6 text-center">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Guest Mode
        </Link>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
      <Suspense
        fallback={
          <div className="w-full max-w-md rounded-(--radius-card) border border-line bg-card p-8 text-center text-sm text-ink-muted">
            Loading sign in...
          </div>
        }
      >
        <LoginForm />
      </Suspense>
    </main>
  );
}