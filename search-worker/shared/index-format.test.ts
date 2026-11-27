import { describe, expect, it } from "vitest";
import {
  currentKey,
  decodeVectors,
  encodeVectors,
  indexKeys,
  l2normalize,
  rowCount,
  vectorRow,
} from "./index-format";

describe("vectors.bin", () => {
  it("round-trips rows through encode/decode", () => {
    const rows = [
      [0.5, -0.25, 1, 0],
      [0.125, 2, -3, 4.5],
    ];
    const bytes = encodeVectors(rows, 4);
    expect(bytes.byteLength).toBe(2 * 4 * 4);
    const flat = decodeVectors(bytes, 4);
    expect(rowCount(flat, 4)).toBe(2);
    expect(Array.from(vectorRow(flat, 1, 4))).toEqual(rows[1]);
  });

  it("writes little-endian float32", () => {
    const bytes = encodeVectors([[1]], 1);
    expect(Array.from(bytes)).toEqual([0x00, 0x00, 0x80, 0x3f]);
  });

  it("decodes from an unaligned view by copying", () => {
    const bytes = encodeVectors([[1, 2]], 2);
    const padded = new Uint8Array(bytes.byteLength + 1);
    padded.set(bytes, 1);
    expect(Array.from(decodeVectors(padded.subarray(1), 2))).toEqual([1, 2]);
  });

  it("decodes an aligned buffer without copying", () => {
    const bytes = encodeVectors([[1, 2]], 2);
    expect(decodeVectors(bytes, 2).buffer).toBe(bytes.buffer);
  });

  it("rejects rows of the wrong width and truncated files", () => {
    expect(() => encodeVectors([[1, 2, 3]], 2)).toThrow(/3 dims/);
    expect(() => decodeVectors(new Uint8Array(6), 2)).toThrow(/multiple of 8/);
  });
});

describe("l2normalize", () => {
  it("produces a unit vector", () => {
    const v = l2normalize([3, 4]);
    expect(v[0]).toBeCloseTo(0.6);
    expect(v[1]).toBeCloseTo(0.8);
  });

  it("leaves a zero vector as zeros", () => {
    expect(Array.from(l2normalize([0, 0]))).toEqual([0, 0]);
  });
});

describe("R2 keys", () => {
  it("lays out a version under its site", () => {
    expect(indexKeys("sim", "abc123")).toEqual({
      docs: "sim/abc123/docs.json",
      chunks: "sim/abc123/chunks.json",
      vectors: "sim/abc123/vectors.bin",
      keyword: "sim/abc123/keyword.bin",
    });
    expect(currentKey("historias")).toBe("historias/current.json");
  });
});
