import { describe, expect, it } from "vitest";

import {
  fatturapaFileName,
  italianVatCode,
  normalizeProgressive,
  parseVatId,
  progressiveInvio,
} from "./identifiers";

describe("FatturaPA identifiers", () => {
  it("splits an Italian VAT id with or without its country prefix", () => {
    expect(parseVatId("IT01234567890")).toEqual({ country: "IT", code: "01234567890" });
    expect(parseVatId("01234567890")).toEqual({ country: "IT", code: "01234567890" });
    expect(parseVatId("it 012 345 678 90")).toEqual({ country: "IT", code: "01234567890" });
    expect(parseVatId("FR12345678901")).toEqual({ country: "FR", code: "12345678901" });
  });

  it("rejects an empty or malformed VAT id", () => {
    expect(() => parseVatId("")).toThrow(RangeError);
    expect(() => parseVatId("IT-")).toThrow(RangeError);
    expect(() => parseVatId("ITABCDE")).toThrow(RangeError);
    expect(() => parseVatId("IT12345")).toThrow(RangeError);
    expect(() => parseVatId("12345")).toThrow(RangeError);
    expect(() => italianVatCode("FR12345678901")).toThrow(RangeError);
  });

  it("names the SdI file IT<VAT>_<progressive>.xml", () => {
    expect(fatturapaFileName("IT01234567890", "00001")).toBe("IT01234567890_00001.xml");
    expect(fatturapaFileName("01234567890", "42")).toBe("IT01234567890_42.xml");
  });

  it("pads and validates the progressive number", () => {
    expect(progressiveInvio(1)).toBe("00001");
    expect(progressiveInvio(123456)).toBe("123456");
    expect(() => progressiveInvio(0)).toThrow(RangeError);
    expect(() => progressiveInvio(1.5)).toThrow(RangeError);
    expect(normalizeProgressive(" A1b2 ")).toBe("A1b2");
    expect(() => normalizeProgressive("")).toThrow(RangeError);
    expect(() => normalizeProgressive("12345678901")).toThrow(RangeError);
  });
});
