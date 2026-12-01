import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { test } from "node:test";

test("cross-desk reload proof runs on loopback when CROSS_DESK_E2E=1", async (t) => {
  if (process.env.CROSS_DESK_E2E !== "1") {
    t.skip("Set CROSS_DESK_E2E=1 to run the loopback reload proof");
    return;
  }
  const child = spawn("node", ["scripts/cross-desk-reload.mjs"], { stdio: "inherit" });
  const code = await new Promise((resolve) => child.on("exit", resolve));
  assert.equal(code, 0);
});
