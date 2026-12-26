// Окно ведущего: открытие, команды, подтверждения, поиск и отписка от хуков.
import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { openControl } from "../scripts/control.mjs";
import { ID, collection, doc, installFoundry } from "./fixtures/foundry.mjs";
import { controlRoot, installDocument } from "./fixtures/dom.mjs";
import { heroes, near, scene, spots, world } from "./fixtures/world.mjs";

let errors, warnings, infos, users;
let hooks, dialogs, api, lower, room, second;

const wait = () => new Promise(resolve => setTimeout(resolve, 5));
const hookCount = () => [...hooks.values()].reduce((n, m) => n + m.size, 0);
const fire = (name, ...args) => {
  for (const fn of [...(hooks.get(name)?.values() ?? [])]) fn(...args);
};
function close(dialog) {
  dialog.rendered = false;
  fire("closeDialogV2", dialog);
}

beforeEach(() => {
  ({ errors, warnings, users } = installFoundry());
  installDocument();
  infos = [];
  ui.notifications.info = m => infos.push(m);
  hooks = new Map();
  let seq = 0;
  globalThis.Hooks = {
    on(name, fn) {
      if (!hooks.has(name)) hooks.set(name, new Map());
      hooks.get(name).set(++seq, fn);
      return seq;
    },
    off: (name, id) => hooks.get(name)?.delete(id),
    once() {}
  };
  globalThis.CSS = { escape: s => s };
  foundry.utils.debounce = fn => {
    let timer;
    return () => {
      clearTimeout(timer);
      timer = setTimeout(fn, 0);
    };
  };
  dialogs = [];
  foundry.applications.api.DialogV2 = class {
    constructor(options) {
      this.options = options;
      this.fronted = 0;
      dialogs.push(this);
    }
    async render() {
      await wait();
      this.rendered = true;
      this.element = controlRoot(this.options.content);
    }
    bringToFront() {
      this.fronted++;
    }
  };
  api = {};
  ({ lower, room } = world([near("a")]));
  second = scene("second", {
    flags: { battle: { ox: 1000, oy: 1000, spots, room: 8 } }
  });
  room.name = "Склад";
  second.name = "Ёлочная";
  game.scenes.push(second);
  lower.notes = [{ text: "7", entryId: "journal", pageId: "page" }];
  game.journal = collection([]);
  game.modules = new Map([[ID, { api }]]);
});
afterEach(async () => {
  for (const d of dialogs) if (d.rendered) close(d);
  assert.equal(hookCount(), 0, "после закрытия хуков не остаётся");
  assert.equal(errors.length, 0, errors.join(";"));
});

test("only the GM opens the window, one window per client", async () => {
  game.user.isGM = false;
  await openControl();
  assert.match(warnings.pop(), /только ведущему/);
  assert.equal(dialogs.length, 0);

  game.user.isGM = true;
  await Promise.all([openControl(), openControl()]);
  assert.equal(dialogs.length, 1);
  const count = hookCount();
  document.activeElement = null;
  assert.equal(await openControl(), dialogs[0]);
  assert.equal(dialogs[0].fronted, 1);
  assert.equal(document.activeElement, dialogs[0].element.input);
  assert.equal(hookCount(), count);

  // Закрытие чужого окна ничего не снимает.
  fire("closeDialogV2", {});
  assert.equal(hookCount(), count);
  close(dialogs[0]);
  assert.equal(hookCount(), 0);
  await openControl();
  assert.equal(dialogs.length, 2);
  assert.equal(hookCount(), count);
});

test("a window closed without its hook is cleaned up on the next refresh", async () => {
  const dialog = await openControl();
  dialog.rendered = false;
  fire("updateScene");
  await wait();
  assert.equal(hookCount(), 0);
});

