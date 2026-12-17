import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EN, formatPostDateEn } from "../../lib/i18n";
import { CATEGORY_EN } from "../../lib/translation/categories-en";

describe("formatPostDateEn", () => {
  it("formats in British day-month-year order", () => {
    expect(formatPostDateEn("2021-10-28T12:00:00Z")).toBe("28 October 2021");
  });

  it("is pinned to UTC, so a late-evening date does not slip a day", () => {
    expect(formatPostDateEn("2021-10-31T23:30:00Z")).toBe("31 October 2021");
    expect(formatPostDateEn("2021-11-01T00:30:00Z")).toBe("1 November 2021");
  });
});

describe("EN strings", () => {
  it("formats the pagination label", () => {
    expect(EN.pageOf(2, 7)).toBe("Page 2 of 7");
  });
});

describe("CATEGORY_EN", () => {
  it("maps every category used by a translated post", () => {
    const dir = path.join(process.cwd(), "content-en/posts");
    let files: string[] = [];
    try {
      files = readdirSync(dir).filter((f) => f.endsWith(".json"));
    } catch {
      return; // no translations checked in
    }
    const english = new Set(Object.values(CATEGORY_EN));
    const unknown = new Set<string>();
    for (const file of files) {
      const { post } = JSON.parse(readFileSync(path.join(dir, file), "utf8"));
      for (const c of (post.categories ?? []) as (string | { name?: string; title?: string })[]) {
        const name = typeof c === "string" ? c : (c.name ?? c.title);
        if (name && !english.has(name)) unknown.add(name);
      }
    }
    expect([...unknown]).toEqual([]);
  });

  it("has no two Spanish categories sharing an English name", () => {
    const names = Object.values(CATEGORY_EN);
    expect(new Set(names).size).toBe(names.length);
  });
});
