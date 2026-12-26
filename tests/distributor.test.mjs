// Распределитель: зоны, заряды, урон, антимагия и задача.
import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import {
  distributor,
  initDistributor,
  shapeData,
  targets
} from "../scripts/distributor.mjs";
import {
  ID,
  adv,
  collection,
  doc,
  installFoundry
} from "./fixtures/foundry.mjs";

let callbacks, errors, warnings, users;
let boss, t, victim, hp, sc, fighters, damage, save;
let reports, previews, rollMessages, targetLists;

async function applyDamage(parts, opts) {
  const [part] = parts;
  assert(part.properties instanceof Set);
  assert(opts.isDelta);
  assert(["bludgeoning", "fire"].includes(part.type));
  damage++;
  const absorbed = Math.min(hp.temp, part.value);
  hp.temp -= absorbed;
  hp.value = Math.max(0, hp.value - part.value + absorbed);
}

// Арена: Распределитель 4 × 4 и герой, который стоит во всех зонах
beforeEach(() => {
  ({ callbacks, errors, warnings, users } = installFoundry());
  boss = structuredClone(adv.actors.find(a => a.flags[ID]?.boss));
  reports = [];
  previews = [];
  rollMessages = [];
  targetLists = [];
  damage = 0;
  save = 10;
  Roll.prototype.toMessage = async data => {
    rollMessages.push(data);
  };
  ChatMessage.create = async data => {
    if (data.whisper) reports.push(data);
  };
  foundry.applications.api.DialogV2.prompt = async () => {
    throw Error("Unexpected size prompt");
  };
  hp = { value: 80, temp: 6, tempmax: 0, damage: 0 };
  victim = doc({
    id: "v",
    uuid: "v",
    width: 1,
    height: 1,
    elevation: 0,
    name: "Hero",
    actor: {
      system: { attributes: { hp } },
      applyDamage,
      rollSavingThrow: async () => [{ total: save }]
    }
  });
  t = doc({
    id: "boss",
    uuid: "boss",
    x: 0,
    y: 0,
    width: 4,
    height: 4,
    actor: doc({ flags: boss.flags, system: boss.system })
  });
  let count = 0;
  sc = {
    id: "sc",
    grid: { size: 100, distance: 5 },
    regions: [doc({ id: "unrelated" })],
    tokens: collection([t, victim]),
    createEmbeddedDocuments: async (_, data) =>
      data.map(d => {
        const r = doc({
          ...d,
          id: String(++count),
          parent: sc,
          behaviors: [],
          createEmbeddedDocuments: async (type, rows) => {
            assert.equal(type, "RegionBehavior");
            r.behaviors.push(...rows);
          },
          tokens: new Set([victim, t]),
          testPoint: p => p.x < 500,
          update: async u => (r.flags[ID].zone = u["flags." + ID + ".zone"])
        });
        sc.regions.push(r);
        return r;
      }),
    updateEmbeddedDocuments: async (type, rows) => {
      assert.equal(type, "Region");
      for (const q of rows)
        sc.regions.find(r => r.id === q._id).flags[ID].zone =
          q["flags." + ID + ".zone"];
    },
    deleteEmbeddedDocuments: async (_, ids) => {
      for (const r of sc.regions)
        if (ids.includes(r.id)) callbacks.deleteRegion(r);
      sc.regions = sc.regions.filter(r => !ids.includes(r.id));
    }
  };
  t.parent = victim.parent = sc;
  Object.assign(canvas, {
    scene: sc,
    tokens: {
      controlled: [{ document: t }],
      setTargets: ids => targetLists.push(ids)
    },
    regions: {
      placeRegion: async d => {
        previews.push(d.shapes[0]);
        return { toObject: () => d };
      }
    }
  });
  initDistributor();
  canvas.tokens.get = id => sc.tokens.get(id);
});
afterEach(() => {
  assert.equal(errors.length, 0, errors.join(";"));
});

