// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";

import { downloadXml } from "./download";

const createObjectURL = vi.fn(() => "blob:mock");
const revokeObjectURL = vi.fn();

afterEach(() => {
  vi.unstubAllGlobals();
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
});

describe("downloadXml", () => {
  it("clicks a temporary anchor with the given file name and revokes the URL", () => {
    vi.stubGlobal("URL", { ...URL, createObjectURL, revokeObjectURL });
    const clicked: HTMLAnchorElement[] = [];
    const spy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push(this);
    });

    downloadXml("<xml/>", "IT01234567890_00001.xml");

    const anchor = clicked.at(-1);
    expect(anchor?.download).toBe("IT01234567890_00001.xml");
    expect(anchor?.getAttribute("href")).toBe("blob:mock");
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock");
    spy.mockRestore();
  });
});
