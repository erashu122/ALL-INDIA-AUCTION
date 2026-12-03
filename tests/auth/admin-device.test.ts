import assert from "node:assert/strict";
import test from "node:test";
import { describeDevice } from "../../lib/auth/device.ts";
import { createSessionToken, verifySessionToken } from "../../lib/auth/session-token.ts";

test("labels representative desktop, phone and tablet sessions without storing user agents", () => {
  assert.deepEqual(describeDevice("Mozilla/5.0 (Windows NT 10.0) Chrome/140.0.0.0 Edg/140.0.0.0"), {
    browser: "Edge", platform: "Windows", device: "Desktop or laptop",
  });
  assert.deepEqual(describeDevice("Mozilla/5.0 (Linux; Android 14) Chrome/140.0 Mobile Safari/537.36"), {
    browser: "Chrome", platform: "Android", device: "Phone",
  });
  assert.deepEqual(describeDevice("Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) Safari/605.1"), {
    browser: "Safari", platform: "iOS / iPadOS", device: "Tablet",
  });
});

test("signed admin sessions retain their corresponding database session ID", async () => {
  const secret = new TextEncoder().encode("test-secret-for-private-session-registry");
  const issuedAt = Date.now();
  const token = await createSessionToken(
    { id: "fixture", name: "Admin", email: "fixture@example.invalid", role: "ADMIN" },
    secret, Math.floor(issuedAt / 1000) + 300, issuedAt, "test-device-session",
  );
  assert.equal((await verifySessionToken(token, secret))?.sessionId, "test-device-session");
});
