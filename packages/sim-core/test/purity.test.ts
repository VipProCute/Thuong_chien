import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const banned = ["Date.now", "Math.random", "new Date(", "fetch(", "node:fs", "node:http", "process.env"];
const src = join(import.meta.dirname, "../src");

test("sim-core source is pure", () => {
  const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts"));
  const hits = files.flatMap((f) => {
    const text = readFileSync(join(src, f), "utf8");
    return banned.filter((b) => text.includes(b)).map((b) => `${f}: ${b}`);
  });
  expect(hits).toEqual([]);
});
