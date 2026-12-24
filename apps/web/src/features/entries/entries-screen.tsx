"use client";

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@fairhour/ui";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTimeZone, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";

import { EntriesCalendar } from "./entries-calendar";
import { EntriesList } from "./entries-list";
import { EntryForm } from "./entry-form";
import { computeOverlaps } from "./overlaps";
import {
  addDays,
  formatDayHeading,
  localDateOfInstant,
  startOfWeek,
  weekDates,
  zonedDateTimeToInstant,
} from "./time";
import type { EntryBulkUpdatePayload, EntryDto, EntryUpdatePayload } from "./types";
import { mergeUndoPlan, splitUndoIds } from "./undo";
import { EntriesUndoNotice } from "./undo-notice";
import type { EntryFormPayload } from "./validation";
import { CardListSkeleton } from "@/components/loading-skeletons";
import { useTRPC } from "../../lib/trpc/client";
import { TrpcErrorToasts } from "../../lib/trpc/error-toast";

type EntriesView = "list" | "calendar";

type DialogState =
  | { readonly mode: "create"; readonly start: string; readonly end: string }
  | { readonly mode: "edit"; readonly entry: EntryDto };

type UndoState =
  | {
      readonly kind: "split";
      readonly entries: readonly [EntryDto, EntryDto];
    }
  | {
      readonly kind: "merge";
      readonly mergedId: string;
      readonly originals: readonly EntryDto[];
    };

