"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, LogIn } from "lucide-react";
import { Card } from "@/components/Card";
import { FormInput } from "@/components/FormInput";
import { useAuth } from "@/hooks/useAuth";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginPage() {
  const router = useRouter();
  const { user, login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      router.replace("/dashboard");
    }
  }, [user, router]);

  const validate = () => {
    const errs: { email?: string; password?: string } = {};
    if (!email.trim()) {
      errs.email = "Email address is required.";
    } else if (!EMAIL_RE.test(email.trim())) {
      errs.email = "Enter a valid email address.";
    }
    if (!password) {
      errs.password = "Password is required.";
    } else if (password.length < 8) {
      errs.password = "Password must be at least 8 characters.";
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!validate()) return;

    setSubmitting(true);
    try {
      const loggedIn = await login(email, password);
      router.push(loggedIn.role === "admin" ? "/admin" : "/dashboard");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Unable to sign in.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md py-6">
      <Card
        title="Sign In to FinAgent Studio"
        subtitle="Authenticate with OAuth2 JWT to access live inference, history CRUD, and metrics."
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-3.5 py-2.5 text-xs font-medium text-rose-200">
              {formError}
            </div>
          )}

          <FormInput
            label="Email Address"
            type="email"
            autoComplete="email"
            placeholder="demo@finagent.local"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldErrors.email}
          />

          <FormInput
            label="Password"
            type="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password}
          />

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <LogIn className="h-4 w-4" />
            )}
            {submitting ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <div className="mt-5 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 text-xs text-slate-400 space-y-2">
          <p className="font-semibold text-slate-300">Demo Credentials (Quick Fill)</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setEmail("demo@finagent.local");
                setPassword("Demo@12345");
                setFieldErrors({});
              }}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-left text-slate-300 transition hover:border-emerald-500/50 hover:text-white"
            >
              User: <span className="font-mono text-emerald-300">demo@finagent.local</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEmail("admin@finagent.local");
                setPassword("Admin@12345");
                setFieldErrors({});
              }}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-left text-slate-300 transition hover:border-amber-500/50 hover:text-white"
            >
              Admin: <span className="font-mono text-amber-300">admin@finagent.local</span>
            </button>
          </div>
        </div>

        <p className="mt-4 text-center text-xs text-slate-400">
          Don&apos;t have an account?{" "}
          <Link href="/register" className="font-semibold text-emerald-400 hover:text-emerald-300">
            Create one
          </Link>
        </p>
      </Card>
    </div>
  );
}
