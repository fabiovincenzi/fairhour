// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import en from "../../../messages/en.json";
import { TaskForm } from "./task-form";

afterEach(cleanup);

function renderForm(props: Partial<Parameters<typeof TaskForm>[0]> = {}) {
  const onSubmit = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <TaskForm projectId="project-1" nextPosition={3} onSubmit={onSubmit} {...props} />
    </NextIntlClientProvider>,
  );
  return { onSubmit };
}

describe("TaskForm", () => {
  it("creates a task with a decimal hour estimate", () => {
    const { onSubmit } = renderForm();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Design" } });
    fireEvent.change(screen.getByLabelText("Estimate (hours)"), { target: { value: "1.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onSubmit).toHaveBeenCalledWith({
      projectId: "project-1",
      name: "Design",
      description: null,
      estimateSeconds: "5400",
      isBillable: true,
      position: 3,
    });
  });

  it("rejects an estimate that is not a whole number of seconds", () => {
    const { onSubmit } = renderForm();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Design" } });
    fireEvent.change(screen.getByLabelText("Estimate (hours)"), { target: { value: "0.001" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByText("Enter the estimate in hours, for example 1.5.")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("prefills an existing task for editing", () => {
    const onSubmit = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <TaskForm
          projectId="project-1"
          nextPosition={9}
          onSubmit={onSubmit}
          initial={{
            id: "task-1",
            workspaceId: "workspace-1",
            projectId: "project-1",
            name: "Existing",
            description: "Notes",
            estimateSeconds: "7200",
            isBillable: false,
            position: 4,
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
            createdBy: null,
            updatedBy: null,
            archivedAt: null,
            archivedBy: null,
          }}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe("Existing");
    expect(screen.getByLabelText<HTMLInputElement>("Estimate (hours)").value).toBe("2");

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: "project-1", position: 4, estimateSeconds: "7200" }),
    );
  });
});
