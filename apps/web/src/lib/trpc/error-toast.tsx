"use client";

import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@fairhour/ui";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { errorMessageKey } from "./error-messages";

function ErrorToast({ error }: { readonly error: unknown }) {
  const t = useTranslations("errors");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(true);
  }, [error]);

  return (
    <Toast open={open} onOpenChange={setOpen} variant="danger">
      <div className="grid gap-1">
        <ToastTitle>{t("title")}</ToastTitle>
        <ToastDescription>{t(errorMessageKey(error))}</ToastDescription>
      </div>
      <ToastClose label={t("close")} />
    </Toast>
  );
}

/**
 * Show one localized toast per caught tRPC error. The raw error message is never rendered: only
 * the translation chosen from the tRPC code reaches the user, so server details cannot leak.
 */
export function TrpcErrorToasts({ errors }: { readonly errors: readonly unknown[] }) {
  const visible = errors.filter((error) => error !== null && error !== undefined);

  if (visible.length === 0) return null;

  return (
    <ToastProvider swipeDirection="right">
      {visible.map((error, index) => (
        <ErrorToast key={index} error={error} />
      ))}
      <ToastViewport />
    </ToastProvider>
  );
}
