// Подсветка зон Sequencer.
import assert from "node:assert/strict";
import test from "node:test";
import { clearStaleWarnings } from "../scripts/animation.mjs";
import { installFoundry } from "./fixtures/foundry.mjs";

test("stale warnings, live areas, unrelated effects and GM authority", async () => {
  const { users } = installFoundry();
  const removedWarnings = [];
  const fxScene = {
    id: "room44",
    regions: new Map([
      ["pending", { getFlag: () => ({ active: false }) }],
      ["circle", { getFlag: () => ({ active: true }) }]
    ])
  };
  globalThis.Sequencer = {
    EffectManager: {
      getEffects: () =>
        [
          "other",
          "bsk-telegraph-pending",
          "bsk-telegraph-old",
          "bsk-telegraph-old",
          "bsk-telegraph-circle"
        ].map(name => ({ data: { name } })),
      endEffects: async opts => removedWarnings.push(opts)
    }
  };
  users.activeGM.isSelf = false;
  await clearStaleWarnings(fxScene);
  assert.equal(removedWarnings.length, 0);
  users.activeGM.isSelf = true;
  await clearStaleWarnings(fxScene);
  assert.deepEqual(removedWarnings, [
    { name: "bsk-telegraph-old", sceneId: "room44" },
    { name: "bsk-telegraph-circle", sceneId: "room44" }
  ]);
  delete globalThis.Sequencer;
});
