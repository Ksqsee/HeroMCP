import { describe, expect, it } from "vitest";
import { allPages, gross, resolveDocumentType } from "../src/domain";
import { fit, numbersFromText } from "../src/tools";

// The document types of the HERO test account, where name matching used to pick the wrong ones.
const cfg = {
  companyName: "Test",
  documentTypes: {},
  documentTypeNames: [],
  documentTypeList: [
    { id: 1, name: "Stornorechnung - Briefpapier", base_type: "reversal_invoice" },
    { id: 2, name: "Rechnung §13b - Briefpapier", base_type: "invoice" },
    { id: 3, name: "Rechnung - Briefpapier", base_type: "invoice" },
    { id: 4, name: "Wartungsangebot - Briefpapier", base_type: "offer" },
    { id: 5, name: "Angebot - Briefpapier", base_type: "offer" },
    { id: 6, name: "Auftragsbestätigung - Briefpapier", base_type: "confirmation" },
  ],
};

describe("domain fixes", () => {
  it("document types resolve by HERO's base type, not by a name that merely contains the word", () => {
    expect(resolveDocumentType(cfg, "rechnung")).toBe(3);
    expect(resolveDocumentType(cfg, "rechnung13b")).toBe(2);
    expect(resolveDocumentType(cfg, "angebot")).toBe(5);
    expect(resolveDocumentType(cfg, "auftragsbestaetigung")).toBe(6);
    expect(() => resolveDocumentType(cfg, "lieferschein")).toThrow("Verfügbar");
  });

  it("what is owed is the gross amount (HERO's value is net)", () => {
    expect(gross({ value: 74.8, vat: 14.21 })).toBe(89.01);
    expect(gross({ value: 250 })).toBe(250);
  });

  it("numbers sent as text become numbers where the schema wants them, nested too, and back", () => {
    const schema = {
      type: "object",
      properties: {
        id: { type: "integer" },
        nr: { type: "string" },
        positions: { type: "array", items: { type: "object", properties: { unit_price: { type: "number" }, name: { type: "string" } } } },
      },
    };
    expect(numbersFromText(schema, { id: "42", nr: 7, positions: [{ unit_price: "19,90", name: "3" }] })).toEqual({
      id: 42,
      nr: "7",
      positions: [{ unit_price: 19.9, name: "3" }],
    });
    expect(numbersFromText(schema, { id: "abc" })).toEqual({ id: "abc" });
  });

  it("prices in German notation are read right, and an ambiguous one is not guessed", () => {
    const price = { type: "number" };
    expect(numbersFromText(price, "1.234,56")).toBe(1234.56);
    expect(numbersFromText(price, "19,90")).toBe(19.9);
    expect(numbersFromText(price, "19.90")).toBe(19.9);
    expect(numbersFromText(price, "1.250")).toBe("1.250"); // 1250 or 1.25? stays text, so validation asks
  });

  it("reads page after page until one comes back short, so nothing old is missing", async () => {
    const all = Array.from({ length: 450 }, (_, i) => i);
    const calls: number[] = [];
    const got = await allPages(async (n: number, o: number) => (calls.push(o), all.slice(o, o + n)));
    expect(got).toHaveLength(450);
    expect(calls).toEqual([0, 200, 400]);
  });

  it("a domain tool's answer that is too long loses whole entries and stays valid JSON", () => {
    const text = fit({ dokumente: Array.from({ length: 300 }, (_, i) => ({ id: i, text: "x".repeat(400) })), anzahl: 300 });
    expect(text.length).toBeLessThanOrEqual(60_000);
    const data = JSON.parse(text);
    expect(data.dokumente.length).toBeLessThan(300);
    expect(data.note).toContain(`first ${data.dokumente.length} of 300 "dokumente"`);
  });
});
