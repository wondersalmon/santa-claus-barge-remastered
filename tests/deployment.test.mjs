// Расстановка жителей кнопкой из журнала и командой.
import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { deploy, initDeployment } from "../scripts/deployment.mjs";
import { adventureScenes, installFoundry } from "./fixtures/foundry.mjs";

let errors, warnings, users, scenes;
beforeEach(() => {
  ({ errors, warnings, users } = installFoundry());
  scenes = adventureScenes();
});
afterEach(() => {
  assert.equal(errors.length, 0, errors.join(";"));
});

test("journal text becomes a deploy button", () => {
  initDeployment();
  const enricher = CONFIG.TextEditor.enrichers[0];
  const b = enricher.enricher(enricher.pattern.exec("@BskPlace[44,battle]"));
  assert.equal(b.tag, "button");
  assert.equal(b.dataset.room, "44");
  assert.equal(b.dataset.target, "battle");
});

test("only the active GM deploys, a double command places tokens once", async () => {
  game.user.isGM = false;
  await deploy(0, "deck");
  assert.equal(scenes[0].tokens.length, 0);
  game.user.isGM = true;
  users.activeGM.isSelf = false;
  await deploy(0, "deck");
  assert.equal(scenes[0].tokens.length, 0);
  users.activeGM.isSelf = true;
  await Promise.all([deploy(0, "deck"), deploy(0, "deck")]);
  assert.equal(scenes[0].tokens.length, 10);
});

// Номер строкой из макроса работает как число, мусор отклоняется без исключения.
test("group number from a macro, unknown group", async () => {
  await deploy(0, "deck");
  await deploy("0", "deck");
  assert.equal(scenes[0].tokens.length, 10);
  assert.equal(warnings.length, 0);
  await deploy("x", "deck");
  assert.deepEqual(warnings, ["Нет такой группы."]);
});
