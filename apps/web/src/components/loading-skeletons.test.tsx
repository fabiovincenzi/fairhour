// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { CardListSkeleton, FormSkeleton, ListSkeleton, PageSkeleton } from "./loading-skeletons";

afterEach(cleanup);

describe("loading skeletons", () => {
  it("announces the loading label and hides the decorative placeholders", () => {
    const { container } = render(<ListSkeleton label="Loading clients…" rows={3} />);

    expect(screen.getByRole("status").textContent).toBe("Loading clients…");
    expect(screen.getByText("Loading clients…").className).toContain("sr-only");
    expect(container.querySelectorAll("[aria-hidden='true']").length).toBeGreaterThan(0);
    expect(container.querySelectorAll("li")).toHaveLength(3);
  });

  it("renders a row per requested card", () => {
    render(<CardListSkeleton label="Loading entries…" rows={2} />);
    expect(screen.getByRole("status").textContent).toBe("Loading entries…");
    expect(document.querySelectorAll("li")).toHaveLength(2);
  });

  it("renders form fields and page placeholders", () => {
    const { unmount } = render(<FormSkeleton label="Loading form…" fields={2} />);
    expect(screen.getByRole("status").textContent).toBe("Loading form…");
    unmount();

    render(<PageSkeleton label="Loading page…" action={false} rows={1} />);
    expect(screen.getByRole("status").textContent).toBe("Loading page…");
    expect(document.querySelectorAll("li")).toHaveLength(1);
  });
});
