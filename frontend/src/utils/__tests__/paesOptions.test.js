import { describe, it, expect } from "vitest"
import { optionKey, optionText, sortOptionsByKey } from "../paesOptions"

describe("paesOptions", () => {
  it("reads key/content and id/text shapes", () => {
    expect(optionKey({ key: "A", content: "x" })).toBe("A")
    expect(optionKey({ id: "B", text: "y" })).toBe("B")
    expect(optionText({ key: "A", content: "x" })).toBe("x")
    expect(optionText({ id: "B", text: "y" })).toBe("y")
  })

  it("sorts scrambled keys into A-E order", () => {
    const input = [{ key: "A" }, { key: "C" }, { key: "D" }, { key: "B" }]
    expect(sortOptionsByKey(input).map((o) => o.key)).toEqual(["A", "B", "C", "D"])
  })

  it("does not mutate the input array", () => {
    const input = [{ key: "B" }, { key: "A" }]
    sortOptionsByKey(input)
    expect(input.map((o) => o.key)).toEqual(["B", "A"])
  })

  it("tolerates a missing options array", () => {
    expect(sortOptionsByKey(undefined)).toEqual([])
  })
})