// Бой начинается с хода Распределителя
function startCombat(round = 1) {
  doc(victim.actor);
  fighters = collection(
    [t, victim].map(token => ({
      id: "q" + token.id,
      tokenId: token.id,
      sceneId: sc.id,
      token
    }))
  );
  game.combat = {
    id: "combat",
    scene: sc,
    started: true,
    round,
    turn: 0,
    combatant: fighters[0],
    combatants: fighters
  };
  CONFIG.RegionBehavior = { dataModels: { "dnd5e.antimagic": class {} } };
}
const state = (round, turn) => ({
  round,
  turn,
  combatantId: fighters[turn].id,
  tokenId: fighters[turn].tokenId
});
async function turn(round, index) {
  const c = game.combat,
    prev = state(c.round, c.turn);
  Object.assign(c, { round, turn: index, combatant: fighters[index] });
  await callbacks.combatTurnChange(c, prev, state(round, index));
}

for (const type of ["line", "cone"]) {
  test(`${type} preview and confirmed origin stay on the token edge`, async () => {
    Object.assign(t, { x: 37, y: 61 });
    canvas.regions.placeRegion = async (data, { onMove }) => {
      const model = { ...data.shapes[0], rotation: 45 };
      const shape = {
        move(point, options) {
          assert.equal(options?.snap ?? false, false);
          Object.assign(model, point);
        }
      };
      for (const [position, edge] of [
        [
          { x: 500, y: 520 },
          { x: 437, y: 461 }
        ],
        [
          { x: 420, y: 300 },
          { x: 437, y: 300 }
        ],
        [
          { x: 20, y: 123 },
          { x: 37, y: 123 }
        ],
        [
          { x: 200, y: 0 },
          { x: 200, y: 61 }
        ]
      ]) {
        assert.equal(onMove({ shape, position, snap: true }), false);
        assert.deepEqual({ x: model.x, y: model.y }, edge);
      }
      return { toObject: () => ({ shapes: [model] }) };
    };
    await distributor("charge", null, type);
    assert.deepEqual(sc.regions[1].shapes[0], {
      ...shapeData(type, type === "line" ? 30 : 40, 20),
      x: 200,
      y: 61,
      rotation: 45
    });
    assert.deepEqual(warnings, []);
  });
}

test("ranged zones still use normal placement and enforce 60 feet", async () => {
  canvas.regions.placeRegion = async (data, options) => {
    assert.deepEqual(options, { create: false });
    return { toObject: () => ({ shapes: [{ ...data.shapes[0], x: 1602 }] }) };
  };
  await distributor("charge", null, "circle");
  assert.equal(sc.regions.length, 1);
  assert.match(warnings.at(-1), /60 футов/);
});

test("charges, one roll for all lines, hidden target, temporary HP and private report", async () => {
  victim.hidden = true;
  await distributor("charge", null, "line");
  await distributor("charge", null, "line");
  await distributor("charge", null, "cone");
  await distributor("charge", null, "circle");
  assert.equal(sc.regions.length, 4);
  users.activeGM.isSelf = false;
  await distributor("hit", null, "line");
  assert.equal(rollMessages.length, 0);
  assert.equal(sc.regions.length, 4);
  users.activeGM.isSelf = true;
  await distributor("hit", null, "line");
  assert.equal(damage, 1);
  assert.deepEqual(targetLists, [[]]);
  assert.doesNotMatch(rollMessages[0].flavor, /Hero/);
  assert.match(reports[0].content, /Hero/);
  victim.hidden = false;
  assert.equal(hp.value, 52);
  assert.equal(hp.temp, 0);
  assert.deepEqual(reports[0].whisper, ["gm"]);
  assert.match(reports[0].content, /80 → 52.*6 → 0/);
  assert.equal(sc.regions.length, 2);
  await distributor("clear");
  assert.equal(sc.regions[0].id, "unrelated");
});

