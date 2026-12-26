// Стартовая сцена глазами игрока: бросок и сброс характеристик, подсказка, макросы и хуки токенов.
import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import {
  ensureMacros,
  initLanding,
  resetRolls,
  rollStats
} from "../scripts/landing.mjs";
import { removeHint, renderHint } from "../scripts/landing/hints.mjs";
import {
  ID,
  collection,
  doc,
  ids,
  installFoundry
} from "./fixtures/foundry.mjs";
import { installDocument } from "./fixtures/dom.mjs";
import { scene, token } from "./fixtures/world.mjs";

let callbacks, errors, warnings, infos, users, messages;
let table, hero;

// Герой игрока: владелец он сам, на досье стоит со штампом.
function addHero(id, { sealed = true, ...extra } = {}) {
  const t = token(table, { _id: id, actorId: "actor-" + id, name: id });
  t.actor = {
    id: "actor-" + id,
    name: id,
    type: "character",
    hasPlayerOwner: true,
    isOwner: true,
    ...extra
  };
  table.tokens.push(t);
  if (sealed)
    table.tokens.push(
      token(table, { _id: "seal-" + id, flags: { [ID]: { seal: id } } })
    );
  return t;
}
const stats = t => t.getFlag(ID, "stats");

beforeEach(() => {
  ({ callbacks, errors, warnings, users } = installFoundry());
  infos = [];
  messages = [];
  ui.notifications.info = m => infos.push(m);
  ChatMessage.create = async data => messages.push(data);
  let seed = 0;
  globalThis.Roll = class {
    constructor(formula) {
      this.formula = formula;
    }
    async evaluate() {
      // суммы 11, 14, 17, 12, 15, 10
      this.total = 10 + ((seed++ * 3 + 1) % 8);
      this.dice = [
        { results: [{ result: 6 }, { result: 1, discarded: true }] }
      ];
      return this;
    }
  };
  table = scene(ids.sceneLanding);
  game.scenes = collection([table]);
  game.actors = [];
  canvas.scene = table;
  hero = addHero("h1");
});
afterEach(() => {
  removeHint();
  assert.equal(errors.length, 0, errors.join(";"));
});

test("a hero rolls once: six sorted totals, saved before the chat message", async () => {
  game.user.isGM = false;
  let savedFirst;
  ChatMessage.create = async data => {
    savedFirst = !!stats(hero);
    messages.push(data);
  };
  // Двойной щелчок: второй вызов приходит, пока первый ещё бросает.
  await Promise.all([rollStats(hero), rollStats(hero)]);
  assert.match(warnings.pop(), /уже брошены/);
  assert.equal(messages.length, 1);
  assert(savedFirst);
  assert.equal(messages[0].rolls.length, 6);
  assert(messages[0].rolls.every(r => r.formula === "4d6kh3"));
  assert.match(messages[0].content, /<s>1<\/s>/);
  const saved = [...stats(hero)];
  assert.equal(saved.length, 6);
  assert.deepEqual(
    saved,
    messages[0].rolls.map(r => r.total).sort((a, b) => b - a)
  );
  await rollStats(hero);
  assert.match(warnings.pop(), /уже брошены/);
  assert.deepEqual(stats(hero), saved);
});

test("a roll needs a seal and an own hero", async () => {
  game.user.isGM = false;
  const waiting = addHero("h2", { sealed: false });
  const foreign = addHero("h3", { isOwner: false });
  await rollStats(waiting);
  assert.match(warnings.pop(), /после штампа/);
  await rollStats(foreign);
  assert.match(warnings.pop(), /другого игрока/);
  // Без токена берётся свой герой, у которого броска ещё нет.
  await rollStats();
  assert(stats(hero));
  await rollStats();
  assert.match(warnings.pop(), /Сначала поставьте токен/);
  assert.equal(stats(waiting), undefined);
  assert.equal(stats(foreign), undefined);
});

test("a failed roll can be repeated", async () => {
  const evaluate = Roll.prototype.evaluate;
  Roll.prototype.evaluate = async () => {
    throw Error("нет кубиков");
  };
  await assert.rejects(rollStats(hero), /нет кубиков/);
  Roll.prototype.evaluate = evaluate;
  await rollStats(hero);
  assert(stats(hero));
});

