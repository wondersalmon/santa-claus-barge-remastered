// Маленький мир для проверок боя: две палубы, комната №7 и токены с записанными (_source) и показанными значениями.
import { ID, collection, doc, ids } from "./foundry.mjs";

let seq = 0;
// Токен как в Foundry 14: _source — записанное, поля документа во время анимации отстают.
export const token = (scene, raw) => {
  const src = structuredClone({
    width: 1,
    height: 1,
    x: 0,
    y: 0,
    hidden: false,
    actorLink: false,
    delta: {},
    ...raw
  });
  src._id = raw._id ?? "t" + ++seq;
  src.flags ??= {};
  const t = doc({
    ...structuredClone(src),
    _source: src,
    parent: scene,
    toObject: () => structuredClone({ ...src, flags: t.flags })
  });
  t.flags = src.flags;
  t.actor = {
    id: src.actorId,
    type: "character",
    hasPlayerOwner: true,
    name: src.actorId
  };
  if (src.flags[ID]?.mob) t.actor = { id: src.actorId, type: "npc" };
  return t;
};
export const put = (o, path, v) => {
  const keys = path.split("."),
    last = keys.pop();
  let at = o;
  for (const k of keys) at = at[k] ??= {};
  if (last.startsWith("-=")) delete at[last.slice(2)];
  else at[last] = v;
};
export const scene = (
  id,
  { flags = {}, tokens = [], walls = [], viewed = false } = {}
) => {
  const s = doc({
    id,
    name: id,
    flags: { [ID]: flags },
    grid: { size: 100, distance: 5 },
    width: 3000,
    height: 7000,
    levels: { contents: [{ id: "level" }] },
    walls,
    viewed
  });
  s.regions = collection([]);
  s.tokens = collection(tokens.map(t => token(s, t)));
  s.activate = async () => {
    canvas.scene = s;
  };
  s.createEmbeddedDocuments = async (_, rows) =>
    rows.map(r => {
      const t = token(s, r);
      s.tokens.push(t);
      return t;
    });
  s.deleteEmbeddedDocuments = async (type, ids) => {
    const k = type === "Region" ? "regions" : "tokens";
    s[k] = collection(s[k].filter(t => !ids.includes(t.id)));
  };
  s.updateEmbeddedDocuments = async (_, rows, options = {}) => {
    for (const q of rows) {
      const t = s.tokens.get(q._id);
      // как в ядре: перемещение записывается в переданные параметры, тот же токен второй раз с ними не двигается
      if ("x" in q || "y" in q)
        Object.defineProperty((options._movement ??= {}), q._id, { value: {} });
      for (const [k, v] of Object.entries(q)) {
        if (k === "_id") continue;
        // открытая сцена с анимацией или стеной на пути не доводит токен до места
        if (
          (k === "x" || k === "y") &&
          s.viewed &&
          !(options.animate === false && options.constrainOptions?.ignoreWalls)
        )
          continue;
        if (k === "flags") {
          t.flags = t._source.flags = structuredClone(v);
          continue;
        }
        put(t._source, k, v);
        if (!((k === "x" || k === "y") && s.viewed)) put(t, k, v);
      }
    }
  };
  return s;
};
export const spots = [];
for (let x = 0; x < 6; x++)
  for (let y = 0; y < 4; y++) spots.push({ x: x * 100, y: y * 100 });
export const world = (lowerTokens, options = {}) => {
  const lower = scene(ids.sceneLower, {
      tokens: lowerTokens,
      viewed: options.viewed
    }),
    upper = scene(ids.sceneUpper, { tokens: options.upper ?? [] });
  const room = scene("room", {
    flags: { battle: { ox: 1000, oy: 1000, spots, room: 7 } },
    walls: options.walls
  });
  game.scenes = collection([upper, lower, room]);
  game.combats = [];
  canvas.scene = options.from === "upper" ? upper : lower;
  return { lower, upper, room };
};
export const heroes = s => s.tokens.filter(t => !t.flags[ID]?.mob);
export const near = (id, x = 1100, extra = {}) => ({
  _id: id,
  name: id,
  actorId: "actor-" + id,
  x,
  y: 1100,
  ...extra
});
