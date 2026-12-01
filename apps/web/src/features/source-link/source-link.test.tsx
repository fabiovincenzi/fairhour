// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { SourceLink } from "./source-link";

afterEach(cleanup);

describe("SourceLink", () => {
  it("renders the visible label as an external link to the source", () => {
    render(<SourceLink href="https://example.com/fairhour" label="Source code" />);

    const link = screen.getByRole("link", { name: "Source code" });
    expect(link.getAttribute("href")).toBe("https://example.com/fairhour");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });
});
