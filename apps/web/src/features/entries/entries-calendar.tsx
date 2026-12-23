"use client";

import { Button } from "@fairhour/ui";
import { epochSeconds } from "@fairhour/core";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import {
  DAY_HEIGHT,
  HOUR_HEIGHT,
  MINUTES_PER_DAY,
  SNAP_MINUTES,
  buildCalendarSegments,
  minutesFromPointer,
  resizeMinutes,
  type CalendarSegment,
} from "./calendar";
import type { OverlapSummary } from "./overlaps";
import { formatDayHeading, formatShortDate, weekDates, zonedDateTimeToInstant } from "./time";
import type { EntryDto } from "./types";

export interface EntriesCalendarProps {
  readonly weekStart: string;
  readonly entries: readonly EntryDto[];
  readonly timeZone: string;
  readonly now: string;
  readonly overlaps: OverlapSummary;
  readonly onCreateRange: (start: string, end: string) => void;
  readonly onEdit: (entry: EntryDto) => void;
  readonly onResize: (entry: EntryDto, start: string, end: string) => Promise<boolean>;
  readonly pending?: boolean;
}

interface CreateDraft {
  readonly date: string;
  readonly startMinutes: number;
  readonly endMinutes: number;
}

interface ResizeDraft {
  readonly key: string;
  readonly startMinutes: number;
  readonly endMinutes: number;
}

type DragState =
  | {
      readonly kind: "create";
      readonly date: string;
      readonly anchorMinutes: number;
      currentMinutes: number;
    }
  | {
      readonly kind: "resize";
      readonly segment: CalendarSegment;
      readonly edge: "start" | "end";
      startMinutes: number;
      endMinutes: number;
    };

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function formatMinutes(minutes: number): string {
  const clamped = Math.min(Math.max(minutes, 0), MINUTES_PER_DAY);
  const hours = Math.floor(clamped / 60);
  const mins = clamped % 60;
  return `${pad(hours)}:${pad(mins)}`;
}

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

/**
 * Week calendar with drag-to-create, drag-to-resize and keyboard controls: day add buttons, entry
 * buttons that open the editor, and focusable resize handles adjusted with the arrow keys.
 */
