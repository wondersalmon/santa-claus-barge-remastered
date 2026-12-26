// Ремонт Распределителя: порог, перенос в мастерскую и восстановление хитов.
import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { deploy } from "../scripts/deployment.mjs";
import { initDistributor } from "../scripts/distributor.mjs";
import { repairAmount, retreat } from "../scripts/workshop.mjs";
import {
  ID,
  adventureScenes,
  doc,
  installFoundry,
  sceneOf
} from "./fixtures/foundry.mjs";

let callbacks,
  errors,
  shop,
  home,
  deck,
  machine,
  machineHP,
  sizesBefore,
  confirmations;
beforeEach(async () => {
  ({ callbacks, errors } = installFoundry());
  const scenes = adventureScenes();
  shop = sceneOf(scenes, 7);
  home = sceneOf(scenes, 44);
  deck = scenes[1];
  for (const room of [7, 44])
    for (const target of ["battle", "deck"]) await deploy(room, target);
  canvas.scene = home;
  for (const s of [shop, home, deck]) {
    s.levels.contents = s.levels;
    s.regions = [];
    for (const token of s.tokens) {
      token.parent = s;
      token.update = async u => {
        if ("flags." + ID + ".-=away" in u) await token.unsetFlag(ID, "away");
        if ("flags." + ID + ".away" in u)
          await token.setFlag(ID, "away", u["flags." + ID + ".away"]);
        if ("hidden" in u) token.hidden = u.hidden;
      };
    }
  }
  machine = home.tokens.find(q => q.name === "Распределитель");
  machine.actor = { system: { attributes: { hp: { value: 142, max: 222 } } } };
  machineHP = machine.actor.system.attributes.hp;
  sizesBefore = [shop.tokens.length, deck.tokens.length];
  confirmations = 0;
});
afterEach(() => {
  assert.equal(errors.length, 0, errors.join(";"));
});

test("repair amount: one HP per minute up to the maximum", () => {
  assert.equal(repairAmount(100, 159, 140, 222), 0);
  assert.equal(repairAmount(100, 280, 140, 222), 3);
  assert.equal(repairAmount(100, 700, 221, 222), 1);
});

test("retreat needs 80 lost HP and a confirmation", async () => {
  foundry.applications.api.DialogV2.confirm = async () => {
    confirmations++;
    return true;
  };
  for (const value of [222, 143]) {
    machineHP.value = value;
    await retreat(machine);
    assert.deepEqual([shop.tokens.length, deck.tokens.length], sizesBefore);
  }
  assert.equal(confirmations, 0);
  machineHP.value = 141;
  foundry.applications.api.DialogV2.confirm = async () => {
    confirmations++;
    return false;
  };
  await retreat(machine);
  assert.equal(confirmations, 1);
  machineHP.value = 142;
  foundry.applications.api.DialogV2.confirm = async () => {
    machineHP.value = 143;
    return true;
  };
  await retreat(machine);
  assert.deepEqual([shop.tokens.length, deck.tokens.length], sizesBefore);
  assert(!machine.hidden);
  assert.equal(errors.length, 0, errors.join(";"));
});

test("cancelled copy or hiding restores both originals and removes repair copies", async ctx => {
  ctx.mock.method(console, "error", () => {});
  const addRepair = deck.createEmbeddedDocuments;
  deck.createEmbeddedDocuments = async () => [];
  assert.equal(await retreat(machine), false);
  assert(!machine.hidden);
  assert.deepEqual([shop.tokens.length, deck.tokens.length], sizesBefore);
  deck.createEmbeddedDocuments = addRepair;
  const deckBoss = deck.tokens.find(
    q => q.getFlag(ID, "mob") === machine.getFlag(ID, "mob")
  );
  const previousHidden = deckBoss.hidden;
  machine.update = async () => undefined;
  assert.equal(await retreat(machine), false);
  assert.deepEqual([shop.tokens.length, deck.tokens.length], sizesBefore);
  assert.equal(deckBoss.hidden, previousHidden);
  assert(!deckBoss.getFlag(ID, "away"));
  assert(!machine.hidden);
});

test("workshop transfer", async () => {
  assert(await retreat(machine));
  assert(machine.hidden);
  for (const s of [shop, deck])
    assert(s.tokens.some(q => q.getFlag(ID, "repair")?.hp === 142));
  assert.equal(errors.length, 0, errors.join(";"));
});

test("repair threshold, new HP object and interruption after 1 damage", async () => {
  // хуки мастерской ставит сам Распределитель
  initDistributor();
  const repairToken = doc({
    id: "repair-test",
    parent: shop,
    flags: { [ID]: { repair: { hp: 142, start: 0 }, mob: "test" } }
  });
  const repairStats = { hp: { value: 142, max: 222 } };
  repairToken.actor = doc({
    isToken: true,
    token: repairToken,
    flags: { [ID]: { boss: true } },
    system: { attributes: repairStats }
  });
  // Хиты и отметка времени приходят одной записью токена.
  const repairWrites = [];
  let repairBlocked = false;
  foundry.documents = {
    modifyBatch: async ops => {
      repairWrites.push(
        ops.map(
          o =>
            o.documentName +
            ":" +
            Object.keys(o.updates[0]).filter(k => k !== "_id")
        )
      );
      assert.equal(ops[0].parent, repairToken);
      assert.equal(ops[1].parent, shop);
      if (!repairBlocked)
        repairStats.hp = {
          ...repairStats.hp,
          value: ops[0].updates[0]["system.attributes.hp.value"]
        };
      await repairToken.update(ops[1].updates[0]);
    }
  };
  repairToken.update = async u => {
    if ("flags." + ID + ".repair" in u)
      await repairToken.setFlag(ID, "repair", u["flags." + ID + ".repair"]);
    if ("flags." + ID + ".-=repair" in u)
      await repairToken.unsetFlag(ID, "repair");
    if ("flags." + ID + ".lastStand" in u)
      await repairToken.setFlag(
        ID,
        "lastStand",
        u["flags." + ID + ".lastStand"]
      );
  };
  shop.tokens.push(repairToken);
  callbacks.createToken(repairToken);
  await callbacks.updateWorldTime(59);
  assert.equal(repairStats.hp.value, 142);
  repairBlocked = true;
  await callbacks.updateWorldTime(60);
  assert.equal(repairStats.hp.value, 142);
  assert.deepEqual(repairToken.getFlag(ID, "repair"), { hp: 142, start: 0 });
  repairBlocked = false;
  await callbacks.updateWorldTime(60);
  assert.deepEqual(repairToken.getFlag(ID, "repair"), { hp: 143, start: 60 });
  assert.equal(repairStats.hp.value, 143);
  assert.deepEqual(
    repairWrites,
    [1, 2].map(() => [
      "Actor:system.attributes.hp.value",
      "Token:flags." + ID + ".repair"
    ])
  );
  repairStats.hp.value--;
  await callbacks.updateActor(repairToken.actor, {
    system: { attributes: { hp: { value: 142 } } }
  });
  await callbacks.updateWorldTime(120);
  assert.equal(repairStats.hp.value, 142);
  assert(repairToken.getFlag(ID, "lastStand"));
});
