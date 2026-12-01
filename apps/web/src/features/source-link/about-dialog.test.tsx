// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { AboutDialog } from "./about-dialog";

afterEach(cleanup);

const labels = {
  sourceUrl: "https://example.com/fairhour",
  sourceLabel: "Source code",
  triggerLabel: "About",
  title: "About Fairhour",
  description: "Fairhour is free software under the GNU AGPL-3.0.",
  versionLabel: "Version 1.2.3",
  closeLabel: "Close",
} as const;

describe("AboutDialog", () => {
  it("opens from the about button and shows the source code link", async () => {
    render(<AboutDialog {...labels} />);

    fireEvent.click(screen.getByRole("button", { name: "About" }));

    const dialog = await screen.findByRole("dialog", { name: "About Fairhour" });
    expect(dialog.textContent).toContain("Fairhour is free software under the GNU AGPL-3.0.");
    expect(dialog.textContent).toContain("Version 1.2.3");

    const link = screen.getByRole("link", { name: "Source code" });
    expect(link.getAttribute("href")).toBe("https://example.com/fairhour");
  });
});
