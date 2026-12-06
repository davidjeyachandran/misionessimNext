import { describe, expect, it } from "vitest";
import { courseFromUrl, journeyStep, leadFromThankYou, leadFromUrl, trackParams } from "../../lib/analytics-journey";
import { pageParams } from "../../lib/analytics-page";

describe("journeyStep", () => {
  const dar = pageParams("/dar/");
  const article = pageParams("/blog/2024-01/x/");

  it("is a mission step from a non-mission page in the same tab", () => {
    expect(journeyStep({ mission: "no", route: "/blog/2024-01/x/" }, dar, "/dar/")).toEqual({
      missionStepFrom: "/blog/2024-01/x/",
      store: { mission: "si", route: "/dar/" },
    });
  });

  it("is not on a tab's first page", () => {
    expect(journeyStep({ mission: null, route: null }, dar, "/dar/").missionStepFrom).toBeNull();
  });

  it("is not between two mission pages", () => {
    expect(journeyStep({ mission: "si", route: "/ora/" }, dar, "/dar/").missionStepFrom).toBeNull();
  });

  it("is not when arriving on other content", () => {
    expect(journeyStep({ mission: "no", route: "/" }, article, "/blog/2024-01/x/")).toEqual({
      missionStepFrom: null,
      store: { mission: "no", route: "/blog/2024-01/x/" },
    });
  });
});

describe("courseFromUrl", () => {
  it("names the online courses", () => {
    expect(courseFromUrl(new URL("https://cursos.movilicemos.org/curso/x"))).toBe("cursos-movilicemos");
    expect(courseFromUrl(new URL("https://movilicemos.org/curso-vamos/intro"))).toBeNull();
  });
});

describe("leadFromUrl", () => {
  it("counts the giving page", () => {
    expect(leadFromUrl(new URL("https://www.simusa.org/es-donar?fund-code=P090588"))).toBe("donar");
    expect(leadFromUrl(new URL("https://www.simusa.org/"))).toBeNull();
    expect(leadFromUrl(new URL("https://misionessim.org/dar/"))).toBeNull();
  });
});

describe("leadFromThankYou", () => {
  const host = "misionessim.org";

  it("counts a redirect from the form service", () => {
    expect(leadFromThankYou("/sirve-con-sim/gracias/", "https://api.web3forms.com/", host)).toBe("sirve_con_sim");
    expect(leadFromThankYou("/hermosos-pies/gracias/", "", host)).toBe("hermosos_pies");
  });

  it("does not count a visit from this site", () => {
    expect(leadFromThankYou("/sirve-con-sim/gracias/", "https://misionessim.org/sirve-con-sim/", host)).toBeNull();
  });

  it("ignores other pages", () => {
    expect(leadFromThankYou("/sirve-con-sim/", "https://api.web3forms.com/", host)).toBeNull();
  });
});

describe("trackParams", () => {
  it("snake-cases data-track-* attributes", () => {
    expect(
      trackParams({
        track: "share",
        trackMethod: "whatsapp",
        trackContentType: "pagina",
        trackItemId: "/hermosos-pies/",
        trackSection: "related",
        other: "x",
        trackEmpty: "",
      }),
    ).toEqual({ method: "whatsapp", content_type: "pagina", item_id: "/hermosos-pies/" });
  });

  it("keeps the revista's one-word parameters as they were", () => {
    expect(trackParams({ track: "revista_pdf_click", trackLocation: "cover", trackEdition: "vamos-45" })).toEqual({
      location: "cover",
      edition: "vamos-45",
    });
  });
});
