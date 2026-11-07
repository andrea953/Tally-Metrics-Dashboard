import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { mockupPreviewPlugin } from "./mockupPreviewPlugin.ts";

test("discovers nested TSX mockups but excludes private and hidden entries", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "mockup-discovery-"));
  try {
    const fixtures = [
      "Visible.tsx",
      "nested/Card.tsx",
      "_Private.tsx",
      "_private/Hidden.tsx",
      "nested/_Private.tsx",
      ".hidden/Hidden.tsx",
      ".Hidden.tsx",
      "nested/notes.ts",
    ];
    for (const file of fixtures) {
      const target = path.join(root, "src/components/mockups", file);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, "export default function Component() {}");
    }
    const plugin = mockupPreviewPlugin();
    plugin.configResolved({ root });
    await plugin.buildStart();
    const source = await readFile(path.join(root, "src/.generated/mockup-components.ts"), "utf8");
    assert.match(source, /"\.\/components\/mockups\/Visible\.tsx"/);
    assert.match(source, /"\.\/components\/mockups\/nested\/Card\.tsx"/);
    assert.equal((source.match(/\(\) => import\(/g) ?? []).length, 2);
    assert.doesNotMatch(source, /Private|Hidden|notes/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("generates an empty module map when the mockups directory is absent", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "mockup-discovery-"));
  try {
    const plugin = mockupPreviewPlugin();
    plugin.configResolved({ root });
    await plugin.buildStart();
    const source = await readFile(path.join(root, "src/.generated/mockup-components.ts"), "utf8");
    assert.match(source, /export const modules: ModuleMap = \{\n\n\};/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
