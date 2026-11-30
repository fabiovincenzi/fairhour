import { describe, expect, it } from "vitest";

import { timesheet } from "../test/timesheet";
import { parseTimesheet, renderTimesheet } from "./index";

describe("renderTimesheet", () => {
  it("builds and serialises in one step", () => {
    const bytes = renderTimesheet(parseTimesheet(timesheet()));
    const header = String.fromCharCode(...bytes.slice(0, 8));
    expect(header).toBe("%PDF-1.4");
  });
});
