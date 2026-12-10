"use client";

import { ArrowLeft, ArrowRight, Check, Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { GoogleSignIn } from "@/components/GoogleSignIn";
import { errorMessage } from "@/lib/api";
import { fieldErrors, loginSchema, registerSchema } from "@/lib/validation";
import { useAuth } from "@/store/auth";
import { Logo } from "./logo";
import { Alert, Button, Field, Input } from "./ui";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const signup = mode === "signup";
  const router = useRouter();
  const params = useSearchParams();
  const { login, register } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");

  const next = params.get("next");
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/projects";
  const query = next ? `?next=${encodeURIComponent(next)}` : "";

  const done = useCallback(
    (welcome: string) => {
      toast.success(welcome);
      router.replace(safeNext);
    },
    [router, safeNext],
  );
  const onGoogleDone = useCallback(() => done("Welcome to Unfold"), [done]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    const parsed = (signup ? registerSchema : loginSchema).safeParse(data);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setBusy(true);
    try {
      if (signup) await register(data.name.trim(), data.email, data.password);
      else await login(data.email, data.password);
      done(signup ? "Your studio is ready" : "Welcome back");
    } catch (err) {
      setFormError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-24">
      <div className="absolute inset-0 grid-paper opacity-30 [mask-image:radial-gradient(circle_at_center,black,transparent_72%)]" />
      <Link
        href="/"
        className="absolute left-5 top-5 flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground sm:left-8 sm:top-7"
      >
        <ArrowLeft className="size-4" />
        Back home
      </Link>
      <div className="relative w-full max-w-[440px]">
        <div className="mb-8 text-center">
          <Link href="/" className="inline-flex" aria-label="Unfold home">
            <Logo />
          </Link>
        </div>
        <section className="panel p-6 shadow-float sm:p-8">
          <div className="mb-7">
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-primary">{signup ? "Your studio awaits" : "Welcome back"}</p>
            <h1 className="text-3xl font-semibold tracking-[-0.04em]">{signup ? "Create your account" : "Log in to Unfold"}</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {signup ? "Turn your first plan into a place you can explore." : "Continue shaping spaces your clients can step into."}
            </p>
          </div>
          <form onSubmit={submit} noValidate className="space-y-4">
            {signup && (
              <Field label="Name" error={errors.name}>
                <Input name="name" autoComplete="name" placeholder="Your full name" maxLength={120} aria-invalid={!!errors.name} />
              </Field>
            )}
            <Field label="Email" error={errors.email}>
              <Input name="email" type="email" autoComplete="email" placeholder="you@studio.com" aria-invalid={!!errors.email} />
            </Field>
            <Field label="Password" hint={signup ? "At least 8 characters, mixing letters with numbers or symbols." : undefined} error={errors.password}>
              <div className="relative">
                <Input
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={signup ? "new-password" : "current-password"}
                  placeholder="••••••••"
                  className="pr-11"
                  maxLength={128}
                  aria-invalid={!!errors.password}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-1 top-1 flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </Field>
            {formError && <Alert>{formError}</Alert>}
            <Button type="submit" size="lg" loading={busy} className="w-full">
              {signup ? "Create account" : "Log in"}
              {!busy && <ArrowRight className="size-4" />}
            </Button>
          </form>
          <GoogleSignIn onDone={onGoogleDone} onError={setFormError} />
          <p className="mt-7 text-center text-sm text-muted-foreground">
            {signup ? "Already have an account?" : "New to Unfold?"}{" "}
            <Link href={`${signup ? "/login" : "/signup"}${query}`} className="font-semibold text-primary hover:underline">
              {signup ? "Log in" : "Create an account"}
            </Link>
          </p>
        </section>
        <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
          <Check className="size-3.5 text-success" />
          Your drawings stay private to your account.
        </p>
      </div>
    </main>
  );
}
