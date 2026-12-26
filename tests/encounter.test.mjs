// Столкновение и смена фазы Санты.
import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { encounter, nextPhase } from "../scripts/encounter.mjs";
import { ID, collection, doc, installFoundry } from "./fixtures/foundry.mjs";
import { near, world } from "./fixtures/world.mjs";

let errors, users;
beforeEach(() => {
  ({ errors, users } = installFoundry());
});
afterEach(() => {
  assert.equal(errors.length, 0, errors.join(";"));
});

test("new Santa phase resets temporary HP and legendary actions", async () => {
  const next = doc({
    id: "phase2",
    flags: { [ID]: { phase: 2 } },
    system: {
      attributes: { hp: { max: 126 } },
      resources: { legact: { spent: 0 } }
    },
    getTokenDocument: async () => ({ toObject: () => ({}) })
  });
  let change;
  const token = {
    actor: doc({ flags: { [ID]: { phase: 1 } } }),
    update: async (data, options) => {
      assert.equal(options.recursive, false);
      change = data;
      if (!cancelled) token.actorId = data.actorId;
    }
  };
  let cancelled = true;
  token.id = "santa";
  token.parent = { id: "phase-scene", tokens: collection([token]) };
  let renamed = 0;
  game.combat = {
    combatants: [
      {
        tokenId: "santa",
        sceneId: "phase-scene",
        update: async () => {
          renamed++;
        }
      }
    ]
  };
  game.actors = [next];
  canvas.tokens.controlled = [{ document: token }];
  users.activeGM.isSelf = false;
  await nextPhase();
  assert.equal(change, undefined);
  users.activeGM.isSelf = true;
  await nextPhase();
  assert.equal(renamed, 0, "трекер не меняется при отменённой смене токена");
  cancelled = false;
  await nextPhase();
  assert.equal(renamed, 1);
  assert.deepEqual(change.delta.system.attributes.hp, {
    value: 126,
    temp: 0,
    tempmax: 0
  });
  assert.equal(change.delta.system.resources.legact.spent, 0);
});

// Два запуска столкновения и второй ведущий дают один бой.
test("one encounter per command, active GM only", async () => {
  const D = foundry.applications.api.DialogV2;
  const { lower } = world([near("a"), near("b", 1300)]);
  game.combat = null;
  let made = 0;
  const added = [];
  globalThis.Combat = {
    create: async () => {
      made++;
      return (game.combat = {
        scene: lower,
        combatants: [],
        createEmbeddedDocuments: async (_, rows) => added.push(...rows)
      });
    }
  };
  users.activeGM.isSelf = false;
  await encounter();
  assert.equal(made, 0);
  users.activeGM.isSelf = true;
  await Promise.all([encounter(), encounter()]);
  assert.equal(made, 1);
  assert.equal(added.length, 2);
  game.combat = null;
  D.confirm = async () => {
    users.activeGM.isSelf = false;
    return true;
  };
  await encounter();
  assert.equal(made, 1, "ведущий сменился, пока окно было открыто");
});
