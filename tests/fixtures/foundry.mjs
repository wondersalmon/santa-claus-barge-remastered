// Заглушки Foundry для тестов. installFoundry() заново ставит глобальные объекты.
// Состояние внутри самих скриптов (блокировки, список ремонтов) общее для тестов одного файла.
import fs from "node:fs";

export const ID = "santa-claus-barge-remastered",
  root = "dist/" + ID;
export const json = p => JSON.parse(fs.readFileSync(p, "utf8"));
export const ids = json(root + "/scripts/ids.json");
export const adv = json("work/adventure.json");
export const deployment = json(root + "/scripts/deployment.json");

export function doc(o) {
  o.id = o._id ?? o.id;
  o.flags ??= {};
  o.getFlag = (m, k) => o.flags[m]?.[k];
  o.setFlag = async (m, k, v) => {
    (o.flags[m] ??= {})[k] = v;
  };
  o.unsetFlag = async (m, k) => {
    if (o.flags[m]) delete o.flags[m][k];
  };
  return o;
}

export function collection(arr) {
  arr.get = id => arr.find(t => t.id === id);
  arr.has = id => !!arr.get(id);
  Object.defineProperty(arr, "contents", { get: () => arr });
  return arr;
}

/** Глобальные объекты Foundry. Возвращает хуки, которые поставил модуль, его уведомления и пользователей. */
export function installFoundry() {
  // есть не всегда: их создают отдельные тесты
  delete globalThis.Combat;
  delete globalThis.Sequencer;
  const callbacks = {},
    errors = [],
    warnings = [];
  globalThis.Hooks = { on: (name, fn) => (callbacks[name] = fn), once() {} };
  globalThis.CONST = { REGION_VISIBILITY: { ALWAYS: 2 } };
  globalThis.ui = {
    notifications: {
      info() {},
      warn: m => warnings.push(m),
      error: m => errors.push(m)
    }
  };
  globalThis.foundry = {
    utils: {
      escapeHTML: x => x.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`),
      fetchJsonWithTimeout: async path =>
        path.endsWith("deployment.json") ? deployment : ids
    },
    applications: {
      api: { DialogV2: { prompt: async () => 5, confirm: async () => true } }
    }
  };
  globalThis.ChatMessage = { getSpeaker: () => ({}), create: async () => {} };
  globalThis.Roll = class {
    constructor(formula) {
      this.formula = formula;
      this.total = 34;
    }
    async evaluate() {
      return this;
    }
    async toMessage() {}
  };
  const users = Array.from({ length: 4 }, (_, id) => ({
    character: {
      id: String(id),
      type: "character",
      getTokenDocument: () => ({
        toObject: () => ({ width: 1, height: 1, actorLink: true })
      })
    }
  }));
  users.activeGM = { isSelf: true };
  globalThis.game = {
    users,
    user: { id: "gm", isGM: true },
    time: { worldTime: 100 },
    scenes: collection([]),
    actors: new Set(adv.actors.map(a => a._id)),
    settings: { get: () => false }
  };
  globalThis.canvas = { scene: null, tokens: { controlled: [] } };
  globalThis.CONFIG = { TextEditor: { enrichers: [] } };
  globalThis.document = {
    createElement: tag => ({
      tag,
      dataset: {},
      setAttribute(k, v) {
        this[k] = v;
      }
    })
  };
  return { callbacks, errors, warnings, users };
}

/** Сцены приключения как документы: [верхняя палуба, нижняя палуба, …комнаты]. Открыта нижняя палуба. */
export function adventureScenes() {
  const scenes = collection(
    structuredClone(adv.scenes).map(s => {
      doc(s);
      s.tokens = collection(
        s.tokens.map(t => {
          const obj = structuredClone(t);
          return doc({ ...t, toObject: () => structuredClone(obj) });
        })
      );
      s.activate = async () => (canvas.scene = s);
      s.createEmbeddedDocuments = async (_, data) =>
        data.map(q => {
          const t = doc({
            ...q,
            id: q.flags?.[ID]?.mob ?? "hero" + q.actorId,
            toObject: () => structuredClone(q)
          });
          s.tokens.push(t);
          return t;
        });
      s.deleteEmbeddedDocuments = async (_, keys) => {
        s.tokens = collection(s.tokens.filter(t => !keys.includes(t.id)));
      };
      s.updateEmbeddedDocuments = async (_, rows) => {
        for (const q of rows) Object.assign(s.tokens.get(q._id), q);
      };
      return s;
    })
  );
  game.scenes = scenes;
  canvas.scene = scenes[1];
  return scenes;
}

/** Боевая карта комнаты с таким номером. */
export const sceneOf = (scenes, n) =>
  scenes.find(s => s.flags[ID]?.battle?.room === n);