test("circle and square: antimagic, puzzle, open menu, linked spell, immunity", async () => {
  startCombat();
  await distributor("charge", null, "circle");
  await distributor("charge", null, "square");
  await distributor("hit");
  assert.equal(sc.regions.length, 3);
  await turn(1, 1);
  await turn(2, 0);
  assert.equal(sc.regions.length, 2);
  assert(victim.getFlag(ID, "puzzle"));
  assert(sc.regions[1].flags[ID].zone.active);
  assert.equal(callbacks.preUpdateToken(victim, { x: 3000 }), false);
  assert.equal(
    callbacks.preMoveToken(victim, { destination: { x: 3000 } }),
    false
  );
  assert.equal(sc.regions[1].behaviors[0].type, "dnd5e.antimagic");
  assert.equal(
    callbacks.preMoveToken(victim, { destination: { x: 100 } }),
    undefined
  );
  const selected = canvas.tokens.controlled;
  canvas.tokens.controlled = [];
  victim.actor.getActiveTokens = () => [victim];
  assert.equal(
    callbacks["dnd5e.preUseActivity"]({
      item: { type: "spell", actor: victim.actor }
    }),
    false
  );
  canvas.tokens.controlled = selected;
  const D = foundry.applications.api.DialogV2;
  let close;
  D.prompt = () =>
    new Promise(resolve => {
      close = resolve;
    });
  t.actor.system.resources.legact.spent = 1;
  t.actor.update = async data => {
    t.actor.system.resources.legact.spent =
      data["system.resources.legact.spent"];
  };
  const menu = distributor("menu");
  save = 18;
  await turn(2, 1);
  await turn(3, 0);
  assert.equal(sc.regions.length, 1);
  assert.equal(t.actor.system.resources.legact.spent, 0);
  // закрытое меню ничего не записывает: любое изменение актёра даст ошибку
  delete t.actor.update;
  close(null);
  await menu;
  assert.equal(sc.regions.length, 1);
  assert.equal(victim.getFlag(ID, "immune"), 3700);
  assert.equal(callbacks.preUpdateToken(victim, { x: 3000 }), undefined);
  // круг и квадрат урона не наносят
  assert.equal(damage, 0);
  assert.equal(reports.length, 0);
});

test("circle ends after changed initiative, removed or skipped boss", async () => {
  startCombat(3);
  const c = game.combat;
  const circle = () =>
    sc.createEmbeddedDocuments("Region", [
      {
        flags: {
          [ID]: {
            zone: { active: true, owner: t.id, combat: c.id, round: 2, turn: 0 }
          }
        }
      }
    ]);
  await circle();
  await callbacks.deleteCombatant({ ...fighters[0], parent: c });
  assert.equal(sc.regions.length, 1);
  await circle();
  await callbacks.combatTurnChange(
    c,
    { round: 2, turn: 1 },
    { round: 3, turn: 1 }
  );
  assert.equal(sc.regions.length, 1);
  await circle();
  c.turns = [fighters[1], fighters[0]];
  await callbacks.combatTurnChange(
    c,
    { round: 2, turn: 1 },
    { round: 3, turn: 0 }
  );
  assert.equal(sc.regions.length, 2);
  await callbacks.combatTurnChange(
    c,
    { round: 3, turn: 0 },
    { round: 3, turn: 1 }
  );
  assert.equal(sc.regions.length, 1);
});

// Задерживаем предпросмотр до следующего участника.
test("delayed boss turn", async () => {
  startCombat(3);
  const c = game.combat;
  let cancel;
  canvas.regions.placeRegion = () =>
    new Promise(resolve => {
      cancel = resolve;
    });
  await sc.createEmbeddedDocuments("Region", [
    {
      flags: {
        [ID]: {
          zone: {
            active: false,
            owner: t.id,
            combat: c.id,
            round: 2,
            turn: 0,
            shape: "circle"
          }
        }
      }
    }
  ]);
  const preview = distributor("charge", null, "line");
  const pending = callbacks.combatTurnChange(c, state(2, 1), state(3, 0));
  Object.assign(c, { combatant: fighters[1], turn: 1 });
  cancel(null);
  await preview;
  await pending;
  assert.equal(sc.regions.at(-1).getFlag(ID, "zone").active, true);
});

test("unlinked combat and legacy circles", async () => {
  startCombat(3);
  game.combat.scene = null;
  for (let i = 0; i < 2; i++) {
    await distributor("charge", null, "circle");
    const z = sc.regions.at(-1).flags[ID].zone;
    assert.equal(z.combat, "combat");
    Object.assign(z, { combat: null, round: 0, turn: -1 });
  }
  await turn(3, 1);
  assert(sc.regions.slice(1).every(r => !r.flags[ID].zone.active));
  await turn(4, 0);
  assert.equal(sc.regions.length, 3);
  assert(
    sc.regions
      .slice(1)
      .every(r => r.flags[ID].zone.active && r.behaviors.length === 1)
  );
  await turn(4, 1);
  assert.equal(sc.regions.length, 3);
  await turn(5, 0);
  assert.equal(sc.regions.length, 1);
  // круг и квадрат урона не наносят
  assert.equal(damage, 0);
  assert.equal(reports.length, 0);
});

