// Стартовая сцена: подписи, места, печати и герои.
import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { landingText } from "../scripts/editor.mjs";
import {
  initLanding,
  place,
  placeHeroes,
  redrawSoon,
  setPlayerCount
} from "../scripts/landing.mjs";
import { planSeals } from "../scripts/seals.mjs";
import { ID, collection, ids, installFoundry } from "./fixtures/foundry.mjs";
import { put, scene } from "./fixtures/world.mjs";

let callbacks, errors, users;
beforeEach(() => {
  ({ callbacks, errors, users } = installFoundry());
});
afterEach(() => {
  assert.equal(errors.length, 0, errors.join(";"));
});

test("every occupied seat gets one seal", () => {
  for (const [n, v] of Object.entries(ids.landingVariants)) {
    const heroes = v.slots.map(({ x, y }, id) => ({
      x: x - 50,
      y: y - 50,
      id,
      width: 1,
      height: 1
    }));
    const p = planSeals(heroes, [], v.slots, 100);
    assert.equal(p.create.length, +n);
    assert.equal(planSeals(heroes, p.create, v.slots, 100).create.length, 0);
  }
});

test("landing editor defaults, hidden lines, length limit", () => {
  const originalText = landingText();
  assert.equal(originalText.heading, "Баржа Санта-Клаусина");
  assert.deepEqual(
    landingText({ heading: "  Мой мир  ", hint: "   ", subtitle: null }),
    { ...originalText, heading: "Мой мир", hint: "" }
  );
  assert.equal(landingText({ heading: "A".repeat(90) }).heading.length, 42);
});

// Foundry 14: во время анимации поля документа промежуточные, конечная точка в _source.
test("final token positions for seats", () => {
  const slots = ids.landingVariants[1].slots;
  const flying = {
    id: "codex",
    x: 633,
    y: 323,
    width: 2.06,
    height: 2.06,
    rotation: 0,
    _source: { x: 40, y: 960, width: 1, height: 1, rotation: 0 }
  };
  const seated = {
    id: "t1",
    x: 710,
    y: 410,
    width: 2.2,
    height: 2.2,
    rotation: 0,
    _source: { x: 710, y: 410, width: 2.2, height: 2.2, rotation: 0 }
  };
  assert.equal(
    planSeals([seated, flying], [], slots, 100).align.length +
      planSeals([flying], [], slots, 100).create.length >
      0,
    true,
    "промежуточная точка попадает на место"
  );
  assert.deepEqual(place(flying), {
    id: "codex",
    x: 40,
    y: 960,
    width: 1,
    height: 1,
    rotation: 0
  });
  const plan = planSeals([place(flying)], [], slots, 100);
  assert.equal(plan.create.length + plan.align.length, 0);
  assert.deepEqual(
    planSeals([place(seated), place(flying)], [], slots, 100).create.map(
      c => c.heroId
    ),
    ["t1"]
  );
});

// Двойной запуск и второй ведущий.
function landingTable() {
  const variant = ids.landingVariants[4];
  const table = scene(ids.sceneLanding, {
    flags: { slots: variant.slots, players: 4 }
  });
  table.levels.contents = [
    {
      id: "level",
      background: { src: variant.image },
      update: async u => {
        table.levels.contents[0].background.src = u["background.src"];
      }
    }
  ];
  table.drawings = [];
  table.update = async u => {
    for (const [k, v] of Object.entries(u)) put(table, k, v);
  };
  game.scenes = collection([table]);
  return table;
}
const players = () =>
  [1, 2, 3].map(n => ({
    id: "p" + n,
    name: "p" + n,
    type: "character",
    hasPlayerOwner: true,
    getTokenDocument: async () => ({ toObject: () => ({}) })
  }));

test("landing heroes are placed once, equal seat count keeps seals", async () => {
  const table = landingTable();
  game.actors = players();
  users.activeGM.isSelf = false;
  await placeHeroes();
  await setPlayerCount(2);
  assert.equal(table.tokens.length, 0);
  assert.equal(table.getFlag(ID, "players"), 4);
  users.activeGM.isSelf = true;
  await Promise.all([placeHeroes(), placeHeroes()]);
  assert.deepEqual(
    table.tokens.map(t => t.actorId),
    ["p1", "p2", "p3"]
  );
  await setPlayerCount(4);
  const seals = () =>
    table.tokens.filter(t => t.flags[ID]?.seal).map(t => t.id);
  const before = seals();
  assert.equal(before.length, 3);
  await setPlayerCount(4);
  assert.deepEqual(seals(), before, "то же число мест не снимает штампы");
  await setPlayerCount(5);
  assert.equal(table.getFlag(ID, "players"), 5);
  assert.equal(seals().length, 3);
  assert.notDeepEqual(seals(), before);
});

