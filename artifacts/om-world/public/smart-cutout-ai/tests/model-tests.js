import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chooseRoute } from "../js/ai/model-router.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("model-registry.json has verified licenses and required fields", () => {
  const raw = fs.readFileSync(path.resolve(__dirname, "../models/model-registry.json"), "utf8");
  const reg = JSON.parse(raw);
  assert.ok(Array.isArray(reg.models) && reg.models.length >= 4);
  for (const m of reg.models) {
    assert.ok(m.id && m.name && m.license && m.limitations);
    assert.ok(Array.isArray(m.supportedSubjects) && m.supportedSubjects.length > 0);
  }
});

test("model-router selects distinct engines for human, animal, object, and logo", () => {
  const hwGpu = { webgpuAvailable: true };
  const hwCpu = { webgpuAvailable: false };
  assert.equal(chooseRoute({ subject: "human", hardware: hwGpu }).engine, "human");
  assert.equal(chooseRoute({ subject: "human", hardware: hwGpu }).delegate, "GPU");
  assert.equal(chooseRoute({ subject: "human", hardware: hwCpu }).delegate, "CPU");
  assert.equal(chooseRoute({ subject: "animal", hardware: hwGpu }).engine, "animal");
  assert.equal(chooseRoute({ subject: "object", hardware: hwGpu }).engine, "object");
  assert.equal(chooseRoute({ subject: "logo", hardware: hwGpu }).engine, "logo-cv");
});