test("shapes have fixed sizes", async () => {
  for (const kind of ["line", "cone", "circle", "square"]) {
    await distributor("charge", null, kind);
    await distributor("clear");
  }
  for (const [kind, size] of Object.entries({
    line: 30,
    cone: 40,
    circle: 20,
    square: 15
  })) {
    assert.deepEqual(
      previews.find(p => p.type === (kind === "square" ? "rectangle" : kind)),
      shapeData(kind, size, 20)
    );
  }
});

test("automatic damage, zero HP, declined damage", async () => {
  startCombat(5);
  game.combat.scene = null;
  hp.value = 52;
  hp.temp = 0;
  await distributor("charge", null, "line");
  await distributor("charge", null, "cone");
  await turn(5, 1);
  await turn(6, 0);
  assert.deepEqual(targetLists.at(-1), ["v"]);
  assert.doesNotMatch(rollMessages.at(-1).flavor, /Hero/);
  assert.equal(damage, 2);
  assert.equal(hp.value, 0);
  await distributor("charge", null, "line");
  await turn(6, 1);
  await turn(7, 0);
  assert.match(reports.at(-1).content, /уже 0 хитов/);
  foundry.applications.api.DialogV2.confirm = async () => false;
  await distributor("charge", null, "cone");
  await turn(7, 1);
  await turn(8, 0);
  assert.equal(damage, 3);
  assert.equal(reports.length, 3);
});

test("deleted combat removes its zones only", async () => {
  startCombat();
  game.combat.scene = null;
  assert.equal(sc.regions.length, 1);
  await distributor("charge", null, "circle");
  await distributor("charge", null, "circle");
  sc.regions.at(-1).flags[ID].zone.combat = "other";
  game.scenes = collection([sc]);
  await callbacks.deleteCombat(game.combat);
  assert.deepEqual(
    sc.regions.map(r => r.flags[ID]?.zone.combat),
    [undefined, "other"]
  );
  await distributor("clear");
  assert.equal(sc.regions.length, 1);
});

// Зону не удалось удалить: ведущий узнаёт об этом, остальные сцены обрабатываются.
test("failed zone deletion is reported", async ctx => {
  ctx.mock.method(console, "error", () => {});
  startCombat();
  await distributor("charge", null, "circle");
  const zones = [sc.regions.at(-1)];
  const broken = {
    ...sc,
    id: "broken",
    tokens: collection([]),
    regions: zones,
    deleteEmbeddedDocuments: async () => {
      throw Error("нет связи");
    }
  };
  game.scenes = collection([broken, sc]);
  await callbacks.deleteCombat(game.combat);
  assert.match(warnings.at(-1), /Не удалось снять зоны/);
  assert.equal(sc.regions.length, 1);

  const before = warnings.length;
  game.combat = null;
  await distributor("charge", null, "line");
  const list = collection(sc.regions);
  sc.regions = list;
  foundry.applications.api.DialogV2.prompt = async () => list.at(-1).id;
  foundry.applications.api.DialogV2.confirm = async () => true;
  sc.deleteEmbeddedDocuments = async () => {
    throw Error("нет связи");
  };
  canvas.tokens.controlled = [];
  await distributor("menu");
  assert.equal(warnings.length, before + 1);
  assert.match(warnings.at(-1), /Не удалось снять зоны/);
  // хук другого модуля отменил удаление: ошибки нет, но зона на месте
  sc.deleteEmbeddedDocuments = async () => [];
  const infos = ctx.mock.method(ui.notifications, "info");
  await distributor("menu");
  assert.equal(warnings.length, before + 2);
  assert(!infos.mock.calls.some(c => c.arguments[0] === "Зона снята."));
});

