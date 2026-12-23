"use client";

import { Badge, Button, DurationText, Input, Skeleton } from "@fairhour/ui";
import { useTranslations } from "next-intl";
import { type SyntheticEvent, useId, useState } from "react";

import { useTimer } from "./use-timer";
import { TrpcErrorToasts } from "../../lib/trpc/error-toast";

/** The timer slot of the app shell: one running timer, start/stop, elapsed time and tab title. */
export function TimerWidget() {
  const t = useTranslations("timer");
  const timer = useTimer();
  const inputId = useId();
  const [description, setDescription] = useState("");

  function submit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    const trimmed = description.trim();
    timer.start(trimmed === "" ? {} : { description: trimmed });
    setDescription("");
  }

  const runningEntry = timer.entry;

  return (
    <section
      aria-label={t("label")}
      className="flex min-h-10 flex-wrap items-center gap-2 sm:gap-3"
    >
      <h2 className="text-sm font-semibold">{t("label")}</h2>

      {runningEntry === null ? (
        timer.isLoading ? (
          <div role="status" className="flex items-center">
            <Skeleton className="h-4 w-24" />
            <span className="sr-only">{t("loading")}</span>
          </div>
        ) : (
          <span className="text-sm text-muted-foreground">{t("idle")}</span>
        )
      ) : (
        <div className="flex min-w-0 items-center gap-2">
          <DurationText
            seconds={timer.elapsedSeconds}
            showSeconds
            className="font-mono text-sm font-semibold tabular-nums"
          />
          {runningEntry.description === "" ? null : (
            <span className="truncate text-sm text-muted-foreground">
              {runningEntry.description}
            </span>
          )}
        </div>
      )}

      {runningEntry === null ? (
        <form onSubmit={submit} className="ml-auto flex flex-1 items-center gap-2 sm:flex-none">
          <label htmlFor={inputId} className="sr-only">
            {t("description")}
          </label>
          <Input
            id={inputId}
            value={description}
            maxLength={1000}
            placeholder={t("descriptionPlaceholder")}
            disabled={timer.isStarting || timer.isLoading}
            onChange={(event) => {
              setDescription(event.target.value);
            }}
            className="h-9 min-w-0 max-w-xs flex-1 sm:w-56 sm:flex-none"
          />
          <Button type="submit" size="sm" disabled={timer.isStarting || timer.isLoading}>
            {timer.isStarting ? t("starting") : t("start")}
          </Button>
        </form>
      ) : (
        <div className="ml-auto flex items-center gap-2">
          <Badge variant="success">{t("running")}</Badge>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            disabled={timer.isStopping || timer.isStarting}
            onClick={() => {
              timer.stop();
            }}
          >
            {timer.isStopping ? t("stopping") : t("stop")}
          </Button>
        </div>
      )}

      <TrpcErrorToasts errors={timer.errors} />
    </section>
  );
}
