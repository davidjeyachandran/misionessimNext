import { describe, expect, it } from "vitest";
import { liveHosts, resolveMid, shareUrl, withMid } from "../../lib/analytics-subscriber";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
  };
}

describe("resolveMid", () => {
  it("takes the URL's ID and saves it", () => {
    const storage = memoryStorage({ mid: "old" });
    expect(resolveMid("?mid=abc123", () => storage)).toBe("abc123");
    expect(storage.data.mid).toBe("abc123");
  });

  it("falls back to the saved ID", () => {
    expect(resolveMid("?q=x", () => memoryStorage({ mid: "abc123" }))).toBe("abc123");
  });

  it("is null with neither", () => {
    expect(resolveMid("", () => memoryStorage())).toBeNull();
    expect(resolveMid("?mid=", () => memoryStorage())).toBeNull();
  });

  it("uses the URL's ID for this page when storage throws", () => {
    const blocked = () => {
      throw new Error("SecurityError");
    };
    expect(resolveMid("?mid=abc123", blocked)).toBe("abc123");
    expect(resolveMid("", blocked)).toBeNull();
  });

  it("uses the URL's ID when saving it throws", () => {
    const full = {
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    expect(resolveMid("?mid=abc123", () => full)).toBe("abc123");
  });
});

describe("withMid", () => {
  it("adds the ID to movilicemos links", () => {
    expect(withMid("https://movilicemos.org/recursos", "abc")).toBe("https://movilicemos.org/recursos?mid=abc");
    expect(withMid("https://cursos.movilicemos.org/", "abc")).toBe("https://cursos.movilicemos.org/?mid=abc");
    expect(withMid("https://movilicemos.org/x?a=1#top", "abc")).toBe("https://movilicemos.org/x?a=1&mid=abc#top");
  });

  it("leaves other links, a known ID, and no ID alone", () => {
    expect(withMid("https://www.youtube.com/watch?v=1", "abc")).toBe("https://www.youtube.com/watch?v=1");
    expect(withMid("https://movilicemos.org/?mid=zzz", "abc")).toBe("https://movilicemos.org/?mid=zzz");
    expect(withMid("https://movilicemos.org/", null)).toBe("https://movilicemos.org/");
    expect(withMid("mailto:a@b.org", "abc")).toBe("mailto:a@b.org");
  });
});

describe("shareUrl", () => {
  it("tags the shared link", () => {
    expect(shareUrl("https://misionessim.org/hermosos-pies/", "whatsapp")).toBe(
      "https://misionessim.org/hermosos-pies/?utm_source=whatsapp&utm_medium=share",
    );
  });
});

describe("liveHosts", () => {
  it("defaults to the live site", () => {
    expect(liveHosts(undefined)).toEqual(["misionessim.org", "www.misionessim.org"]);
    expect(liveHosts("")).toEqual(["misionessim.org", "www.misionessim.org"]);
  });

  it("can be replaced for local testing", () => {
    expect(liveHosts(" localhost, 127.0.0.1 ")).toEqual(["localhost", "127.0.0.1"]);
  });
});