test("changing commands run one at a time, viewing stays available", async ctx => {
  ctx.mock.method(console, "error", () => {});
  let release,
    runs = 0,
    viewed = 0;
  api.setLighting = () => {
    runs++;
    return new Promise(resolve => (release = resolve));
  };
  room.view = async () => viewed++;
  const root = (await openControl()).element;
  const light = root.button("light");
  const first = root.click(light);
  await wait();
  assert.equal(light.getAttribute("aria-busy"), "true");
  await root.click(root.button("light"));
  assert.match(infos.pop(), /Дождитесь окончания/);
  await root.click(root.button("room-7-view"));
  assert.equal(viewed, 1);
  release();
  await first;
  assert.equal(runs, 1);
  assert.equal(light.getAttribute("aria-busy"), null);

  // Сбой команды виден ведущему и не блокирует следующую.
  api.setLighting = async () => {
    throw Error("нет света");
  };
  await root.click(root.button("light"));
  assert.match(errors.pop(), /нет света/);
  api.setLighting = async () => runs++;
  await root.click(root.button("light"));
  assert.equal(runs, 2);
});

test("unavailable commands explain why and do nothing", async () => {
  let runs = 0;
  api.distributor = () => runs++;
  api.setLighting = () => runs++;
  const root = (await openControl()).element;
  await root.click(root.button("distributor"));
  assert.match(infos.pop(), /Выделите один токен Распределителя/);

  // Окно ещё не обновилось, а активным стал другой ведущий.
  users.activeGM = { isSelf: false, name: "Другой" };
  await root.click(root.button("light"));
  assert.match(warnings.pop(), /активный ведущий: Другой/);
  assert.equal(runs, 0);

  const boss = doc({
    id: "boss",
    actor: doc({ flags: { [ID]: { boss: true } } })
  });
  users.activeGM = { isSelf: true, name: "ГМ" };
  canvas.tokens.controlled = [{ document: boss }];
  fire("controlToken");
  await wait();
  await root.click(root.button("distributor"));
  assert.equal(runs, 1);
});

test("battle and return ask for confirmation", async () => {
  const D = foundry.applications.api.DialogV2;
  const asked = [];
  let answer = "cancel";
  D.wait = async o => {
    asked.push(o.window.title);
    return o.buttons.find(b => b.action === answer).callback();
  };
  const root = (await openControl()).element;
  await root.click(root.button("room-7-battle"));
  assert.equal(room.tokens.length, 0);
  answer = "ok";
  await root.click(root.button("room-7-battle"));
  assert.equal(heroes(room).length, 1);
  assert.equal(canvas.scene, room);

  await wait();
  assert.match(root.top.innerHTML, /Незавершённые бои/);
  assert.equal(root.button("room-7-battle").label, "Продолжить");
  answer = "cancel";
  await root.click(root.button("fight-room-ret"));
  assert.equal(heroes(room).length, 1);
  answer = "ok";
  await root.click(root.button("fight-room-ret"));
  assert.equal(heroes(room).length, 0);
  assert.equal(canvas.scene, lower);
  assert.deepEqual(asked, [
    "Бой в комнате",
    "Бой в комнате",
    "Вернуться на палубу",
    "Вернуться на палубу"
  ]);
  await wait();
  assert.doesNotMatch(root.top.innerHTML, /Незавершённые бои/);
});

test("a battle does not start when the GM changes during confirmation", async () => {
  foundry.applications.api.DialogV2.wait = async () => {
    users.activeGM.isSelf = false;
    return true;
  };
  const root = (await openControl()).element;
  await root.click(root.button("room-7-battle"));
  assert.equal(room.tokens.length, 0);
  assert.match(warnings.pop(), /активный ведущий/);
});

test("the journal opens on the room page", async () => {
  const opened = [];
  const root = (await openControl()).element;
  await root.click(root.button("room-7-journal"));
  assert.match(warnings.pop(), /№7 не найдена/);
  game.journal.push({
    id: "journal",
    sheet: { render: o => opened.push(o.pageId) }
  });
  await root.click(root.button("room-7-journal"));
  assert.deepEqual(opened, ["page"]);
  await root.click(root.button("room-8-journal"));
  assert.match(infos.pop(), /Нет заметки «8»/);
});

