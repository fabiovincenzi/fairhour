// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "../../../messages/en.json";
import { TaxProfileSettings } from "./tax-profile-settings";

const itSchema = {
  oneOf: [
    {
      type: "object",
      properties: {
        regime: { type: "string", const: "forfettario" },
        socialSecurity: {
          oneOf: [
            {
              type: "object",
              properties: { kind: { type: "string", const: "none" } },
              required: ["kind"],
              additionalProperties: false,
            },
            {
              type: "object",
              properties: {
                kind: { type: "string", const: "inps-gestione-separata" },
                rivalsa: { type: "boolean", default: true },
              },
              required: ["kind"],
              additionalProperties: false,
            },
          ],
        },
        stampDuty: {
          type: "object",
          properties: {
            charge: { type: "string", enum: ["client", "absorbed"], default: "client" },
          },
          default: {},
          additionalProperties: false,
        },
      },
      required: ["regime", "socialSecurity"],
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        regime: { type: "string", const: "ordinario" },
        socialSecurity: {
          oneOf: [
            {
              type: "object",
              properties: { kind: { type: "string", const: "none" } },
              required: ["kind"],
              additionalProperties: false,
            },
            {
              type: "object",
              properties: {
                kind: { type: "string", const: "inps-gestione-separata" },
                rivalsa: { type: "boolean", default: true },
              },
              required: ["kind"],
              additionalProperties: false,
            },
          ],
        },
        splitPayment: {
          type: "string",
          enum: ["auto", "never"],
          default: "auto",
        },
      },
      required: ["regime", "socialSecurity"],
      additionalProperties: false,
    },
  ],
};

const genericSchema = {
  type: "object",
  properties: {
    taxLabel: {
      type: "string",
      default: "VAT",
      minLength: 1,
      maxLength: 32,
      pattern: "\\S",
    },
    tax: {
      oneOf: [
        {
          type: "object",
          properties: {
            kind: { type: "string", const: "rate" },
            rate: { type: "string", pattern: "^[0-9]+$" },
          },
          required: ["kind", "rate"],
          additionalProperties: false,
        },
        {
          type: "object",
          properties: { kind: { type: "string", const: "none" } },
          required: ["kind"],
          additionalProperties: false,
        },
      ],
    },
  },
  required: ["tax"],
  additionalProperties: false,
};

const packs = [
  {
    id: "it",
    countries: ["IT"],
    name: "Italy",
    description: "Italian self-employed professionals.",
  },
  {
    id: "generic",
    countries: "any",
    name: "Generic",
    description: "Configurable VAT or no tax.",
  },
];

const schemas: Record<string, unknown> = { it: itSchema, generic: genericSchema };

interface Profile {
  id: string;
  workspaceId: string;
  name: string;
  packId: string;
  country: string;
  config: Record<string, unknown>;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  updatedBy: string | null;
  archivedAt: string | null;
  archivedBy: string | null;
}

let profile: Profile;

const mocks = vi.hoisted(() => ({
  list: vi.fn<(input: unknown) => Promise<unknown>>(),
  describe: vi.fn<(input: unknown) => Promise<unknown>>(),
  get: vi.fn<(input: unknown) => Promise<unknown>>(),
  update: vi.fn<(input: unknown) => Promise<unknown>>(),
}));

vi.mock("../../lib/trpc/client", () => {
  const query = (key: string, fn: (input: unknown) => Promise<unknown>) => ({
    queryOptions: (input: unknown, options: Record<string, unknown> = {}) => ({
      queryKey: [key, input],
      queryFn: () => fn(input),
      ...options,
    }),
  });
  const trpc = {
    taxPacks: {
      list: query("taxPacks.list", mocks.list),
      describe: query("taxPacks.describe", mocks.describe),
    },
    taxProfiles: {
      get: {
        queryKey: (input: unknown) => ["taxProfiles.get", input],
        queryOptions: (input: unknown) => ({
          queryKey: ["taxProfiles.get", input],
          queryFn: () => mocks.get(input),
        }),
      },
      update: {
        mutationOptions: (options: Record<string, unknown> = {}) => ({
          mutationFn: (input: unknown) => mocks.update(input),
          ...options,
        }),
      },
    },
  };
  return { useTRPC: () => trpc };
});