// Старый круг не снялся в начале хода: линия всё равно бьёт, легендарные действия возвращаются.
test("a stuck circle does not stop the strike", async ctx => {
  ctx.mock.method(console, "error", () => {});
  startCombat();
  await distributor("charge", null, "circle");
  await turn(1, 1);
  await turn(2, 0);
  const circle = sc.regions.at(-1);
  assert.equal(circle.flags[ID].zone.active, true);
  await distributor("charge", null, "line");
  const remove = sc.deleteEmbeddedDocuments;
  sc.deleteEmbeddedDocuments = async (type, keys) => {
    if (keys.includes(circle.id)) throw Error("нет связи");
    return remove(type, keys);
  };
  await turn(2, 1);
  await turn(3, 0);
  assert.equal(damage, 1);
  assert.deepEqual(
    sc.regions.map(r => r.id),
    ["unrelated", circle.id]
  );
  assert.match(warnings.at(-1), /Не удалось снять зоны/);

  // владелец удалён из боя, а круг по-прежнему не снимается
  const before = warnings.length;
  await callbacks.deleteCombatant({
    tokenId: t.id,
    token: t,
    parent: game.combat
  });
  assert.equal(warnings.length, before + 1);
});

// Квадрат по цели с иммунитетом: ведущий видит причину, броска нет.
test("square on an immune target", async () => {
  await victim.setFlag(ID, "immune", 3700);
  const before = reports.length;
  let rolled = 0;
  const roll = victim.actor.rollSavingThrow;
  victim.actor.rollSavingThrow = async (...a) => {
    rolled++;
    return roll(...a);
  };
  await distributor("charge", null, "square");
  await distributor("hit", null, "square");
  assert.equal(rolled, 0);
  assert.equal(reports.length, before + 1);
  assert.deepEqual(reports.at(-1).whisper, ["gm"]);
  assert.match(reports.at(-1).content, /иммунитет.*Hero/);
  assert.equal(sc.regions.length, 1);
});

// Сбой спасброска у одной цели не отменяет квадрат для остальных и удары другими зонами.
test("a failed saving throw does not stop the strike", async ctx => {
  ctx.mock.method(console, "error", () => {});
  startCombat();
  let rolled = 0;
  const second = doc({
    id: "v2",
    uuid: "v2",
    width: 1,
    height: 1,
    name: "Second",
    parent: sc,
    actor: {
      system: { attributes: {} },
      rollSavingThrow: async () => {
        rolled++;
        return [{ total: 10 }];
      }
    }
  });
  sc.tokens.push(second);
  victim.actor.rollSavingThrow = async () => null;
  await distributor("charge", null, "square");
  sc.regions.at(-1).tokens.add(second);
  await distributor("charge", null, "line");
  await turn(1, 1);
  await turn(2, 0);
  assert.equal(rolled, 1);
  assert.equal(second.getFlag(ID, "puzzle"), true);
  assert(!victim.getFlag(ID, "puzzle"));
  assert.match(warnings.at(-1), /СЛ 17: Hero\.$/);
  assert.equal(damage, 1);
  assert.equal(sc.regions.length, 1);
});

test("a player gets one warning per command", async () => {
  game.user.isGM = false;
  await distributor("menu");
  await distributor("charge", null, "line");
  assert.equal(warnings.length, 2);
  assert.equal(sc.regions.length, 1);
});

test("sheet hook charges and strikes", async () => {
  startCombat(8);
  game.combat.scene = null;
  const chargeItem = boss.items.find(
    i => i.flags[ID]?.shape === "line" && i.flags[ID]?.strikeId
  );
  const hook = callbacks["dnd5e.preUseActivity"];
  assert.equal(hook({ item: { flags: {}, type: "feat" } }), undefined);
  const item = { ...chargeItem, actor: t.actor };
  t.actor.token = t;
  const [chargeActivity, hitActivity] = Object.values(item.system.activities);
  assert.equal(hook({ ...chargeActivity, item }), false);
  await new Promise(r => setImmediate(r));
  assert.equal(sc.regions.length, 2);
  game.combat.round++;
  assert.equal(hook({ ...hitActivity, item }), false);
  await new Promise(r => setImmediate(r));
  assert.equal(sc.regions.length, 1);
});

