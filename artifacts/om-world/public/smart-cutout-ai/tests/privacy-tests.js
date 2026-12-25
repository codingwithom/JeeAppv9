import test from "node:test";
import assert from "node:assert/strict";
import { isAllowedUrl, isBinaryOrMediaPayload } from "../js/privacy.js";

test("blocks binary/media payloads from outbound requests", () => {
  assert.equal(isBinaryOrMediaPayload(new Uint8Array([1, 2, 3])), true);
  assert.equal(isBinaryOrMediaPayload(new ArrayBuffer(16)), true);
  assert.equal(isBinaryOrMediaPayload(new Blob(["img"])), true);
  assert.equal(isBinaryOrMediaPayload(new FormData()), true);
  assert.equal(isBinaryOrMediaPayload(null), false);
});

test("allows only same-origin, blob/data, and documented static model hosts", () => {
  assert.equal(isAllowedUrl("./models/model-registry.json", "https://example.com"), true);
  assert.equal(isAllowedUrl("blob:https://example.com/123", "https://example.com"), true);
  assert.equal(isAllowedUrl("https://storage.googleapis.com/mediapipe-models/a.tflite", "https://example.com"), true);
  assert.equal(isAllowedUrl("https://evil-upload-api.example.net/remove-bg", "https://example.com"), false);
  assert.equal(isAllowedUrl("https://api.remove.bg/v1.0/removebg", "https://example.com"), false);
});
