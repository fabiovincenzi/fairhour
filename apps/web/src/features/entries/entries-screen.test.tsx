// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "../../../messages/en.json";
import { EntriesScreen } from "./entries-screen";
import { localDateOfInstant, startOfWeek, weekDates } from "./time";
import { makeEntry } from "./test-fixtures";

const mocks = vi.hoisted(() => ({
  list: vi.fn<(input: unknown) => Promise<unknown>>(),
  create: vi.fn<(input: unknown) => Promise<unknown>>(),
  update: vi.fn<(input: unknown) => Promise<unknown>>(),
  remove: vi.fn<(input: unknown) => Promise<unknown>>(),
  split: vi.fn<(input: unknown) => Promise<unknown>>(),
  merge: vi.fn<(input: unknown) => Promise<unknown>>(),
  bulkUpdate: vi.fn<(input: unknown) => Promise<unknown>>(),
}));

vi.mock("../../lib/trpc/client", () => {
  const mutation = (fn: (input: unknown) => Promise<unknown>) => ({
    mutationOptions: (options: Record<string, unknown> = {}) => ({
      mutationFn: (input: unknown) => fn(input),
      ...options,
    }),
  });
  const pageQuery = (key: string, items: readonly unknown[] = []) => ({
    queryOptions: (input: unknown) => ({
      queryKey: [key, input],
      queryFn: () => Promise.resolve({ items, nextCursor: null }),
    }),
  });
  const trpc = {
    entries: {
      pathKey: () => ["entries"],
      list: {
        infiniteQueryOptions: (input: unknown, options: Record<string, unknown> = {}) => ({
          queryKey: ["entries", "list", input],
          queryFn: () => mocks.list(input),
          initialPageParam: undefined,
          ...options,
        }),
      },
      create: mutation(mocks.create),
      update: mutation(mocks.update),
      delete: mutation(mocks.remove),
      split: mutation(mocks.split),
      merge: mutation(mocks.merge),
      bulkUpdate: mutation(mocks.bulkUpdate),
    },
    projects: { list: pageQuery("projects") },
    tasks: { list: pageQuery("tasks") },
    tags: { list: pageQuery("tags") },
  };
  return { useTRPC: () => trpc };
});

const nowDate = new Date().toISOString();
const date = weekDates(startOfWeek(localDateOfInstant(nowDate, "UTC")))[0] ?? "2026-01-05";

function renderScreen(): void {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <QueryClientProvider client={queryClient}>
        <EntriesScreen />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  mocks.list.mockReset();
  mocks.create.mockReset();
  mocks.update.mockReset();
  mocks.remove.mockReset();
  mocks.split.mockReset();
  mocks.merge.mockReset();
  mocks.bulkUpdate.mockReset();
});

afterEach(cleanup);

describe("EntriesScreen", () => {
  it("splits an entry and undoes the split by merging the two parts", async () => {
    const entry = makeEntry({
      id: "a",
      description: "Alpha",
      startedAt: `${date}T09:00:00.000Z`,
      endedAt: `${date}T10:00:00.000Z`,
    });
    const second = makeEntry({
      id: "b",
      description: "Alpha",
      startedAt: `${date}T09:30:00.000Z`,
      endedAt: `${date}T10:00:00.000Z`,
      durationSeconds: "1800",
    });
    mocks.list.mockResolvedValue({ items: [entry], nextCursor: null });
    mocks.split.mockResolvedValue({
      entries: [{ ...entry, endedAt: `${date}T09:30:00.000Z`, durationSeconds: "1800" }, second],
      warnings: [],
    });
    mocks.merge.mockResolvedValue({ entry, warnings: [] });

    renderScreen();
    await screen.findByText("Alpha");
    fireEvent.click(screen.getByRole("button", { name: "Split" }));
    fireEvent.click(screen.getByRole("button", { name: "Split here" }));

    await screen.findByText("Entry split.");
    expect(mocks.split).toHaveBeenCalledWith({
      id: "a",
      at: `${date}T09:30:00.000Z`,
    });

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => {
      expect(mocks.merge).toHaveBeenCalledWith({ ids: ["a", "b"] });
    });
  });

  it("merges selected entries and undoes the merge by restoring the originals", async () => {
    const first = makeEntry({
      id: "a",
      description: "Alpha",
      startedAt: `${date}T09:00:00.000Z`,
      endedAt: `${date}T10:00:00.000Z`,
    });
    const second = makeEntry({
      id: "b",
      description: "Beta",
      startedAt: `${date}T10:00:00.000Z`,
      endedAt: `${date}T11:00:00.000Z`,
    });
    mocks.list.mockResolvedValue({ items: [first, second], nextCursor: null });
    mocks.merge.mockResolvedValue({
      entry: {
        ...first,
        description: "Alpha / Beta",
        endedAt: `${date}T11:00:00.000Z`,
        durationSeconds: "7200",
      },
      warnings: [],
    });
    mocks.update.mockResolvedValue({ entry: first, warnings: [] });
    mocks.create.mockResolvedValue({ entry: second, warnings: [] });

    renderScreen();
    await screen.findByText("Alpha");
    fireEvent.click(screen.getByLabelText("Select Alpha"));
    fireEvent.click(screen.getByLabelText("Select Beta"));
    fireEvent.click(screen.getByRole("button", { name: "Merge selected" }));

    await screen.findByText("Entries merged.");
    expect(mocks.merge).toHaveBeenCalledWith({ ids: ["a", "b"] });

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => {
      expect(mocks.update).toHaveBeenCalledWith(
        expect.objectContaining({
          id: "a",
          description: "Alpha",
          startedAt: `${date}T09:00:00.000Z`,
          endedAt: `${date}T10:00:00.000Z`,
        }),
      );
      expect(mocks.create).toHaveBeenCalledWith(
        expect.objectContaining({
          description: "Beta",
          startedAt: `${date}T10:00:00.000Z`,
          endedAt: `${date}T11:00:00.000Z`,
        }),
      );
    });
  });
});
