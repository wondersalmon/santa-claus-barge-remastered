// Импорт приключения поверх незавершённого боя.
import assert from "node:assert/strict";
import test from "node:test";
import { startBattle } from "../scripts/battle.mjs";
import { ID, collection, installFoundry, root } from "./fixtures/foundry.mjs";
import { near, world } from "./fixtures/world.mjs";

// main.mjs берётся из сборки: там рядом лежат все его модули. При загрузке он ставит хуки, поэтому окружение нужно до импорта.
const { errors, warnings } = installFoundry();
const { guardImport, importLosses, importAdventure } = await import(
  "../" + root + "/scripts/main.mjs"
);

test("import over an unfinished battle is stopped, token losses are named", async () => {
  const D = foundry.applications.api.DialogV2;
  const { lower, room } = world([
    near("a"),
    near("b", 1300, { actorLink: true })
  ]);
  const pack = {
    pack: ID + ".adventure",
    scenes: [{ _id: lower.id }, { _id: "room" }, { _id: "absent" }]
  };
  assert.deepEqual(importLosses([pack, null]), {
    tokens: 2,
    heroes: 2,
    unlinked: 1
  });
  assert.equal(guardImport(pack), undefined);
  assert.match(
    warnings.pop(),
    /удалит все токены.*: 2, из них героев 2.*\(1\)/
  );
  await startBattle("room");
  assert.equal(guardImport(pack), false);
  assert.match(errors.pop(), /№7/);
  assert.equal(guardImport({ pack: "other.pack", scenes: [] }), undefined);
  assert.equal(
    guardImport(pack, {}, {}, { JournalEntry: [{}] }),
    undefined,
    "без сцен бой не страдает"
  );
  assert.equal(guardImport(pack, {}, {}, { Scene: [{}] }), false);
  {
    const results = [];
    let agree = false;
    foundry.utils.isEmpty = o => !Object.keys(o).length;
    game.packs = {
      get: () => ({
        getDocument: async () => ({
          ...pack,
          import: async () => {
            results.push(guardImport(pack, {}, {}, { Scene: [{}] }));
            return { created: {}, updated: {} };
          }
        })
      })
    };
    D.wait = async o =>
      o.buttons[0].callback(null, {
        form: { elements: { lose: { checked: agree } } }
      });
    warnings.length = 0;
    await importAdventure({ landing: false });
    assert.deepEqual(results, []);
    assert.match(warnings.pop(), /согласие/);
    agree = true;
    await importAdventure({ landing: false });
    assert.deepEqual(results, [undefined]);
    assert.equal(guardImport(pack), false, "согласие действует на один импорт");
    errors.length = 0;
  }
  lower.tokens = collection([]);
  room.tokens = collection([]);
  await room.unsetFlag(ID, "origin");
  warnings.length = 0;
  assert.equal(guardImport(pack), undefined);
  assert.equal(warnings.length, 0, "первый импорт без предупреждений");
});
