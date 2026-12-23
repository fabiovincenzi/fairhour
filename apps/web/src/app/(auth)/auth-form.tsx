"use client";

import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  FormField,
  Input,
} from "@fairhour/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, type SyntheticEvent } from "react";

import { authClient } from "@/lib/auth/client";
import { signInPath } from "@/lib/auth/paths";
import type { OAuthProvider } from "@/lib/auth/server";

export interface AuthFormProps {
  readonly mode: "sign-in" | "sign-up";
  /** OAuth providers with credentials configured; their buttons are shown. */
  readonly providers: readonly OAuthProvider[];
  /** Where to land after signing in (already validated by `safeCallbackPath`). */
  readonly callbackPath: string;
  /** A previous sign-in attempt failed (an invalid or expired link, a failed OAuth callback). */
  readonly failed: boolean;
}

function textField(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

const providerLabel = { google: "continueWithGoogle", github: "continueWithGithub" } as const;

/** Magic-link sign-in or sign-up, plus the configured OAuth providers. */
export function AuthForm({ mode, providers, callbackPath, failed }: AuthFormProps) {
  const t = useTranslations("auth");
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<"sendFailed" | "signInFailed" | "passkeyFailed" | null>(
    failed ? "signInFailed" : null,
  );

  async function handleSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = textField(form, "email");
    const name = textField(form, "name");
    setPending(true);
    setError(null);
    const result = await authClient.signIn.magicLink({
      email,
      ...(mode === "sign-up" && name !== "" ? { name } : {}),
      callbackURL: callbackPath,
      newUserCallbackURL: callbackPath,
      errorCallbackURL: signInPath,
    });
    if (result.error) {
      setPending(false);
      setError("sendFailed");
      return;
    }
    router.push(`/check-email?email=${encodeURIComponent(email)}`);
  }

  async function handlePasskey() {
    setPending(true);
    setError(null);
    const result = await authClient.signIn.passkey();
    if (result.error) {
      setPending(false);
      const cancelled = "code" in result.error && result.error.code === "AUTH_CANCELLED";
      setError(cancelled ? null : "passkeyFailed");
      return;
    }
    router.push(callbackPath);
    router.refresh();
  }

  async function handleProvider(provider: OAuthProvider) {
    setPending(true);
    setError(null);
    const result = await authClient.signIn.social({
      provider,
      callbackURL: callbackPath,
      errorCallbackURL: signInPath,
    });
    if (result.error) {
      setPending(false);
      setError("signInFailed");
    }
  }

  const other =
    mode === "sign-in"
      ? { prompt: t("noAccount"), label: t("createAccount"), href: "/sign-up" }
      : { prompt: t("haveAccount"), label: t("signInInstead"), href: signInPath };

  return (
    <Card>
      <CardHeader>
        <h1 className="text-xl font-semibold leading-tight">
          {mode === "sign-in" ? t("signInTitle") : t("signUpTitle")}
        </h1>
        <CardDescription>
          {mode === "sign-in" ? t("signInDescription") : t("signUpDescription")}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error !== null ? (
          <p
            role="alert"
            className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {t(error)}
          </p>
        ) : null}

        <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
          {mode === "sign-up" ? (
            <FormField label={t("name")} required>
              <Input name="name" autoComplete="name" required maxLength={120} />
            </FormField>
          ) : null}
          <FormField label={t("email")} required>
            <Input
              name="email"
              type="email"
              autoComplete="email"
              placeholder={t("emailPlaceholder")}
              required
            />
          </FormField>
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? t("sending") : t("sendLink")}
          </Button>
        </form>

        {mode === "sign-in" ? (
          <Button
            type="button"
            variant="outline"
            className="w-full"
            disabled={pending}
            onClick={() => void handlePasskey()}
          >
            {t("signInWithPasskey")}
          </Button>
        ) : null}

        {providers.length > 0 ? (
          <div className="space-y-2">
            <p className="text-center text-xs uppercase text-muted-foreground">{t("or")}</p>
            {providers.map((provider) => (
              <Button
                key={provider}
                type="button"
                variant="outline"
                className="w-full"
                disabled={pending}
                onClick={() => void handleProvider(provider)}
              >
                {t(providerLabel[provider])}
              </Button>
            ))}
          </div>
        ) : null}

        <p className="text-center text-sm text-muted-foreground">
          {other.prompt}{" "}
          <Link
            href={other.href}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            {other.label}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
