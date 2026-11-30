import { describe, expect, it } from "vitest";
import {
  TIME_ENTRY_CSV_COLUMNS,
  type EntryCsvRow,
  escapeCsvCell,
  entriesToCsv,
  toCsv,
} from "./csv";

describe("escapeCsvCell", () => {
  it.each(["=SUM(A1:A2)", "+1+1", "-2+3", "@SUM(A1)", "\t=1", "\r=1"])(
    "neutralizes the formula in %j",
    (value) => {
      const escaped = escapeCsvCell(value);
      expect(escaped.replace(/^"/, "").startsWith("'")).toBe(true);
    },
  );

  it("leaves ordinary text untouched", () => {
    expect(escapeCsvCell("Design review")).toBe("Design review");
    expect(escapeCsvCell("'already text")).toBe("'already text");
  });

  it("quotes fields with a comma, a double quote, CR or LF", () => {
    expect(escapeCsvCell("Milan, Italy")).toBe('"Milan, Italy"');
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvCell("line 1\nline 2")).toBe('"line 1\nline 2"');
    expect(escapeCsvCell("line 1\rline 2")).toBe('"line 1\rline 2"');
  });

  it("quotes a formula cell that also contains a comma", () => {
    expect(escapeCsvCell("=1,2")).toBe('"\'=1,2"');
  });

  it("writes empty cells for null and undefined", () => {
    expect(escapeCsvCell(null)).toBe("");
    expect(escapeCsvCell(undefined)).toBe("");
  });

  it("writes numbers, bigints and booleans as text", () => {
    expect(escapeCsvCell(42)).toBe("42");
    expect(escapeCsvCell(42n)).toBe("42");
    expect(escapeCsvCell(true)).toBe("true");
    expect(escapeCsvCell(false)).toBe("false");
  });

  it("treats a negative number as a cell starting with a minus", () => {
    expect(escapeCsvCell(-5)).toBe("'-5");
  });
});

describe("toCsv", () => {
  it("writes a header and one line per row with CRLF by default", () => {
    const columns = [
      { header: "Name", value: (row: { name: string }) => row.name },
      { header: "Hours", value: (row: { hours: number }) => row.hours },
    ];
    expect(toCsv(columns, [{ name: "Ada", hours: 2 }])).toBe("Name,Hours\r\nAda,2\r\n");
  });

  it("uses the requested record separator", () => {
    const columns = [{ header: "Name", value: (row: { name: string }) => row.name }];
    expect(toCsv(columns, [{ name: "Ada" }], { eol: "\n" })).toBe("Name\nAda\n");
  });

  it("prepends a byte order mark when asked", () => {
    const columns = [{ header: "Name", value: (row: { name: string }) => row.name }];
    expect(toCsv(columns, [{ name: "Ada" }], { bom: true })).toBe("\uFEFFName\r\nAda\r\n");
  });

  it("escapes header cells too", () => {
    const columns = [{ header: "=Header", value: () => "x" }];
    expect(toCsv(columns, [{}])).toBe("'=Header\r\nx\r\n");
  });

  it("writes only the header when there are no rows", () => {
    const columns = [{ header: "Name", value: () => "x" }];
    expect(toCsv(columns, [])).toBe("Name\r\n");
  });

  it("returns only the byte order mark, if any, without columns", () => {
    expect(toCsv([], [{ anything: true }])).toBe("");
    expect(toCsv([], [], { bom: true })).toBe("\uFEFF");
  });
});

describe("TIME_ENTRY_CSV_COLUMNS", () => {
  it("documents the column headers in order", () => {
    expect(TIME_ENTRY_CSV_COLUMNS.map((column) => column.header)).toEqual([
      "ID",
      "Project ID",
      "Task ID",
      "Description",
      "Start",
      "End",
      "Billable",
      "Tags",
    ]);
  });
});

describe("entriesToCsv", () => {
  const entry: EntryCsvRow = {
    id: "e1",
    projectId: "p1",
    taskId: "t1",
    description: "Design review",
    billable: true,
    tags: ["urgent", "client"],
    start: "2026-03-02T08:00:00Z",
    end: "2026-03-02T09:30:00Z",
  };

  it("writes one row per entry with every column", () => {
    expect(entriesToCsv([entry])).toBe(
      "ID,Project ID,Task ID,Description,Start,End,Billable,Tags\r\n" +
        "e1,p1,t1,Design review,2026-03-02T08:00:00Z,2026-03-02T09:30:00Z,true,urgent; client\r\n",
    );
  });

  it("leaves the task and end empty when the entry has none", () => {
    const running: EntryCsvRow = {
      id: "e2",
      projectId: "p1",
      description: "Running",
      billable: false,
      tags: [],
      start: "2026-03-02T10:00:00Z",
      end: null,
    };
    expect(entriesToCsv([running])).toBe(
      "ID,Project ID,Task ID,Description,Start,End,Billable,Tags\r\n" +
        "e2,p1,,Running,2026-03-02T10:00:00Z,,false,\r\n",
    );
  });

  it("neutralizes a description that looks like a formula", () => {
    const hostile: EntryCsvRow = {
      ...entry,
      description: '=HYPERLINK("https://example.test")',
    };
    const csv = entriesToCsv([hostile]);
    expect(csv).toContain(`"'=HYPERLINK(""https://example.test"")"`);
  });

  it("writes only the header when there are no entries", () => {
    expect(entriesToCsv([])).toBe("ID,Project ID,Task ID,Description,Start,End,Billable,Tags\r\n");
  });

  it("accepts the framing options", () => {
    expect(entriesToCsv([entry], { eol: "\n", bom: true })).toBe(
      "\uFEFFID,Project ID,Task ID,Description,Start,End,Billable,Tags\n" +
        "e1,p1,t1,Design review,2026-03-02T08:00:00Z,2026-03-02T09:30:00Z,true,urgent; client\n",
    );
  });
});
