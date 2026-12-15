import { it, expect } from "vitest";
import { ANIMAL_BY_ID } from "@/data/animals";
import { LOOKS } from "@/data/looks";
it("every look names a real animal", () => {
  const bad = Object.keys(LOOKS).filter((k) => !ANIMAL_BY_ID[k]);
  expect(bad).toEqual([]);
});
