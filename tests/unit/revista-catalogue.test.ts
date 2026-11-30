import { describe, expect, it } from "vitest";
import { buildRevistaCatalogue, isRevistaReleased } from "../../lib/content/revista-catalogue";

describe("published Revista catalogue", () => {
  it("keeps the newest edition at the base path when stored slugs collide", () => {
    const catalogue = buildRevistaCatalogue([
      {
        id: "oracion-2010",
        slug: "/la-oracion",
        title: "La Oración",
        fecha: "2010-01-01T00:00:00Z",
      },
      {
        id: "oracion-2014",
        slug: "/la-oracion",
        title: "La Oración",
        fecha: "2014-01-01T00:00:00Z",
      },
    ]);

    expect(catalogue.map((revista) => revista.slug)).toEqual([
      "la-oracion",
      "la-oracion-2010",
    ]);
  });
});

describe("isRevistaReleased", () => {
  const now = new Date("2026-11-30T15:00:00Z");

  it("lists editions whose Fecha has arrived", () => {
    expect(isRevistaReleased("2026-11-01T00:00:00Z", now)).toBe(true);
    expect(isRevistaReleased("2026-11-30", now)).toBe(true);
  });

  it("holds back editions whose Fecha is still to come", () => {
    expect(isRevistaReleased("2026-12-01T00:00:00Z", now)).toBe(false);
    expect(isRevistaReleased("2026-12-01", now)).toBe(false);
  });

  it("never hides an edition with no readable Fecha", () => {
    expect(isRevistaReleased("", now)).toBe(true);
    expect(isRevistaReleased("not a date", now)).toBe(true);
  });
});