test("search and keyboard", async () => {
  const root = (await openControl()).element;
  const names = () => root.rooms.rows.map(r => r.buttons[0].dataset.room);
  const search = text => {
    root.input.value = text;
    root.input.onInput();
  };
  assert.deepEqual(names(), ["7", "8"]);
  assert.equal(root.count.textContent, "Всего комнат: 2.");
  search("елоч");
  assert.deepEqual(names(), ["8"]);
  assert.equal(root.count.textContent, "Найдено: 1.");

  // Обновление окна не сбрасывает поиск.
  fire("updateScene");
  await wait();
  assert.deepEqual(names(), ["8"]);
  search("нет такой");
  assert.deepEqual(names(), []);
  assert.match(root.count.textContent, /Ничего не найдено/);

  root.input.focus();
  root.key("Escape");
  await wait();
  assert.equal(root.input.value, "");
  assert.deepEqual(names(), ["7", "8"]);

  const focused = () => document.activeElement.dataset.focus;
  root.key("Enter");
  assert.equal(focused(), "room-7-journal");
  root.input.focus();
  root.key("ArrowDown");
  assert.equal(focused(), "room-7-journal");
  root.key("ArrowRight");
  assert.equal(focused(), "room-7-view");
  root.key("ArrowLeft");
  assert.equal(focused(), "room-7-journal");
  root.key("ArrowRight");
  root.key("ArrowDown");
  assert.equal(focused(), "room-8-view");
  root.key("Home");
  assert.equal(focused(), "room-7-view");
  root.key("End");
  assert.equal(focused(), "room-8-view");
  // Перерисовка списка возвращает фокус на ту же кнопку.
  const before = document.activeElement;
  fire("updateScene");
  await wait();
  assert.notEqual(document.activeElement, before);
  assert.equal(focused(), "room-8-view");
  root.key("ArrowUp");
  root.key("ArrowUp");
  assert.equal(focused(), "search");
});

// Обновление прежнего окна ещё отложено, а новое уже открывается.
test("the window reopens right after closing", async () => {
  let release;
  const first = await openControl();
  api.setLighting = () => new Promise(resolve => (release = resolve));
  const command = first.element.click(first.element.button("light"));
  await wait();
  fire("updateScene");
  close(first);
  const opening = openControl();
  // команда прежнего окна заканчивается во время открытия нового
  release();
  await command;
  const second = await opening;
  assert.equal(second, dialogs[1]);
  const count = hookCount();
  assert(count > 0);
  await wait();
  assert.equal(hookCount(), count);
  second.element.count.textContent = "";
  fire("updateScene");
  await wait();
  assert.equal(second.element.count.textContent, "Всего комнат: 2.");
});

test("the search text does not survive closing", async () => {
  const dialog = await openControl();
  dialog.element.input.value = "8";
  dialog.element.input.onInput();
  close(dialog);
  const root = (await openControl()).element;
  assert.equal(root.input.value, "");
  assert.equal(root.rooms.rows.length, 2);
});

test("the window follows every change it shows", async () => {
  const root = (await openControl()).element;
  for (const name of [
    "canvasReady",
    "updateScene",
    "createScene",
    "deleteScene",
    "createToken",
    "deleteToken",
    "updateToken",
    "controlToken",
    "updateActor",
    "createCombat",
    "updateCombat",
    "deleteCombat",
    "updateUser",
    "userConnected",
    "createNote",
    "updateNote",
    "deleteNote",
    "createJournalEntry",
    "deleteJournalEntry",
    "updateSetting"
  ]) {
    root.count.textContent = "";
    fire(name);
    await wait();
    assert.equal(root.count.textContent, "Всего комнат: 2.", name);
  }
});
