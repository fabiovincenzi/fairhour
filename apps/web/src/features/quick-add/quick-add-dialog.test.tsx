// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "../../../messages/en.json";
import { makeProject, makeTag } from "../entries/test-fixtures";
import { QuickAddDialog } from "./quick-add-dialog";

const mocks = vi.hoisted(() => ({
  projectsList: vi.fn<(input: unknown) => Promise<unknown>>(),
  clientsList: vi.fn<(input: unknown) => Promise<unknown>>(),
  tagsList: vi.fn<(input: unknown) => Promise<unknown>>(),
  createEntry: vi.fn<(input: unknown) => Promise<unknown>>(),
}));

vi.mock("../../lib/trpc/client", () => {
  const query = (fn: (input: unknown) => Promise<unknown>, key: string) => ({
    queryOptions: (input: unknown) => ({
      queryKey: [key, input],
      queryFn: () => fn(input),
    }),
  });
  const mutation = (fn: (input: unknown) => Promise<unknown>) => ({
    mutationOptions: (options: Record<string, unknown> = {}) => ({
      mutationFn: (input: unknown) => fn(input),
      ...options,
    }),
  });
  const trpc = {
    projects: { list: query(mocks.projectsList, "projects") },
    clients: { list: query(mocks.clientsList, "clients") },
    tags: {
      list: query(mocks.tagsList, "tags"),
    },
    entries: {
      create: mutation(mocks.createEntry),
      pathKey: () => ["entries"],
    },
  };
  return { useTRPC: () => trpc };
});

function renderDialog(onOpenChange = vi.fn()): ReturnType<typeof vi.fn> {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Europe/Rome">
      <QueryClientProvider client={queryClient}>
        <QuickAddDialog open onOpenChange={onOpenChange} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  return onOpenChange;
}

beforeEach(() => {
  mocks.projectsList.mockReset();
  mocks.clientsList.mockReset();
  mocks.tagsList.mockReset();
  mocks.createEntry.mockReset();
  mocks.projectsList.mockResolvedValue({ items: [makeProject()], nextCursor: null });
  mocks.clientsList.mockResolvedValue({
    items: [{ id: "client-1", name: "Acme" }],
    nextCursor: null,
  });
  mocks.tagsList.mockResolvedValue({ items: [makeTag()], nextCursor: null });
  mocks.createEntry.mockResolvedValue({ entry: {}, warnings: [] });
});

afterEach(cleanup);

describe("QuickAddDialog", () => {
  it("starts with the empty hint and a disabled save button", () => {
    renderDialog();

    expect(screen.getByText("Start typing to see the preview.")).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Save entry" }).disabled).toBe(
      true,
    );
  });

  it("previews the parsed project, duration, date and tags, then saves the entry", async () => {
    const onOpenChange = renderDialog();
    const input = screen.getByLabelText("What did you work on?");
    fireEvent.change(input, {
      target: { value: "2h design @Website 2026-04-30 #meeting" },
    });

    await waitFor(() => {
      expect(screen.getByTestId("quick-add-project").textContent).toBe("Website (Acme)");
    });
    expect(screen.getByTestId("quick-add-duration").textContent).toBe("2:00:00");
    expect(screen.getByTestId("quick-add-date").textContent).toContain("April");
    expect(screen.getByTestId("quick-add-date").textContent).toContain("30");
    expect(screen.getByTestId("quick-add-date").textContent).toContain("2026");
    expect(screen.getByText("#meeting")).toBeTruthy();

    const save = screen.getByRole<HTMLButtonElement>("button", { name: "Save entry" });
    await waitFor(() => {
      expect(save.disabled).toBe(false);
    });
    fireEvent.click(save);

    await waitFor(() => {
      expect(mocks.createEntry).toHaveBeenCalledWith({
        projectId: "project-1",
        taskId: null,
        description: "design",
        startedAt: "2026-04-30T07:00:00.000Z",
        endedAt: "2026-04-30T09:00:00Z",
        billable: true,
        source: "web",
        tagIds: ["tag-1"],
      });
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("skips tags that do not exist yet instead of creating them on save", async () => {
    renderDialog();
    fireEvent.change(screen.getByLabelText("What did you work on?"), {
      target: { value: "1h design 2026-04-30 #newtag" },
    });

    expect(screen.getByText("These tags don't exist yet and won't be saved: #newtag")).toBeTruthy();

    const save = screen.getByRole<HTMLButtonElement>("button", { name: "Save entry" });
    await waitFor(() => {
      expect(save.disabled).toBe(false);
    });
    fireEvent.click(save);

    await waitFor(() => {
      expect(mocks.createEntry).toHaveBeenCalledWith(expect.objectContaining({ tagIds: [] }));
    });
  });

  it("defaults billable from the matched project", async () => {
    mocks.projectsList.mockResolvedValue({
      items: [makeProject({ isBillable: false })],
      nextCursor: null,
    });
    renderDialog();
    fireEvent.change(screen.getByLabelText("What did you work on?"), {
      target: { value: "1h design @Website 2026-04-30" },
    });

    const save = screen.getByRole<HTMLButtonElement>("button", { name: "Save entry" });
    await waitFor(() => {
      expect(save.disabled).toBe(false);
    });
    fireEvent.click(save);

    await waitFor(() => {
      expect(mocks.createEntry).toHaveBeenCalledWith(
        expect.objectContaining({ projectId: "project-1", billable: false }),
      );
    });
  });

  it("shows parser errors and keeps saving disabled", () => {
    renderDialog();
    fireEvent.change(screen.getByLabelText("What did you work on?"), {
      target: { value: "banana" },
    });

    expect(screen.getByRole("alert").textContent).toContain(
      "Add a duration or a start and end time.",
    );
    expect(screen.getByRole("button", { name: "Save entry" }).hasAttribute("disabled")).toBe(true);
    expect(mocks.createEntry).not.toHaveBeenCalled();
  });
});
