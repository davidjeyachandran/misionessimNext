import { describe, expect, it } from "vitest";
import { detectSpanish } from "./language";

const ES =
  "La iglesia de la ciudad envió a los misioneros para servir con amor a las familias del pueblo. " +
  "Como parte de su trabajo, el equipo visitó las escuelas y oró por los niños que estaban enfermos. " +
  "Fue una experiencia que cambió la vida de muchos, pero sobre todo la de los que se quedaron en el campo.";
const EN =
  "The church in the city sent the missionaries to serve the families of the village with love. " +
  "As part of their work, the team visited the schools and prayed for the children that were sick. " +
  "It was an experience that changed the lives of many, and it is still remembered by those who stayed.";
const FR =
  "L'église de la ville a envoyé des missionnaires pour servir les familles du village avec amour. " +
  "Dans le cadre de leur travail, l'équipe est allée dans les écoles et a prié pour les enfants qui sont malades. " +
  "Cette expérience a changé la vie de beaucoup, et nous ne l'oublions pas.";

describe("detectSpanish", () => {
  it("accepts Spanish prose", () => {
    const r = detectSpanish(ES);
    expect(r.ok).toBe(true);
    expect(r.lang).toBe("es");
  });

  it("rejects English and French prose", () => {
    expect(detectSpanish(EN)).toMatchObject({ ok: false, lang: "en" });
    expect(detectSpanish(FR)).toMatchObject({ ok: false, lang: "fr" });
  });

  it("accepts a short Spanish title and an empty text", () => {
    expect(detectSpanish("Discerniendo la voluntad de Dios").ok).toBe(true);
    expect(detectSpanish("").ok).toBe(true);
  });

  it("rejects a short text with clearly English function words", () => {
    expect(detectSpanish("The story of the well and the village").ok).toBe(false);
  });

  it("tolerates a few English words inside Spanish text", () => {
    expect(detectSpanish(`${ES} The end of the story, as they say, is for the reader.`).ok).toBe(true);
  });
});
