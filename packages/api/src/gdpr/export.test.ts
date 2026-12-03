import { describe, expect, it } from "vitest";
import { buildGdprExportDocument } from "./export";
import {
  GDPR_EXPORT_FORMAT,
  GDPR_EXPORT_VERSION,
  GDPR_INVOICE_RETENTION,
  gdprExportDocumentSchema,
  type GdprCollectedData,
} from "./types";

const account: GdprCollectedData["account"] = {
  id: "user-1",
  name: "Ada Lovelace",
  email: "ada@example.com",
  locale: "en",
  timeZone: "Europe/Rome",
  createdAt: "2026-01-02T03:04:05.000Z",
  updatedAt: "2026-02-03T04:05:06.000Z",
};

function collected(): GdprCollectedData {
  return {
    account,
    workspaces: [
      {
        workspace: {
          id: "8f14e45f-ceea-4f14-9c1a-2b3c4d5e6f70",
          name: "Studio Rossi",
          slug: "studio-rossi",
          role: "owner",
          defaultCurrency: "EUR",
          defaultTimeZone: "Europe/Rome",
          defaultLocale: "it",
          createdAt: "2026-01-02T03:04:05.000Z",
        },
        records: {
          clients: [{ id: "client-1", name: "Acme" }],
          timeEntries: [{ id: "entry-1", durationSeconds: 3600 }],
          invoices: [],
        },
      },
    ],
  };
}

describe("buildGdprExportDocument", () => {
  it("produces a versioned document with the account and every workspace record", () => {
    const document = buildGdprExportDocument(collected(), {
      generatedAt: new Date("2026-03-04T05:06:07.000Z"),
    });

    expect(document).toMatchObject({
      format: GDPR_EXPORT_FORMAT,
      version: GDPR_EXPORT_VERSION,
      generatedAt: "2026-03-04T05:06:07.000Z",
      subject: account,
      retention: { invoices: GDPR_INVOICE_RETENTION },
    });
    expect(document.workspaces).toHaveLength(1);
    expect(document.workspaces[0]?.records.clients).toEqual([{ id: "client-1", name: "Acme" }]);
    expect(gdprExportDocumentSchema.parse(document)).toEqual(document);
    expect(JSON.parse(JSON.stringify(document))).toEqual(document);
  });

  it("rejects a malformed account instead of returning a broken download", () => {
    const data = collected();
    const broken = { ...data, account: { ...data.account, email: "not-an-email" } };

    expect(() =>
      buildGdprExportDocument(broken as unknown as GdprCollectedData, {
        generatedAt: new Date("2026-03-04T05:06:07.000Z"),
      }),
    ).toThrow();
  });

  it("rejects a document version a reader does not know", () => {
    const document = buildGdprExportDocument(collected(), {
      generatedAt: new Date("2026-03-04T05:06:07.000Z"),
    });

    expect(() => gdprExportDocumentSchema.parse({ ...document, version: 2 })).toThrow();
  });
});