test("rolls are reset for selected or chosen heroes only", async () => {
  const second = addHero("h2");
  const D = foundry.applications.api.DialogV2;
  let picked = null,
    prompts = 0;
  D.prompt = async () => {
    prompts++;
    return picked;
  };
  await resetRolls();
  assert.match(infos.pop(), /Ни у кого нет/);
  assert.equal(prompts, 0);

  await rollStats(hero);
  await rollStats(second);
  await resetRolls();
  assert(stats(hero) && stats(second), "закрытое окно ничего не сбрасывает");
  picked = ["h2"];
  await resetRolls();
  assert(stats(hero));
  assert.equal(stats(second), undefined);
  assert.match(infos.pop(), /Сброшено бросков: 1/);

  await rollStats(second);
  canvas.tokens.controlled = [{ document: hero }];
  prompts = 0;
  await resetRolls();
  assert.equal(prompts, 0, "выделенные сбрасываются без выбора");
  assert.equal(stats(hero), undefined);
  assert(stats(second));

  users.activeGM.isSelf = false;
  canvas.tokens.controlled = [{ document: second }];
  await resetRolls();
  assert.match(warnings.pop(), /только ведущий/);
  assert(stats(second));
});

test("the hint follows the player through every step", async () => {
  installDocument();
  game.user.isGM = false;
  const shown = () => document.body.children.map(c => c.textContent).join("");
  const draw = () => renderHint(table, () => {});
  const buttons = () =>
    document.body.children
      .flatMap(c => c.all())
      .filter(e => e.dataset?.hintAction && e.dataset.hintAction !== "close");

  table.tokens = collection([]);
  draw();
  assert.match(shown(), /пока нет своего героя/);
  game.actors = [hero.actor];
  draw();
  assert.match(shown(), /ещё не стоит на досье/);
  users.activeGM = null;
  draw();
  assert.match(shown(), /Сейчас ведущего нет в игре/);
  users.activeGM = { isSelf: false };

  const seated = addHero("h1", { sealed: false });
  seated.actor = hero.actor;
  draw();
  assert.match(shown(), /штампа «Принят» ещё нет/);
  assert.equal(buttons().length, 0);
  table.tokens.push(
    token(table, { _id: "seal", flags: { [ID]: { seal: "h1" } } })
  );
  draw();
  assert.match(shown(), /Шаг 2 из 3/);
  assert.equal(document.body.children.length, 1, "подсказка на экране одна");

  const [roll] = buttons();
  assert.equal(roll.dataset.hintAction, "roll");
  roll.click();
  assert.equal(roll.disabled, true);
  await new Promise(resolve => setTimeout(resolve, 5));
  assert(stats(seated));
  draw();
  assert.match(shown(), /Шаг 3 из 3/);
  assert(shown().includes(stats(seated).join(", ")));

  removeHint();
  assert.equal(document.body.children.length, 0);
});

test("a dismissed hint returns on the next step", async () => {
  installDocument();
  game.user.isGM = false;
  const draw = () => renderHint(table, () => {});
  // скрытая подсказка запоминается до перезагрузки, поэтому у этого теста свой герой
  table.tokens = collection([]);
  hero = addHero("dismissed");
  draw();
  const close = document.body.children[0]
    .all()
    .find(e => e.dataset?.hintAction === "close");
  close.click();
  draw();
  assert.equal(document.body.children.length, 0);
  await rollStats(hero);
  draw();
  assert.equal(document.body.children.length, 1);

  // Скрытый токен и чужой герой игроку не показываются.
  removeHint();
  hero.hidden = true;
  addHero("h2", { isOwner: false });
  draw();
  assert.match(document.body.children[0].textContent, /нет своего героя/);
  game.user.isGM = true;
  draw();
  assert.equal(document.body.children.length, 0, "ведущему подсказка не нужна");
});

const macro = (id, key, extra = {}) =>
  doc({ id, flags: { [ID]: { key } }, ...extra });
function macroWorld(list) {
  game.macros = collection(list);
  let seq = 0;
  globalThis.Macro = {
    create: async data => {
      await null;
      game.macros.push(doc({ ...data, id: "new" + ++seq }));
    },
    deleteDocuments: async keys => {
      game.macros = collection(game.macros.filter(m => !keys.includes(m.id)));
    }
  };
}

