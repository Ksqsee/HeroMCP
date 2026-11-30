import { describe, expect, it } from "vitest";
import { allPages, buildPositions, employee, gross, resolveDocumentType } from "../src/domain";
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
  it("gross prices become the net price HERO wants, so that the total is the amount asked for", () => {
    const [a, b] = buildPositions([
      { name: "Anfahrt", unit: "pauschal", quantity: 1, unit_price: 119 },
      { name: "Buch", unit: "Stk", quantity: 2, unit_price: 10.7, vat_percent: 7 },
    ], true);
    expect(a.add_product_position.net_price).toBeCloseTo(100, 10);
    expect(b.add_product_position.net_price).toBeCloseTo(10, 10);
    // 1.500 + 4 x 249 gross: dividing each price by 1.19 gives 2.495,99. The net total must be 2.097,48.
    const lines = buildPositions([
      { name: "Montage", unit: "pauschal", quantity: 1, unit_price: 1500 },
      { name: "Rollo", unit: "Stk", quantity: 4, unit_price: 249 },
    ], true);
    const net = lines.reduce((sum: number, l: any) => sum + Math.round(l.add_product_position.quantity * l.add_product_position.net_price * 100), 0);
    expect(net).toBe(209748);
    expect((lines as any).expectedGross).toBe(2496);
    expect(buildPositions([{ name: "x", unit: "Stk", quantity: 1, unit_price: 119 }], false)[0].add_product_position.net_price).toBe(119);
  });

  it("an employee is found by name, and a wrong or ambiguous name lists who there is", () => {
    const staff = { employees: [{ name: "Max Meier", partner_id: 1, user_id: 11 }, { name: "Max Schulz", partner_id: 2, user_id: 12 }] };
    expect(employee(staff, "schulz").partner_id).toBe(2);
    expect(employee(staff, "max meier").user_id).toBe(11);
    expect(() => employee(staff, "Max")).toThrow("nicht eindeutig");
    expect(() => employee(staff, "Anna")).toThrow("Max Meier, Max Schulz");
  });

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
