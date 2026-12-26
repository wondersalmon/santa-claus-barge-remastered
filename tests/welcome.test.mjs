// Окно приветствия: выбор ведущего, число мест и сбой импорта.
import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { collection, doc, installFoundry } from "./fixtures/foundry.mjs";

// welcome.mjs берёт DialogV2 при загрузке, поэтому окружение ставится один раз.
const { errors } = installFoundry();
const { DialogV2 } = foundry.applications.api;
const { animationText, openWelcome } = await import("../scripts/welcome.mjs");

let choice, windows, settings, summary, active;
beforeEach(() => {
  choice = null;
  windows = [];
  summary = "";
  active = new Set();
  settings = { animations: true, showWelcome: true };
  game.user.isGM = true;
  game.settings = {
    get: (_, k) => settings[k],
    set: async (_, k, v) => {
      settings[k] = v;
    }
  };
  game.modules = { get: id => ({ active: active.has(id), title: id }) };
  game.journal = game.tables = game.macros = game.playlists = collection([]);
  game.actors = game.items = game.folders = game.cards = collection([]);
  game.combats = collection([]);
  game.packs = {
    get: () => ({
      getDocument: async () =>
        doc({
          id: "adventure",
          import: async () => assert.fail("импорт не подтверждён")
        })
    })
  };
  foundry.applications.ux = {
    FormDataExtended: class {
      constructor(form) {
        this.object = form;
      }
    }
  };
  DialogV2.wait = async o => {
    windows.push(o.window.title);
    if (windows.length > 1) {
      // сводка перед импортом: ведущий передумал
      summary = o.content;
      return null;
    }
    return choice
      ? o.buttons
          .find(b => b.action === choice.action)
          .callback(null, { form: choice.form })
      : null;
  };
});
afterEach(() => {
  assert.equal(errors.length, 0, errors.join(";"));
});

test("only the GM sees the window; closing and later change nothing", async () => {
  game.user.isGM = false;
  await openWelcome();
  assert.equal(windows.length, 0);
  game.user.isGM = true;
  await openWelcome();
  choice = { action: "later" };
  windows = [];
  await openWelcome();
  assert.equal(windows.length, 1);
  assert.equal(settings.showWelcome, true);
});

test("the window can be switched off", async () => {
  choice = { action: "never" };
  await openWelcome();
  assert.equal(settings.showWelcome, false);
});

test("the number of seats stays between 1 and 6", async () => {
  for (const [entered, seats] of [
    ["3", 3],
    ["99", 6],
    ["-2", 1],
    // пусто: по числу игроков в мире
    ["", 4]
  ]) {
    windows = [];
    choice = { action: "load", form: { landing: true, players: entered } };
    await openWelcome();
    assert.equal(windows.length, 2);
    assert(summary.includes(`мест за столом: ${seats}.`), `«${entered}»`);
  }
  windows = [];
  choice = { action: "load", form: { landing: false, players: "3" } };
  await openWelcome();
  assert.match(summary, /Стартовая сцена: нет/);
  assert.equal(
    settings.showWelcome,
    true,
    "отказ от импорта окно не выключает"
  );
});

test("a confirmed import keeps the animation choice and hides the window", async () => {
  let imports = 0;
  foundry.utils.isEmpty = o => !Object.keys(o).length;
  game.packs.get = () => ({
    getDocument: async () =>
      doc({
        id: "adventure",
        import: async () => {
          imports++;
          return { created: { Scene: [{}] }, updated: {} };
        }
      })
  });
  for (const animations of [false, true]) {
    windows = [];
    DialogV2.wait = async o => {
      windows.push(o.window.title);
      const form =
        windows.length === 1
          ? { landing: false, players: "4", animations }
          : { elements: {} };
      return o.buttons[0].callback(null, { form });
    };
    settings.showWelcome = true;
    await openWelcome();
    assert.equal(settings.animations, animations);
    assert.equal(settings.showWelcome, false);
  }
  assert.equal(imports, 2);
});

test("a failed import is reported with a way out", async ctx => {
  ctx.mock.method(console, "error", () => {});
  game.packs.get = () => null;
  choice = { action: "load", form: { landing: true, players: "4" } };
  await openWelcome();
  assert.match(errors.pop(), /Компендиум приключения не найден.*вручную/);
  assert.equal(settings.showWelcome, true);
});

test("the animation line names missing modules", () => {
  assert.match(animationText(), /включены.*не активен модуль: Sequencer, JB2A/);
  settings.animations = false;
  assert.match(animationText(), /выключены в настройках/);
});
