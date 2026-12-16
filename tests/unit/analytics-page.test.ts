import { describe, expect, it } from "vitest";
import { contentGroup, eventParams, isMissionContent, pageParams } from "../../lib/analytics-page";

describe("contentGroup", () => {
  it.each([
    ["/", "inicio"],
    ["/blog/", "listado"],
    ["/blog/page/3/", "listado"],
    ["/blog/category/llamado/", "categoria"],
    ["/blog/category/llamado/page/2/", "categoria"],
    ["/blog/tag/misiones/", "categoria"],
    ["/blog/2024-01/un-articulo/", "articulo"],
    ["/revistavamos/", "listado"],
    ["/revistavamos/page/2/", "listado"],
    ["/revistavamos/vamos-45/", "revista"],
    ["/buscar/", "listado"],
    ["/sirve-con-sim/", "pagina"],
    ["/sirve-con-sim/gracias/", "pagina"],
    ["/hermosos-pies/gracias/", "pagina"],
    ["/privacidad/", "pagina"],
    ["/rebuild-vs-wordpress/", "otro"],
    ["/no-existe/", "otro"],
    ["/oracion/", "otro"],
  ])("%s → %s", (path, group) => {
    expect(contentGroup(path)).toBe(group);
  });

  it("works without the trailing slash", () => {
    expect(contentGroup("/revistavamos/vamos-45")).toBe("revista");
  });
});

describe("isMissionContent", () => {
  it("matches the agreed pages and their subpages", () => {
    expect(isMissionContent("/sirve-con-sim/")).toBe(true);
    expect(isMissionContent("/sirve-con-sim/gracias/")).toBe(true);
    expect(isMissionContent("/ora/")).toBe(true);
    expect(isMissionContent("/dar/")).toBe(true);
  });

  it("matches whole path segments only", () => {
    expect(isMissionContent("/oracion/")).toBe(false);
    expect(isMissionContent("/darnos/")).toBe(false);
  });

  it("leaves everything else out", () => {
    expect(isMissionContent("/")).toBe(false);
    expect(isMissionContent("/hermosos-pies/")).toBe(false);
    expect(isMissionContent("/blog/2024-01/llamado/")).toBe(false);
  });
});

describe("pageParams", () => {
  it("derives everything from the path by default", () => {
    expect(pageParams("/dar/")).toEqual({
      content_group: "pagina",
      content_category: "",
      resource_format: "",
      mission_content: "si",
    });
  });

  it("takes the edition from the page", () => {
    expect(pageParams("/blog/2024-01/un-articulo/", { category: "VAMOS 45" })).toMatchObject({
      content_group: "articulo",
      content_category: "VAMOS 45",
      mission_content: "no",
    });
  });

  it("lets a 404 say so, and a 404 is never mission content", () => {
    expect(pageParams("/sirve-con-sim/nada/", { group: "otro" })).toMatchObject({
      content_group: "otro",
      mission_content: "no",
    });
  });
});

describe("eventParams", () => {
  const page = pageParams("/sirve-con-sim/");

  it("adds the page's parameters to the event's", () => {
    expect(eventParams(page, { section: "related" })).toEqual({ ...page, section: "related" });
  });

  it("lets the event's own parameters win", () => {
    expect(eventParams(page, { content_group: "otro" }).content_group).toBe("otro");
  });

  it("sends the event's alone before any page_view", () => {
    expect(eventParams(null, { lead_type: "email" })).toEqual({ lead_type: "email" });
  });
});