function renderSettings(): void {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <QueryClientProvider client={queryClient}>
        <TaxProfileSettings />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  profile = {
    id: "profile-1",
    workspaceId: "workspace-1",
    name: "Default",
    packId: "it",
    country: "IT",
    config: {
      regime: "forfettario",
      socialSecurity: { kind: "none" },
      stampDuty: { charge: "client" },
    },
    isDefault: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    createdBy: null,
    updatedBy: null,
    archivedAt: null,
    archivedBy: null,
  };
  mocks.list.mockReset();
  mocks.describe.mockReset();
  mocks.get.mockReset();
  mocks.update.mockReset();
  mocks.list.mockResolvedValue(packs);
  mocks.describe.mockImplementation((input: unknown) => {
    const { id, locale } = input as { id: string; locale: string };
    const pack = packs.find((item) => item.id === id);
    return Promise.resolve({
      ...pack,
      locales: ["en"],
      configJsonSchema: schemas[id],
      locale,
    });
  });
  mocks.get.mockImplementation(() => Promise.resolve(profile));
  mocks.update.mockImplementation((input: unknown) => {
    const patch = input as { packId: string; config: Record<string, unknown>; country?: string };
    profile = {
      ...profile,
      packId: patch.packId,
      config: patch.config,
      ...(patch.country === undefined ? {} : { country: patch.country }),
      updatedAt: "2026-01-02T00:00:00.000Z",
    };
    return Promise.resolve(profile);
  });
});

afterEach(cleanup);

describe("TaxProfileSettings", () => {
  it("shows the pack selector with flags and descriptions and updates the profile", async () => {
    renderSettings();

    const italy = await screen.findByRole("radio", { name: "Italy" });
    expect(italy).toHaveProperty("checked", true);
    expect(screen.getByText("Italian self-employed professionals.")).toBeTruthy();
    expect(screen.getByText("Configurable VAT or no tax.")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Italy" }).textContent).toBe("🇮🇹");
    expect(screen.getByRole("img", { name: "Any country" }).textContent).toBe("🌐");

    const regime = await screen.findByLabelText<HTMLSelectElement>("Regime");
    expect(regime.value).toBe("forfettario");
    expect(screen.getByRole("group", { name: "Stamp duty" })).toBeTruthy();

    fireEvent.change(regime, { target: { value: "ordinario" } });
    expect(screen.getByLabelText<HTMLSelectElement>("Split payment").value).toBe("auto");
    expect(screen.queryByRole("group", { name: "Stamp duty" })).toBeNull();

    fireEvent.change(screen.getByLabelText("Social security"), { target: { value: "none" } });
    fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));

    await waitFor(() => {
      expect(mocks.update).toHaveBeenCalledWith({
        id: "profile-1",
        packId: "it",
        config: {
          regime: "ordinario",
          socialSecurity: { kind: "none" },
          splitPayment: "auto",
        },
        country: "IT",
      });
    });
    expect(await screen.findByText("Configuration saved.")).toBeTruthy();
  });

  it("switches packs, resets the schema form and shows validation errors inline", async () => {
    renderSettings();
    await screen.findByLabelText("Regime");

    fireEvent.click(screen.getByRole("radio", { name: "Generic" }));
    const tax = await screen.findByLabelText("Tax");
    expect(screen.getByLabelText<HTMLInputElement>("Tax label").value).toBe("VAT");

    fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));
    expect(screen.getByText("This field is required.")).toBeTruthy();
    expect(screen.getByText("Fix the highlighted fields and try again.")).toBeTruthy();
    expect(mocks.update).not.toHaveBeenCalled();

    fireEvent.change(tax, { target: { value: "rate" } });
    fireEvent.change(screen.getByLabelText("Rate"), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));
    expect(screen.getByText("The value has an unexpected format.")).toBeTruthy();
    expect(mocks.update).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Rate"), { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));

    await waitFor(() => {
      expect(mocks.update).toHaveBeenCalledWith({
        id: "profile-1",
        packId: "generic",
        config: { taxLabel: "VAT", tax: { kind: "rate", rate: "20" } },
      });
    });
    expect(await screen.findByText("Configuration saved.")).toBeTruthy();
  });

  it("shows an empty state when the workspace has no default tax profile", async () => {
    const { TRPCClientError } = await import("@trpc/client");
    const notFound = TRPCClientError.from({
      error: {
        message: "No default tax profile was found in this workspace",
        code: -32004,
        data: { code: "NOT_FOUND", httpStatus: 404, path: "taxProfiles.get", stack: "" },
      },
    });
    mocks.get.mockRejectedValue(notFound);

    renderSettings();
    expect(await screen.findByText("No tax profile yet")).toBeTruthy();
    expect(screen.getByText("No default tax profile was found in this workspace.")).toBeTruthy();
  });
});
