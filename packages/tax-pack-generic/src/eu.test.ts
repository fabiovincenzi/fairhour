import { InvalidInputError, isCountryCode, isoDate } from "@fairhour/tax-core";
import { describe, expect, it } from "vitest";
import { invoice, line } from "../test/helpers";
import { DIRECTIVE_CITED_FROM, isEuMemberState, isIntraEuSupply } from "./eu";

const MEMBER_STATES = [
  "AT",
  "BE",
  "BG",
  "CY",
  "CZ",
  "DE",
  "DK",
  "EE",
  "ES",
  "FI",
  "FR",
  "GR",
  "HR",
  "HU",
  "IE",
  "IT",
  "LT",
  "LU",
  "LV",
  "MT",
  "NL",
  "PL",
  "PT",
  "RO",
  "SE",
  "SI",
  "SK",
] as const;

/** Every assigned ISO 3166-1 alpha-2 code, enumerated through the public predicate. */
const ALL_COUNTRY_CODES: readonly string[] = (() => {
  const codes: string[] = [];
  for (let first = 65; first <= 90; first += 1) {
    for (let second = 65; second <= 90; second += 1) {
      const code = String.fromCharCode(first, second);
      if (isCountryCode(code)) codes.push(code);
    }
  }
  return codes;
})();

/** The codes for which {@link isEuMemberState} is true on `on`, sorted. */
function membersOn(on: string): readonly string[] {
  return ALL_COUNTRY_CODES.filter((code) => isEuMemberState(code, isoDate(on))).sort();
}

/** The expected members: today's Member States, minus `removed`, plus `added`, sorted. */
function expectedMembers(
  removed: readonly string[] = [],
  added: readonly string[] = [],
): readonly string[] {
  const members: readonly string[] = MEMBER_STATES;
  return members
    .filter((code) => !removed.includes(code))
    .concat(added)
    .sort();
}

describe("isEuMemberState (docs/tax-packs/generic.md, section 2.5)", () => {
  it("knows the 27 Member States today", () => {
    const today = isoDate("2026-03-15");
    for (const code of MEMBER_STATES) expect(isEuMemberState(code, today)).toBe(true);
    expect(MEMBER_STATES).toHaveLength(27);
  });

  it.each([
    ["the United Kingdom during the transition period", "GB", "2020-12-31", true],
    ["the United Kingdom after the transition period", "GB", "2021-01-01", false],
    ["the United Kingdom before its withdrawal", "GB", "2019-06-30", true],
    ["Croatia the day before its accession", "HR", "2013-06-30", false],
    ["Croatia on the day of its accession", "HR", "2013-07-01", true],
    ["a Member State before the citation cutoff (membership itself)", "DE", "2012-12-31", true],
    ["a Member State on the first day point (11a) applied", "DE", "2013-01-01", true],
    ["Greece by its ISO code", "GR", "2026-03-15", true],
    ["Greece by its VAT prefix, which is not a country code", "EL", "2026-03-15", false],
    ["a country outside the EU", "US", "2026-03-15", false],
    ["Switzerland", "CH", "2026-03-15", false],
    ["Norway", "NO", "2026-03-15", false],
    ["Åland, outside the EU VAT territory with its own code", "AX", "2026-03-15", false],
    ["Réunion, with its own code", "RE", "2026-03-15", false],
    [
      "Monaco, which art. 7(2) treats as France but which has its own code",
      "MC",
      "2026-03-15",
      false,
    ],
    [
      "the Isle of Man, which art. 7(2) treated as the United Kingdom until 2020",
      "IM",
      "2020-06-15",
      false,
    ],
    ["a lower-case code", "de", "2026-03-15", false],
    ["a special property name", "__proto__", "2026-03-15", false],
  ])("%s", (_name, country, on, expected) => {
    expect(isEuMemberState(country, isoDate(on))).toBe(expected);
  });

  it("starts citing the Directive on 2013-01-01", () => {
    expect(DIRECTIVE_CITED_FROM).toBe("2013-01-01");
  });
});

describe("EU membership against the full ISO 3166-1 country list", () => {
  it("enumerates the 249 assigned codes", () => {
    expect(ALL_COUNTRY_CODES).toHaveLength(249);
  });

  it("includes exactly the Member States today", () => {
    expect(membersOn("2026-03-15")).toEqual(expectedMembers());
  });

  it("includes exactly the Member States plus the United Kingdom on 2020-12-31", () => {
    expect(membersOn("2020-12-31")).toEqual(expectedMembers([], ["GB"]));
  });

  it("includes exactly the Member States before Croatia on 2013-06-30", () => {
    expect(membersOn("2013-06-30")).toEqual(expectedMembers(["HR"], ["GB"]));
  });

  it("includes exactly the Member States without the United Kingdom after 2020", () => {
    expect(membersOn("2021-01-01")).toEqual(expectedMembers());
  });
});

describe("isIntraEuSupply", () => {
  it.each([
    ["Germany to France", "DE", "FR", "2026-03-15", true],
    ["France to Germany", "FR", "DE", "2026-03-15", true],
    ["within one Member State", "DE", "DE", "2026-03-15", false],
    ["Germany to the United States", "DE", "US", "2026-03-15", false],
    ["the United States to Germany", "US", "DE", "2026-03-15", false],
    ["Germany to the United Kingdom in 2020", "DE", "GB", "2020-06-15", true],
    ["Germany to the United Kingdom in 2021", "DE", "GB", "2021-01-01", false],
    ["the United Kingdom to Italy in 2021", "GB", "IT", "2021-01-01", false],
    ["Germany to Croatia before its accession", "DE", "HR", "2013-06-30", false],
    ["Germany to Croatia after its accession", "DE", "HR", "2013-07-01", true],
    ["Germany to France in 2012", "DE", "FR", "2012-12-31", false],
    ["Germany to Monaco, treated as France but with its own code", "DE", "MC", "2026-03-15", false],
    ["Germany to the Isle of Man in 2020, treated as the UK", "DE", "IM", "2020-06-15", false],
  ])("%s", (_name, supplier, client, on, expected) => {
    expect(isIntraEuSupply(supplier, client, isoDate(on))).toBe(expected);
  });
});

describe("Northern Ireland at the input boundary (docs/tax-packs/generic.md, section 2.5)", () => {
  it("is entered with the United Kingdom code GB", () => {
    const input = invoice([line("100")], {
      client: { country: "GB", kind: "business", isWithholdingAgent: false, vatId: "GB123456789" },
    });
    expect(input.client.country).toBe("GB");
  });

  it("rejects the user-assigned code XI before any rule runs", () => {
    expect.hasAssertions();
    try {
      invoice([line("100")], {
        client: { country: "XI", kind: "business", isWithholdingAgent: false },
      });
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidInputError);
      expect((error as InvalidInputError).issues.map((issue) => [issue.path, issue.code])).toEqual([
        [["client", "country"], "invalid-country"],
      ]);
    }
  });
});