export function EntriesCalendar({
  weekStart,
  entries,
  timeZone,
  now,
  overlaps,
  onCreateRange,
  onEdit,
  onResize,
  pending = false,
}: EntriesCalendarProps) {
  const t = useTranslations("entries");
  const locale = useLocale();
  const dates = useMemo(() => weekDates(weekStart), [weekStart]);
  const segments = useMemo(
    () => buildCalendarSegments(entries, dates, timeZone, now),
    [entries, dates, timeZone, now],
  );
  const columnRefs = useRef(new Map<string, HTMLDivElement>());
  const dragRef = useRef<DragState | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [createDraft, setCreateDraft] = useState<CreateDraft | null>(null);
  const [resizeDraft, setResizeDraft] = useState<ResizeDraft | null>(null);

  function columnRect(date: string): DOMRect | null {
    const element = columnRefs.current.get(date);
    if (element === undefined) return null;
    return element.getBoundingClientRect();
  }

  function clearDrag(): void {
    dragRef.current = null;
    setDragActive(false);
    setCreateDraft(null);
    setResizeDraft(null);
  }

  useEffect(() => {
    if (!dragActive) return;

    function handleMove(event: globalThis.PointerEvent): void {
      const drag = dragRef.current;
      if (drag === null) return;
      const rect = columnRect(drag.kind === "create" ? drag.date : drag.segment.date);
      if (rect === null) return;
      const minutes = minutesFromPointer(event.clientY - rect.top, rect.height);

      if (drag.kind === "create") {
        drag.currentMinutes = minutes;
        setCreateDraft({
          date: drag.date,
          startMinutes: Math.min(drag.anchorMinutes, minutes),
          endMinutes: Math.max(drag.anchorMinutes, minutes),
        });
        return;
      }

      const baseStart = drag.segment.startMinutes;
      const baseEnd = drag.segment.endMinutes;
      if (drag.edge === "start") {
        const nextStart = Math.max(0, Math.min(minutes, baseEnd - SNAP_MINUTES));
        drag.startMinutes = nextStart;
        drag.endMinutes = baseEnd;
        setResizeDraft({ key: drag.segment.key, startMinutes: nextStart, endMinutes: baseEnd });
      } else {
        const nextEnd = Math.min(MINUTES_PER_DAY, Math.max(minutes, baseStart + SNAP_MINUTES));
        drag.startMinutes = baseStart;
        drag.endMinutes = nextEnd;
        setResizeDraft({ key: drag.segment.key, startMinutes: baseStart, endMinutes: nextEnd });
      }
    }

    function handleUp(): void {
      const drag = dragRef.current;
      if (drag === null) {
        clearDrag();
        return;
      }
      if (drag.kind === "create") {
        let start = Math.min(drag.anchorMinutes, drag.currentMinutes);
        let end = Math.max(drag.anchorMinutes, drag.currentMinutes);
        if (end - start < SNAP_MINUTES) {
          start = drag.anchorMinutes;
          end = start + 60 <= MINUTES_PER_DAY ? start + 60 : MINUTES_PER_DAY;
          if (end - start < SNAP_MINUTES) start = end - 60;
        }
        const startInstant = zonedDateTimeToInstant(drag.date, start, timeZone);
        const endInstant = zonedDateTimeToInstant(drag.date, end, timeZone);
        clearDrag();
        onCreateRange(startInstant, endInstant);
        return;
      }

      const { segment, edge } = drag;
      const start = drag.startMinutes;
      const end = drag.endMinutes;
      if (end <= start) {
        clearDrag();
        return;
      }
      const nextStart =
        edge === "start"
          ? zonedDateTimeToInstant(segment.date, start, timeZone)
          : segment.entry.startedAt;
      const nextEnd =
        edge === "end"
          ? zonedDateTimeToInstant(segment.date, end, timeZone)
          : (segment.entry.endedAt ?? now);
      clearDrag();
      if (epochSeconds(nextEnd) <= epochSeconds(nextStart)) return;
      if (nextStart === segment.entry.startedAt && nextEnd === (segment.entry.endedAt ?? now)) {
        return;
      }
      void onResize(segment.entry, nextStart, nextEnd);
    }

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
  }, [dragActive, now, onCreateRange, onResize, timeZone]);

  function startCreate(event: PointerEvent<HTMLDivElement>, date: string): void {
    if (event.button !== 0 || pending) return;
    const rect = columnRect(date);
    if (rect === null) return;
    const minutes = minutesFromPointer(event.clientY - rect.top, rect.height);
    dragRef.current = {
      kind: "create",
      date,
      anchorMinutes: minutes,
      currentMinutes: minutes,
    };
    setCreateDraft({ date, startMinutes: minutes, endMinutes: minutes });
    setDragActive(true);
  }

  function startResizeDrag(
    event: PointerEvent<HTMLButtonElement>,
    segment: CalendarSegment,
    edge: "start" | "end",
  ): void {
    event.preventDefault();
    event.stopPropagation();
    if (pending) return;
    const rect = columnRect(segment.date);
    if (rect === null) return;
    const minutes = minutesFromPointer(event.clientY - rect.top, rect.height);
    dragRef.current = {
      kind: "resize",
      segment,
      edge,
      startMinutes: segment.startMinutes,
      endMinutes: segment.endMinutes,
    };
    if (edge === "start") {
      dragRef.current.startMinutes = Math.max(
        0,
        Math.min(minutes, segment.endMinutes - SNAP_MINUTES),
      );
    } else {
      dragRef.current.endMinutes = Math.min(
        MINUTES_PER_DAY,
        Math.max(minutes, segment.startMinutes + SNAP_MINUTES),
      );
    }
    setResizeDraft({
      key: segment.key,
      startMinutes: dragRef.current.startMinutes,
      endMinutes: dragRef.current.endMinutes,
    });
    setDragActive(true);
  }

  function resizeWithKeyboard(
    event: KeyboardEvent<HTMLButtonElement>,
    segment: CalendarSegment,
    edge: "start" | "end",
  ): void {
    const delta =
      event.key === "ArrowUp" ? -SNAP_MINUTES : event.key === "ArrowDown" ? SNAP_MINUTES : 0;
    if (delta === 0) return;
    event.preventDefault();
    if (pending) return;
    const next = resizeMinutes(segment.startMinutes, segment.endMinutes, edge, delta);
    if (next === null) return;
    if (next.startMinutes === segment.startMinutes && next.endMinutes === segment.endMinutes) {
      return;
    }
    const nextStart =
      edge === "start"
        ? zonedDateTimeToInstant(segment.date, next.startMinutes, timeZone)
        : segment.entry.startedAt;
    const nextEnd =
      edge === "end"
        ? zonedDateTimeToInstant(segment.date, next.endMinutes, timeZone)
        : (segment.entry.endedAt ?? now);
    if (epochSeconds(nextEnd) <= epochSeconds(nextStart)) return;
    void onResize(segment.entry, nextStart, nextEnd);
  }

  function createAtDefault(date: string): void {
    const start = zonedDateTimeToInstant(date, 9 * 60, timeZone);
    const end = zonedDateTimeToInstant(date, 10 * 60, timeZone);
    onCreateRange(start, end);
  }

  return (
    <div className="space-y-2">
      <p id="entries-calendar-hint" className="text-xs text-muted-foreground">
        {t("calendar.createHint")}
      </p>
      <div className="overflow-x-auto">
        <div className="min-w-[720px]">
          <div className="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))] border-b border-border">
            <div />
            {dates.map((date) => {
              const heading = formatDayHeading(date, locale);
              return (
                <div key={date} className="space-y-1 p-2 text-center">
                  <h3 className="truncate text-xs font-semibold">
                    {formatShortDate(date, locale)}
                  </h3>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-xs"
                    aria-label={t("calendar.addOn", { date: heading })}
                    disabled={pending}
                    onClick={() => {
                      createAtDefault(date);
                    }}
                  >
                    +
                  </Button>
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))]">
            <div className="relative" style={{ height: DAY_HEIGHT }}>
              {HOURS.map((hour) => (
                <span
                  key={hour}
                  className="absolute right-2 -translate-y-1/2 text-[10px] tabular-nums text-muted-foreground"
                  style={{ top: hour * HOUR_HEIGHT }}
                >
                  {pad(hour)}:00
                </span>
              ))}
            </div>
            {dates.map((date) => {
              const daySegments = segments.filter((segment) => segment.date === date);
              const draft = createDraft !== null && createDraft.date === date ? createDraft : null;
              const heading = formatDayHeading(date, locale);
              return (
                <div
                  key={date}
                  ref={(element) => {
                    if (element === null) columnRefs.current.delete(date);
                    else columnRefs.current.set(date, element);
                  }}
                  role="group"
                  aria-label={t("calendar.dayColumn", { date: heading })}
                  className="relative border-l border-border touch-none select-none"
                  style={{ height: DAY_HEIGHT }}
                  onPointerDown={(event) => {
                    startCreate(event, date);
                  }}
                >
                  {HOURS.map((hour) => (
                    <div
                      key={hour}
                      aria-hidden
                      className="pointer-events-none absolute inset-x-0 border-t border-border/50"
                      style={{ top: hour * HOUR_HEIGHT }}
                    />
                  ))}
                  {daySegments.map((segment) => {
                    const overlapping = overlaps.ids.has(segment.entry.id);
                    const currentDraft =
                      resizeDraft !== null && resizeDraft.key === segment.key ? resizeDraft : null;
                    const start = currentDraft?.startMinutes ?? segment.startMinutes;
                    const end = currentDraft?.endMinutes ?? segment.endMinutes;
                    const description =
                      segment.entry.description === ""
                        ? t("calendar.untitled")
                        : segment.entry.description;
                    const height = Math.max(end - start, 15);
                    const canResize = segment.entry.endedAt !== null && !pending;
                    return (
                      <div
                        key={segment.key}
                        data-entry-id={segment.entry.id}
                        data-date={segment.date}
                        className={`absolute inset-x-1 overflow-visible rounded-md border text-xs shadow-sm ${
                          overlapping
                            ? "border-danger bg-danger-subtle"
                            : "border-primary bg-primary/10"
                        }`}
                        style={{ top: start, height }}
                        onPointerDown={(event) => {
                          event.stopPropagation();
                        }}
                      >
                        <button
                          type="button"
                          className="block h-full w-full overflow-hidden rounded-md px-1.5 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          aria-label={t("calendar.entryLabel", {
                            description,
                            start: formatMinutes(start),
                            end: formatMinutes(end),
                          })}
                          aria-describedby="entries-calendar-hint"
                          onClick={() => {
                            onEdit(segment.entry);
                          }}
                        >
                          <span className="block truncate font-medium">{description}</span>
                          <span className="block truncate text-[10px] tabular-nums text-muted-foreground">
                            {t("timeRange", {
                              start: formatMinutes(start),
                              end: formatMinutes(end),
                            })}
                          </span>
                        </button>
                        {canResize && segment.isStart ? (
                          <button
                            type="button"
                            aria-label={t("calendar.resizeStart", { description })}
                            className={`absolute inset-x-0 top-0 h-2 cursor-ns-resize rounded-t-md opacity-60 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                              overlapping ? "bg-danger" : "bg-primary"
                            }`}
                            onPointerDown={(event) => {
                              startResizeDrag(event, segment, "start");
                            }}
                            onKeyDown={(event) => {
                              resizeWithKeyboard(event, segment, "start");
                            }}
                          />
                        ) : null}
                        {canResize && segment.isEnd ? (
                          <button
                            type="button"
                            aria-label={t("calendar.resizeEnd", { description })}
                            className={`absolute inset-x-0 bottom-0 h-2 cursor-ns-resize rounded-b-md opacity-60 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                              overlapping ? "bg-danger" : "bg-primary"
                            }`}
                            onPointerDown={(event) => {
                              startResizeDrag(event, segment, "end");
                            }}
                            onKeyDown={(event) => {
                              resizeWithKeyboard(event, segment, "end");
                            }}
                          />
                        ) : null}
                      </div>
                    );
                  })}
                  {draft === null ? null : (
                    <div
                      aria-hidden
                      className="pointer-events-none absolute inset-x-1 rounded-md border border-dashed border-primary bg-primary/20"
                      style={{
                        top: draft.startMinutes,
                        height: Math.max(draft.endMinutes - draft.startMinutes, 15),
                      }}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