test("helpers and resource cost", async () => {
  t.actor.update = async data => {
    if ("system.resources.legact.spent" in data)
      t.actor.system.resources.legact.spent =
        data["system.resources.legact.spent"];
    if ("system.attributes.hp.value" in data)
      t.actor.system.attributes.hp.value = data["system.attributes.hp.value"];
  };
  const helperActor = doc({
    flags: { [ID]: { helper: true } },
    getTokenDocument: async data => ({ toObject: () => data })
  });
  game.actors = [helperActor];
  sc.width = sc.height = 2000;
  const create = sc.createEmbeddedDocuments;
  sc.createEmbeddedDocuments = async (type, data) => {
    if (type !== "Token") return create(type, data);
    const helper = doc({
      ...data[0],
      id: "mech",
      width: 1,
      height: 1,
      actor: helperActor,
      parent: sc
    });
    helper.update = async d => {
      helper.hidden = d.hidden;
      await helper.setFlag(ID, "absorbed", true);
    };
    sc.tokens.push(helper);
    return [helper];
  };
  const realCreate = sc.createEmbeddedDocuments;
  sc.createEmbeddedDocuments = async () => [];
  await distributor("summon");
  await distributor("extra");
  assert.equal(t.actor.system.attributes.hp.value, 222);
  assert.equal(t.actor.system.resources.legact.spent, 0);
  sc.createEmbeddedDocuments = realCreate;
  await distributor("summon");
  assert.equal(t.actor.system.attributes.hp.value, 207);
  assert.equal(t.actor.system.resources.legact.spent, 2);
  t.actor.system.resources.legact.spent = 0;
  game.user.targets = [{ document: sc.tokens.get("mech") }];
  await distributor("absorb");
  assert(sc.tokens.get("mech").hidden);
  assert.deepEqual(
    targets([{ tokens: new Set([sc.tokens.get("mech"), victim]) }], t.id),
    [victim]
  );
  assert.equal(t.actor.system.resources.legact.spent, 3);
  assert(t.getFlag(ID, "bonus"));
  // Поглощение даёт ещё 2 заряда сверх 4: помещаются три конуса, линия уже нет.
  for (const kind of ["cone", "cone", "cone", "line"])
    await distributor("charge", null, kind);
  assert.equal(sc.regions.length, 4);
});

// Урон Распределителя применяется один раз, даже если зона или отчёт дали сбой.
test("Distributor damage is applied once despite zone or chat failures", async ctx => {
  ctx.mock.method(console, "error", () => {});
  const saved = {
    del: sc.deleteEmbeddedDocuments,
    upd: sc.updateEmbeddedDocuments,
    post: ChatMessage.create
  };
  sc.regions = [];
  const start = damage;
  await distributor("charge", null, "line");
  sc.updateEmbeddedDocuments = async () => {};
  await distributor("hit", null, "line");
  assert.equal(damage, start, "без отметки урон не применяется");
  assert.match(warnings.pop(), /урон не применён/);
  sc.updateEmbeddedDocuments = saved.upd;
  sc.deleteEmbeddedDocuments = async () => {
    throw Error("delete");
  };
  ChatMessage.create = async () => {
    throw Error("chat");
  };
  await distributor("hit", null, "line");
  const once = damage;
  assert(once > start);
  assert.match(errors.join(), /отчёт в чат не отправлен/);
  assert.match(warnings.join(), /Урон уже применён/);
  ChatMessage.create = saved.post;
  warnings.length = 0;
  await distributor("hit", null, "line");
  assert.equal(damage, once, "та же зона не бьёт второй раз");
  assert.match(warnings.pop(), /Нет готовых/);
  sc.deleteEmbeddedDocuments = saved.del;
  await distributor("charge", null, "cone");
  await distributor("charge", null, "cone");
  assert.equal(sc.regions.length, 3, "отработавшая зона не занимает бюджет");
  await distributor("clear");
  assert.equal(sc.regions.length, 0);
  errors.length = 0;
});

// Выбор места держится открытым, пока тест его не отпустит.
function heldPlacement() {
  let release;
  const gate = new Promise(resolve => (release = resolve));
  canvas.regions.placeRegion = async d => {
    await gate;
    return { toObject: () => d };
  };
  return release;
}
const settled = () => new Promise(resolve => setTimeout(resolve, 5));

test("a second command waits its turn, the lock is released after an error", async ctx => {
  ctx.mock.method(console, "error", () => {});
  const release = heldPlacement();
  const first = distributor("charge", null, "line");
  await settled();
  await distributor("charge", null, "cone");
  assert.match(warnings.pop(), /Дождитесь окончания/);
  release();
  await first;
  assert.equal(sc.regions.length, 2);
  canvas.regions.placeRegion = async () => {
    throw Error("сбой выбора");
  };
  await distributor("charge", null, "line");
  assert.match(errors.pop(), /сбой выбора/);
  canvas.regions.placeRegion = async d => ({ toObject: () => d });
  await distributor("charge", null, "line");
  assert.equal(sc.regions.length, 3);
});

