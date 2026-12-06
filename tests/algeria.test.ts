import { describe, expect, it } from "vitest";
import { COMMUNES, COMMUNES_BY_WILAYA } from "../src/shared/data/communes";
import { WILAYAS } from "../src/shared/data/wilayas";

const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

describe("wilayas", () => {
  it("has the 69 wilayas with codes 1 to 69 and no duplicates", () => {
    expect(WILAYAS).toHaveLength(69);
    const codes = WILAYAS.map((w) => w.code).sort((a, b) => a - b);
    expect(codes).toEqual(Array.from({ length: 69 }, (_, i) => i + 1));
    expect(new Set(WILAYAS.map((w) => w.fr)).size).toBe(69);
  });

  it("names every wilaya in Arabic, French and English", () => {
    for (const w of WILAYAS) {
      expect(w.ar.trim().length).toBeGreaterThan(1);
      expect(w.fr.trim().length).toBeGreaterThan(1);
      expect(w.en.trim().length).toBeGreaterThan(1);
    }
  });

  it("is searchable in French and Arabic, ignoring case and accents", () => {
    const search = (query: string) => {
      const needle = fold(query.trim());
      return WILAYAS.filter((w) => fold(w.fr).includes(needle) || fold(w.ar).includes(needle) || w.en.toLowerCase().includes(needle));
    };
    expect(search("alger").map((w) => w.code)).toEqual(expect.arrayContaining([16]));
    expect(search("ALGER").length).toBeGreaterThan(0);
    expect(search("البليدة").map((w) => w.code)).toEqual(expect.arrayContaining([9]));
    expect(search("blida").map((w) => w.code)).toContain(9);
    expect(search("zzz")).toEqual([]);
  });
});

describe("communes", () => {
  it("has the full commune list, all attached to a real wilaya", () => {
    expect(COMMUNES.length).toBe(1541);
    const codes = new Set(WILAYAS.map((w) => w.code));
    for (const c of COMMUNES) expect(codes.has(c.w)).toBe(true);
  });

  it("has no duplicate commune inside a wilaya", () => {
    const seen = new Set<string>();
    for (const c of COMMUNES) {
      const key = `${c.w}::${fold(c.fr)}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
  });

  it("groups communes per wilaya and covers every wilaya", () => {
    for (let code = 1; code <= 69; code += 1) {
      const list = COMMUNES_BY_WILAYA.get(code) ?? [];
      expect(list.length).toBeGreaterThan(0);
      for (const c of list) expect(c.w).toBe(code);
    }
    const grouped = [...COMMUNES_BY_WILAYA.values()].reduce((sum, list) => sum + list.length, 0);
    expect(grouped).toBe(COMMUNES.length);
  });

  it("keeps Alger's communes, including Bab El Oued and Hydra", () => {
    const alger = (COMMUNES_BY_WILAYA.get(16) ?? []).map((c) => c.fr);
    expect(alger).toContain("Bab El Oued");
    expect(alger).toContain("Hydra");
    expect(alger.length).toBeGreaterThan(40);
  });

  it("filters communes by a typed search term inside one wilaya", () => {
    const list = COMMUNES_BY_WILAYA.get(16) ?? [];
    const matches = list.filter((c) => fold(c.fr).includes("hyd"));
    expect(matches.map((c) => c.fr)).toEqual(["Hydra"]);
    const arabic = list.filter((c) => c.ar.includes("حيدرة"));
    expect(arabic.map((c) => c.fr)).toEqual(["Hydra"]);
  });
});