/** The time entries page: day-grouped list, week calendar, inline edit, split/merge undo and bulk actions. */
export function EntriesScreen() {
  const t = useTranslations("entries");
  const locale = useLocale();
  const timeZone = useTimeZone() ?? "UTC";
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const [now, setNow] = useState(() => new Date().toISOString());
  const [weekStart, setWeekStart] = useState(() =>
    startOfWeek(localDateOfInstant(new Date().toISOString(), timeZone)),
  );
  const [hydrated, setHydrated] = useState(false);
  const [view, setView] = useState<EntriesView>("list");
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [undo, setUndo] = useState<UndoState | null>(null);
  const [undoPending, setUndoPending] = useState(false);

  useEffect(() => {
    setHydrated(true);
    const interval = setInterval(() => {
      setNow(new Date().toISOString());
    }, 30_000);
    return () => {
      clearInterval(interval);
    };
  }, []);

  const days = useMemo(() => weekDates(weekStart), [weekStart]);
  const today = localDateOfInstant(now, timeZone);

  const entriesQuery = useInfiniteQuery(
    trpc.entries.list.infiniteQueryOptions(
      {
        from: addDays(weekStart, -1),
        to: addDays(weekStart, 6),
        limit: 200,
      },
      { getNextPageParam: (lastPage) => lastPage.nextCursor },
    ),
  );
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = entriesQuery;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

  const projectsQuery = useQuery(
    trpc.projects.list.queryOptions({ limit: 200, includeArchived: true }),
  );
  const tasksQuery = useQuery(trpc.tasks.list.queryOptions({ limit: 200, includeArchived: true }));
  const tagsQuery = useQuery(trpc.tags.list.queryOptions({ limit: 200, includeArchived: true }));

  const entries = useMemo(
    () => entriesQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [entriesQuery.data],
  );
  const projects = projectsQuery.data?.items ?? [];
  const tasks = tasksQuery.data?.items ?? [];
  const tags = tagsQuery.data?.items ?? [];
  const overlaps = useMemo(() => computeOverlaps(entries, now), [entries, now]);

  const createMutation = useMutation(trpc.entries.create.mutationOptions());
  const updateMutation = useMutation(trpc.entries.update.mutationOptions());
  const deleteMutation = useMutation(trpc.entries.delete.mutationOptions());
  const splitMutation = useMutation(trpc.entries.split.mutationOptions());
  const mergeMutation = useMutation(trpc.entries.merge.mutationOptions());
  const bulkUpdateMutation = useMutation(trpc.entries.bulkUpdate.mutationOptions());

  async function invalidateEntries(): Promise<void> {
    await queryClient.invalidateQueries({ queryKey: trpc.entries.pathKey() });
  }

  async function createEntry(payload: EntryFormPayload): Promise<boolean> {
    try {
      await createMutation.mutateAsync({
        projectId: payload.projectId,
        taskId: payload.taskId,
        description: payload.description,
        startedAt: payload.startedAt,
        endedAt: payload.endedAt,
        billable: payload.billable,
        tagIds: [...payload.tagIds],
      });
      setUndo(null);
      await invalidateEntries();
      return true;
    } catch {
      return false;
    }
  }

  async function updateEntry(input: EntryUpdatePayload): Promise<boolean> {
    try {
      const payload: EntryUpdatePayload =
        input.tagIds === undefined ? input : { ...input, tagIds: [...input.tagIds] };
      await updateMutation.mutateAsync(payload);
      setUndo(null);
      await invalidateEntries();
      return true;
    } catch {
      return false;
    }
  }

  async function resizeEntry(
    entry: EntryDto,
    startedAt: string,
    endedAt: string,
  ): Promise<boolean> {
    try {
      await updateMutation.mutateAsync({ id: entry.id, startedAt, endedAt });
      await invalidateEntries();
      return true;
    } catch {
      return false;
    }
  }

  async function deleteEntry(id: string): Promise<boolean> {
    try {
      await deleteMutation.mutateAsync({ id });
      setUndo(null);
      await invalidateEntries();
      return true;
    } catch {
      return false;
    }
  }

  async function deleteSelected(ids: readonly string[]): Promise<boolean> {
    try {
      for (const id of ids) {
        await deleteMutation.mutateAsync({ id });
      }
      setUndo(null);
      await invalidateEntries();
      return true;
    } catch {
      await invalidateEntries();
      return false;
    }
  }

  async function splitEntry(id: string, at: string): Promise<boolean> {
    try {
      const result = await splitMutation.mutateAsync({ id, at });
      setUndo({
        kind: "split",
        entries: [result.entries[0], result.entries[1]],
      });
      await invalidateEntries();
      return true;
    } catch {
      return false;
    }
  }

  async function mergeEntries(ids: readonly string[]): Promise<boolean> {
    const originals = entries.filter((entry) => ids.includes(entry.id));
    try {
      const result = await mergeMutation.mutateAsync({ ids: [...ids] });
      setUndo({ kind: "merge", mergedId: result.entry.id, originals });
      await invalidateEntries();
      return true;
    } catch {
      return false;
    }
  }

  async function bulkUpdate(
    ids: readonly string[],
    patch: Omit<EntryBulkUpdatePayload, "ids">,
  ): Promise<boolean> {
    try {
      await bulkUpdateMutation.mutateAsync({ ids: [...ids], ...patch });
      setUndo(null);
      await invalidateEntries();
      return true;
    } catch {
      return false;
    }
  }

  async function undoAction(): Promise<void> {
    if (undo === null || undoPending) return;
    setUndoPending(true);
    try {
      if (undo.kind === "split") {
        const [firstId, secondId] = splitUndoIds(undo.entries);
        await mergeMutation.mutateAsync({ ids: [firstId, secondId] });
      } else {
        const plan = mergeUndoPlan(undo);
        if (plan !== null) {
          await updateMutation.mutateAsync(plan.update);
          for (const payload of plan.create) {
            await createMutation.mutateAsync(payload);
          }
        }
      }
      setUndo(null);
      await invalidateEntries();
    } catch {
      await invalidateEntries();
    } finally {
      setUndoPending(false);
    }
  }

  function goToWeek(nextWeekStart: string): void {
    setWeekStart(nextWeekStart);
    setSelectedIds(new Set());
    setUndo(null);
  }

  function openNewEntry(): void {
    const date = days.includes(today) ? today : weekStart;
    setDialog({
      mode: "create",
      start: zonedDateTimeToInstant(date, 9 * 60, timeZone),
      end: zonedDateTimeToInstant(date, 10 * 60, timeZone),
    });
  }

  async function submitDialog(payload: EntryFormPayload): Promise<void> {
    if (dialog === null) return;
    if (dialog.mode === "create") {
      const ok = await createEntry(payload);
      if (ok) setDialog(null);
    } else {
      const ok = await updateEntry({
        id: dialog.entry.id,
        ...payload,
        tagIds: [...payload.tagIds],
      });
      if (ok) setDialog(null);
    }
  }

  const pending =
    createMutation.isPending ||
    updateMutation.isPending ||
    deleteMutation.isPending ||
    splitMutation.isPending ||
    mergeMutation.isPending ||
    bulkUpdateMutation.isPending ||
    undoPending;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("description")}</p>
        </div>
        <Button
          type="button"
          onClick={() => {
            openNewEntry();
          }}
        >
          {t("newEntry")}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-label={t("navigation.previous")}
          onClick={() => {
            goToWeek(addDays(weekStart, -7));
          }}
        >
          ‹
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            goToWeek(startOfWeek(today));
          }}
        >
          {t("navigation.today")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-label={t("navigation.next")}
          onClick={() => {
            goToWeek(addDays(weekStart, 7));
          }}
        >
          ›
        </Button>
        {hydrated ? (
          <h2 className="text-sm font-medium">
            {t("range", {
              from: formatDayHeading(weekStart, locale),
              to: formatDayHeading(addDays(weekStart, 6), locale),
            })}
          </h2>
        ) : null}
      </div>

      {overlaps.pairs.length === 0 ? null : (
        <div
          role="status"
          className="space-y-1 rounded-md border border-danger bg-danger-subtle p-3 text-sm text-danger-subtle-foreground"
        >
          <p className="font-medium">{t("overlaps.summary", { count: overlaps.pairs.length })}</p>
          <p>{t("overlaps.description")}</p>
        </div>
      )}

      {entriesQuery.isLoading ? (
        <CardListSkeleton label={t("loading")} rows={3} />
      ) : (
        <Tabs
          value={view}
          onValueChange={(value) => {
            setView(value === "calendar" ? "calendar" : "list");
          }}
        >
          <TabsList>
            <TabsTrigger value="list">{t("views.list")}</TabsTrigger>
            <TabsTrigger value="calendar">{t("views.calendar")}</TabsTrigger>
          </TabsList>
          <TabsContent value="list">
            <EntriesList
              entries={entries}
              days={days}
              timeZone={timeZone}
              locale={locale}
              now={now}
              projects={projects}
              tasks={tasks}
              tags={tags}
              overlaps={overlaps}
              selectedIds={selectedIds}
              onSelectionChange={setSelectedIds}
              onUpdate={updateEntry}
              onSplit={splitEntry}
              onDelete={deleteEntry}
              onBulkUpdate={bulkUpdate}
              onMerge={mergeEntries}
              onDeleteSelected={deleteSelected}
              pending={pending}
            />
          </TabsContent>
          <TabsContent value="calendar">
            <EntriesCalendar
              weekStart={weekStart}
              entries={entries}
              timeZone={timeZone}
              now={now}
              overlaps={overlaps}
              onCreateRange={(start, end) => {
                setDialog({ mode: "create", start, end });
              }}
              onEdit={(entry) => {
                setDialog({ mode: "edit", entry });
              }}
              onResize={resizeEntry}
              pending={pending}
            />
          </TabsContent>
        </Tabs>
      )}

      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
      >
        {dialog === null ? null : (
          <DialogContent closeLabel={t("close")}>
            <DialogHeader>
              <DialogTitle>
                {dialog.mode === "create" ? t("createTitle") : t("editTitle")}
              </DialogTitle>
              <DialogDescription>
                {dialog.mode === "create" ? t("createDescription") : t("editDescription")}
              </DialogDescription>
            </DialogHeader>
            <EntryForm
              key={dialog.mode === "create" ? `create-${dialog.start}` : dialog.entry.id}
              {...(dialog.mode === "edit" ? { initial: dialog.entry } : {})}
              {...(dialog.mode === "create"
                ? { defaultStart: dialog.start, defaultEnd: dialog.end }
                : {})}
              projects={projects}
              tasks={tasks}
              tags={tags}
              timeZone={timeZone}
              submitting={createMutation.isPending || updateMutation.isPending}
              submitLabel={dialog.mode === "create" ? t("actions.create") : t("actions.save")}
              onSubmit={(payload) => {
                void submitDialog(payload);
              }}
              onCancel={() => {
                setDialog(null);
              }}
            />
          </DialogContent>
        )}
      </Dialog>

      {undo === null ? null : (
        <EntriesUndoNotice
          message={t(undo.kind === "split" ? "split.message" : "merge.message")}
          actionLabel={t("undo.action")}
          dismissLabel={t("undo.dismiss")}
          pending={undoPending}
          onAction={() => {
            void undoAction();
          }}
          onDismiss={() => {
            setUndo(null);
          }}
        />
      )}

      <TrpcErrorToasts
        errors={[
          entriesQuery.error,
          projectsQuery.error,
          tasksQuery.error,
          tagsQuery.error,
          createMutation.error,
          updateMutation.error,
          deleteMutation.error,
          splitMutation.error,
          mergeMutation.error,
          bulkUpdateMutation.error,
        ]}
      />
    </div>
  );
}
