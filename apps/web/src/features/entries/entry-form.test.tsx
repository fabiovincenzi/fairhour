// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import en from "../../../messages/en.json";
import { EntryForm } from "./entry-form";
import { makeEntry, makeProject, makeTag, makeTask } from "./test-fixtures";

afterEach(cleanup);

function renderForm(props: Partial<Parameters<typeof EntryForm>[0]> = {}) {
  const onSubmit = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Europe/Rome">
      <EntryForm
        projects={[makeProject()]}
        tasks={[makeTask()]}
        tags={[makeTag()]}
        timeZone="Europe/Rome"
        onSubmit={onSubmit}
        {...props}
      />
    </NextIntlClientProvider>,
  );
  return { onSubmit };
}

describe("EntryForm", () => {
  it("submits a new entry converted from the user's time zone", () => {
    const { onSubmit } = renderForm({
      defaultStart: "2026-01-15T08:00:00.000Z",
      defaultEnd: "2026-01-15T09:00:00.000Z",
    });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: " Design " } });
    fireEvent.change(screen.getByLabelText("Project"), { target: { value: "project-1" } });
    fireEvent.change(screen.getByLabelText("Task"), { target: { value: "task-1" } });
    fireEvent.click(screen.getByLabelText("meeting"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onSubmit).toHaveBeenCalledWith({
      description: "Design",
      projectId: "project-1",
      taskId: "task-1",
      startedAt: "2026-01-15T08:00:00.000Z",
      endedAt: "2026-01-15T09:00:00.000Z",
      billable: true,
      tagIds: ["tag-1"],
    });
  });

  it("requires the end to be after the start", () => {
    const { onSubmit } = renderForm({
      defaultStart: "2026-01-15T08:00:00.000Z",
      defaultEnd: "2026-01-15T09:00:00.000Z",
    });
    fireEvent.change(screen.getByLabelText("End"), {
      target: { value: "2026-01-15T08:00:00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByText("The end must be after the start.")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("prefills an existing entry and clears the task when the project changes", () => {
    const { onSubmit } = renderForm({
      initial: makeEntry({
        description: "Existing",
        projectId: "project-1",
        taskId: "task-1",
        billable: false,
        startedAt: "2026-01-15T08:00:00.000Z",
        endedAt: "2026-01-15T09:00:00.000Z",
      }),
    });
    expect(screen.getByLabelText<HTMLInputElement>("Description").value).toBe("Existing");
    expect(screen.getByLabelText<HTMLSelectElement>("Task").value).toBe("task-1");
    expect(screen.getByLabelText<HTMLInputElement>("Billable").checked).toBe(false);

    fireEvent.change(screen.getByLabelText("Project"), { target: { value: "" } });
    expect(screen.getByLabelText<HTMLSelectElement>("Task").disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Updated" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        description: "Updated",
        projectId: null,
        taskId: null,
        billable: false,
      }),
    );
  });

  it("calls cancel", () => {
    const onCancel = vi.fn();
    renderForm({ onCancel });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