test("GM macros are created once, duplicates outside folders are removed", async () => {
  const foreign = doc({ id: "foreign" });
  macroWorld([
    macro("loose", "roll-stats"),
    macro("filed", "roll-stats", { folder: "f" }),
    foreign
  ]);
  await Promise.all([ensureMacros(), ensureMacros()]);
  const keys = game.macros.map(m => m.getFlag(ID, "key")).filter(Boolean);
  assert.deepEqual(keys.toSorted(), [
    "edit-landing",
    "place-heroes",
    "reset-rolls",
    "roll-stats",
    "set-players"
  ]);
  assert(game.macros.has("filed"));
  assert(!game.macros.has("loose"));
  assert(game.macros.has("foreign"));

  users.activeGM.isSelf = false;
  macroWorld([]);
  await ensureMacros();
  assert.equal(game.macros.length, 0, "второй ведущий макросы не создаёт");
  users.activeGM.isSelf = true;
  game.scenes = collection([]);
  await ensureMacros();
  assert.equal(game.macros.length, 0, "без стартовой сцены макросы не нужны");
});

test("a player gets the roll macro on the hotbar once", async () => {
  const assigned = [];
  game.user = doc({
    id: "player",
    isGM: false,
    hotbar: { 1: "busy" },
    assignHotbarMacro: async (m, slot) => assigned.push([m.id, slot])
  });
  macroWorld([macro("roll", "roll-stats")]);
  await ensureMacros();
  await ensureMacros();
  assert.deepEqual(assigned, [["roll", 2]]);
});

// Несколько событий подряд запускают пересчёт одновременно.
test("token hooks stamp a seated hero once and take the stamp back", async () => {
  macroWorld([]);
  const slot = ids.landingVariants[2].slots[0];
  await table.setFlag(ID, "slots", ids.landingVariants[2].slots);
  table.tokens = collection([]);
  const t = addHero("h1", { sealed: false });
  const move = (x, y) => {
    for (const o of [t, t._source]) Object.assign(o, { x, y });
  };
  move(slot.x - 50, slot.y - 50);
  table.initial = {};
  // надписи проверяет landing.test.mjs, здесь открыта другая сцена
  canvas.scene = null;
  // запись занимает время, поэтому пересчёты пересекаются
  const create = table.createEmbeddedDocuments;
  table.createEmbeddedDocuments = async (...args) => {
    await new Promise(resolve => setTimeout(resolve, 20));
    return create(...args);
  };
  initLanding();
  const seals = () => table.tokens.filter(q => q.getFlag(ID, "seal"));
  // дольше повторного прохода через 400 мс
  const settled = () => new Promise(resolve => setTimeout(resolve, 450));
  for (let i = 0; i < 3; i++) callbacks.updateToken(t, { x: 0, y: 0 });
  callbacks.createToken(t);
  // до повторного прохода: он убрал бы лишние штампы и скрыл ошибку
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(seals().length, 1);
  await settled();
  assert.deepEqual(
    seals().map(q => q.getFlag(ID, "seal")),
    ["h1"]
  );
  assert.equal(t.locked, true);

  move(0, 1000);
  callbacks.updateToken(t, { name: "h1" });
  await settled();
  assert.equal(seals().length, 0);
  assert.equal(t.locked, false);

  // Конец анимации: refreshToken приходит без изменения документа.
  move(slot.x - 50, slot.y - 50);
  callbacks.refreshToken({ document: t, animationContexts: new Map([[1, 1]]) });
  await settled();
  assert.equal(seals().length, 0, "во время анимации штамп не ставится");
  callbacks.refreshToken({ document: t });
  await settled();
  assert.equal(seals().length, 1);
  table.tokens = collection(table.tokens.filter(q => q !== t));
  callbacks.deleteToken(t);
  await settled();
  assert.equal(seals().length, 0, "штамп уходит вместе с героем");
  table.tokens.push(t);
  move(0, 1000);

  // Второй ведущий только смотрит.
  users.activeGM.isSelf = false;
  move(slot.x - 50, slot.y - 50);
  callbacks.updateToken(t, { x: 0 });
  await settled();
  assert.equal(seals().length, 0);
});

test("macros come back after deletion and after a manual import", async ctx => {
  macroWorld([]);
  canvas.scene = null;
  initLanding();
  const flush = async () => {
    for (let i = 0; i < 20; i++)
      await new Promise(resolve => setImmediate(resolve));
  };
  await flush();
  assert.equal(game.macros.length, 5);
  macroWorld([]);
  callbacks.createMacro();
  await flush();
  assert.equal(game.macros.length, 5);

  macroWorld([]);
  ctx.mock.timers.enable({ apis: ["setTimeout"] });
  await callbacks.createScene({ id: "other" });
  ctx.mock.timers.tick(6000);
  await flush();
  assert.equal(game.macros.length, 0);
  await callbacks.createScene({ id: ids.sceneLanding });
  ctx.mock.timers.tick(6000);
  await flush();
  assert.equal(game.macros.length, 5);
});
