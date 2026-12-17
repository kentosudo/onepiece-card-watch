import { describe, expect, it } from "vitest";
import { manYen, padDomain } from "./price-chart";

describe("グラフの目盛り", () => {
  it("1万円以上は「万」で表す", () => {
    expect(manYen(1257768)).toBe("126万");
    expect(manYen(85000)).toBe("8.5万");
    expect(manYen(9800)).toBe("9,800");
  });
  it("値が1つでも上下に余白をとる", () => {
    expect(padDomain([1200000, 1200000])).toEqual([1140000, 1260000]);
    expect(padDomain([100000, 200000])).toEqual([90000, 210000]);
  });
});