test("the automatic strike waits for an open placement", async () => {
  startCombat();
  await distributor("charge", null, "line");
  await turn(1, 1);
  const release = heldPlacement();
  const placing = distributor("charge", null, "cone");
  await settled();
  const next = turn(2, 0);
  await settled();
  assert.equal(damage, 0);
  release();
  await Promise.all([placing, next]);
  assert.equal(damage, 1);
});

test("the menu and the zone list open once", async () => {
  let release,
    opened = 0;
  const hold = () => {
    const gate = new Promise(resolve => (release = resolve));
    foundry.applications.api.DialogV2.prompt = async () => {
      opened++;
      await gate;
      return null;
    };
  };
  hold();
  const menu = distributor("menu");
  await settled();
  await distributor("menu");
  assert.equal(opened, 1);
  assert.match(warnings.pop(), /Меню этого Распределителя уже открыто/);
  release();
  await menu;

  await distributor("charge", null, "line");
  canvas.tokens.controlled = [];
  sc.regions = collection(sc.regions);
  hold();
  const list = distributor("menu");
  await settled();
  await distributor("menu");
  assert.equal(opened, 2);
  assert.match(warnings.pop(), /Список зон уже открыт/);
  release();
  await list;
  hold();
  const again = distributor("menu");
  await settled();
  assert.equal(opened, 3, "после закрытия список открывается снова");
  release();
  await again;
});

// Круг раньше остальных: антимагия действует уже на урон этого хода.
test("zones strike in a fixed order", async () => {
  const order = [];
  ChatMessage.create = async ({ content }) => {
    if (/^Круг • выход/.test(content)) order.push("circle");
  };
  Roll.prototype.toMessage = async ({ flavor }) =>
    order.push(/^Линия/.test(flavor) ? "line" : "cone");
  victim.actor.rollSavingThrow = async () => {
    order.push("square");
    return [{ total: 10 }];
  };
  await t.setFlag(ID, "bonus", { combat: null, round: 0 });
  t.actor.update = async () => {};
  await distributor("charge", null, "cone");
  await distributor("extra");
  await distributor("charge", null, "square");
  await distributor("charge", null, "circle");
  await distributor("hit");
  assert.deepEqual(order, ["circle", "square", "line", "cone"]);
  assert.equal(t.getFlag(ID, "bonus"), undefined, "вне боя бонус одноразовый");
});

test("the absorption bonus lasts one round of its own combat", async () => {
  startCombat();
  game.combat.turns = fighters;
  t.actor.update = async () => {};
  const mech = doc({
    id: "mech",
    x: 400,
    y: 0,
    width: 1,
    height: 1,
    parent: sc,
    actor: doc({ flags: { [ID]: { helper: true } } })
  });
  mech.update = async () => {};
  sc.tokens.push(mech);
  game.user.targets = [{ document: mech }];
  const left = async () => {
    let html;
    foundry.applications.api.DialogV2.prompt = async o => {
      html = o.content;
    };
    await distributor("menu");
    return Number(html.match(/свободно (\d+)/)[1]);
  };
  // Поглощение на чужом ходу: бонус достаётся следующему ходу Распределителя.
  await turn(1, 1);
  await distributor("absorb");
  assert.deepEqual(t.getFlag(ID, "bonus"), { combat: "combat", round: 2 });
  assert.equal(await left(), 4);
  await turn(2, 0);
  assert.equal(await left(), 6);
  await turn(3, 0);
  assert.equal(await left(), 4);
  game.combat.id = "other";
  game.combat.round = 2;
  assert.equal(await left(), 4);
});

test("the boss leaves while a place is being chosen", async () => {
  const release = heldPlacement();
  const placing = distributor("charge", null, "line");
  await settled();
  sc.tokens = collection([victim]);
  release();
  await placing;
  assert.match(warnings.pop(), /Распределитель недоступен/);
  assert.equal(sc.regions.length, 1);
});