// Пересчёт штампов ещё пишет позиции по старым местам, а ведущий уже меняет число мест.
test("changing the seat count during a seal pass keeps heroes on new seats", async () => {
  const table = landingTable();
  game.actors = players();
  await placeHeroes();
  const actors = new Map(game.actors.map(a => [a.id, a]));
  // герои поставлены рукой: пересчёт выравнивает их по местам
  for (const t of table.tokens) {
    t.actor = actors.get(t.actorId);
    t.x = t._source.x += 10;
  }
  const create = table.createEmbeddedDocuments;
  let release;
  const gate = new Promise(resolve => (release = resolve));
  table.createEmbeddedDocuments = async (...a) => {
    await gate;
    return create.call(table, ...a);
  };
  const pass = setPlayerCount(4);
  await new Promise(resolve => setTimeout(resolve, 10));
  const change = setPlayerCount(2);
  await new Promise(resolve => setTimeout(resolve, 10));
  release();
  await Promise.all([pass, change]);
  await new Promise(resolve => setTimeout(resolve, 10));
  const seats = ids.landingVariants[2].slots.map(p => [
    Math.round(p.x - 110),
    Math.round(p.y - 110)
  ]);
  const heroes = table.tokens.filter(t => t.actorId);
  assert.deepEqual(
    heroes.slice(0, 2).map(t => [t.x, t.y]),
    seats
  );
  assert.equal(heroes[2].width, 1, "лишний герой стоит внизу сцены");
  assert.equal(table.tokens.filter(t => t.flags[ID]?.seal).length, 2);
});

// Foundry снимает canvas.ready до canvasTearDown, а canvas.scene меняет позже.
test("texts are not drawn while the scene is closing", async ctx => {
  class Shape {
    constructor(text) {
      this.text = text;
      this.children = [];
      this.anchor = this.position = this.scale = { set() {} };
    }
    addChild(...c) {
      this.children.push(...c);
    }
    destroy() {
      this.destroyed = true;
    }
  }
  globalThis.PIXI = { Container: Shape, Text: Shape, Graphics: Shape };
  ctx.after(() => delete globalThis.PIXI);
  const table = landingTable();
  game.macros = collection([]);
  game.actors = [];
  globalThis.Macro = {
    create: async () => {},
    deleteDocuments: async () => {}
  };
  Object.assign(canvas, {
    scene: table,
    ready: false,
    interface: new Shape(),
    stage: { scale: { x: 1 } }
  });
  // Окно меньше сцены: при первом показе она уменьшается, чтобы поместиться целиком.
  const pans = [];
  Object.assign(table, {
    width: 1920,
    height: 1080,
    initial: { scale: 1, x: 960, y: 540 }
  });
  canvas.pan = view => pans.push(view);
  document.getElementById = () => null;
  globalThis.window = { innerWidth: 1056, innerHeight: 900 };
  ctx.after(() => delete globalThis.window);
  initLanding();
  const live = () => canvas.interface.children.filter(c => !c.destroyed).length;
  const wait = () => new Promise(resolve => setTimeout(resolve, 160));
  canvas.ready = true;
  callbacks.canvasReady();
  await wait();
  assert.equal(live(), 1);
  redrawSoon();
  canvas.ready = false;
  callbacks.canvasTearDown();
  // документ изменился, пока сцена закрывается
  redrawSoon();
  await wait();
  assert.equal(live(), 0);
  canvas.ready = true;
  callbacks.canvasReady();
  await wait();
  assert.equal(live(), 1);
  assert.deepEqual(pans, [{ x: 960, y: 540, scale: 0.5 }]);

  // Имя, класс и характеристики на досье меняются вместе с актёром, предметами и игроками.
  for (const name of [
    "updateActor",
    "updateUser",
    "userConnected",
    "createItem",
    "deleteItem",
    "updateItem"
  ]) {
    const drawn = canvas.interface.children.length;
    callbacks[name]({});
    await wait();
    assert.equal(canvas.interface.children.length, drawn + 1, name);
    assert.equal(live(), 1);
  }
});
