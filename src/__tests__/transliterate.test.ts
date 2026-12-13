import { describe, expect, it } from "vitest";
import { romanizeLine } from "../lib/transliterate";

describe("romanizeLine", () => {
  it("returns null for plain Latin text", () => {
    expect(romanizeLine("Hello world, keep coding!")).toBeNull();
  });

  it("romanizes Korean Hangul syllables offline", () => {
    expect(romanizeLine("사랑해")).toBe("saranghae");
  });

  it("romanizes Japanese Hiragana and Katakana offline", () => {
    expect(romanizeLine("ありがとう")).toBe("arigatou");
    expect(romanizeLine("トウキョウ")).toBe("toukyou");
  });

  it("romanizes Cyrillic offline", () => {
    expect(romanizeLine("Привет")).toBe("Privet");
  });
});
