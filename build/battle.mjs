import { rooms as ROOM_RECTS, plan, scale, walls, crosses } from "./rooms.mjs";
export { ROOM_RECTS };
import { mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const GRID = 100;
const MARGIN = 6; // запас вокруг комнаты в клетках: место для подхода и отступления, виден соседний коридор
const S = scale; // границы комнат заданы в клетках: номер -> [x0, y0, x1, y1]
// Цветные акценты света: по тексту весь корабль освещён лампочками, поэтому общее освещение включено, а лампы только красят комнаты.
// Лампа стоит в центре комнаты. dim/bright в футах.
export const LIGHTS = {
  1: { c: "#7fb4ff", dim: 60, bright: 20, anim: "pulse" },
  13: { c: "#ffc070", dim: 40, bright: 10 },
  40: { c: "#cfe8ff", dim: 45, bright: 10 },
  42: { c: "#ff7a2a", dim: 55, bright: 10, anim: "torch" },
  43: { c: "#5aa0ff", dim: 50, bright: 15, anim: "pulse" },
  44: { c: "#ffd28a", dim: 40, bright: 10 }
};
export function lightDoc(mkId, key, x, y, d) {
  return {
    _id: mkId(`light:${key}`),
    x: Math.round(x),
    y: Math.round(y),
    rotation: 0,
    walls: false,
    vision: false,
    hidden: false,
    elevation: 0,
    flags: {},
    config: {
      negative: false,
      priority: 0,
      alpha: 0.3,
      angle: 360,
      bright: d.bright,
      color: d.c,
      coloration: 1,
      dim: d.dim,
      attenuation: 0.5,
      luminosity: 0.4,
      saturation: 0,
      contrast: 0,
      shadows: 0,
      animation: {
        type: d.anim ?? null,
        speed: 3,
        intensity: 3,
        reverse: false
      },
      darkness: { min: 0, max: 1 }
    }
  };
}
function cropBox(rect, mapW, mapH) {
  const [a, b, c, d] = rect.map(
    (v, i) => v * S + (i < 2 ? -1 : 1) * MARGIN * GRID
  );
  const x = Math.max(0, Math.floor(a / GRID) * GRID);
  const y = Math.max(0, Math.floor(b / GRID) * GRID);
  const w = Math.min(mapW - x, Math.ceil((c - x) / GRID) * GRID);
  const h = Math.min(mapH - y, Math.ceil((d - y) / GRID) * GRID);
  return {
    x,
    y,
    w: Math.floor(w / GRID) * GRID,
    h: Math.floor(h / GRID) * GRID
  };
}

function place(room, actors, artByActor, mkId, moduleId, level) {
  const [l, t, r, b] = ROOM_RECTS[room].map(x => Math.round(x * scale));
  const entries = (plan[room] ?? [])
    .flatMap(([name, count = 1, hidden = false]) => {
      const actor = actors.find(a => a.name === name);
      if (!actor) throw Error("Нет актёра " + name);
      return Array.from({ length: count }, (_, index) => ({
        actor,
        index,
        hidden,
        size: actor.prototypeToken.width
      }));
    })
    .sort((a, b) => b.size - a.size);
  // Клетки, через которые проходит стена (перегородка, скошенный борт), для расстановки не годятся.
  const block = walls(false, level, mkId).map(wall => wall.c);
  const free = (x, y, w) => !block.some(c => crosses({ x, y }, w, w, c));
  const spots = [];
  for (let y = t; y + GRID <= b; y += GRID)
    for (let x = l; x + GRID <= r; x += GRID)
      if (free(x, y, GRID)) spots.push({ x, y });
  const used = [];
  const tokens = entries.map(({ actor, index, hidden, size }, k) => {
    const w = size * GRID;
    const options = spots.filter(
      ({ x, y }) =>
        x + w <= r &&
        y + w <= b &&
        free(x, y, w) &&
        !used.some(
          q => x < q.x + q.w && q.x < x + w && y < q.y + q.w && q.y < y + w
        )
    );
    if (!options.length) throw Error("Нет места " + room + " " + actor.name);
    // Крупных пленников размещаем подряд. Остальных распределяем по площади, оставляя южный край для героев.
    const { x, y } =
      options[
        room === 51
          ? 0
          : Math.floor(
              ((k * 0.618 + 0.42) % 1) * Math.max(1, options.length - 4)
            )
      ];
    used.push({ x, y, w });
    const art = artByActor.get(actor.name);
    const src =
      art?.tokenFile ??
      art?.pool?.[index % art.pool.length]?.replace(
        "/assets/npc/",
        "/assets/tokens/"
      ) ??
      actor.prototypeToken.texture.src;
    if (src.includes("*")) throw Error("Не разрешён путь " + src);
    const key = mkId("mob:" + room + ":" + actor.name + ":" + index);
    return {
      _id: key,
      name: actor.name,
      actorId: actor._id,
      actorLink: false,
      x,
      y,
      width: size,
      height: size,
      texture: { src },
      hidden,
      level,
      disposition: 0,
      elevation: 0,
      sort: k,
      flags: { [moduleId]: { mob: key, room } }
    };
  });
  return { tokens, spots };
}
export function prepareDecks(scenes, actors, artByActor, mkId) {
  const [upper] = scenes;
  for (const sc of scenes)
    sc.walls = walls(sc === upper, sc.initialLevel, mkId);
  const patrol = actors.find(a => a.name === "Мехагном");
  const pool = artByActor.get(patrol.name).pool;
  upper.tokens = [
    [14, 13],
    [40, 14],
    [50, 25],
    [21, 24],
    [32, 32],
    [14, 47],
    [38, 54],
    [49, 63],
    [20, 66],
    [28, 73]
  ].map(([x, y], i) => ({
    _id: mkId("patrol:" + i),
    name: patrol.name,
    actorId: patrol._id,
    actorLink: false,
    x: x * GRID,
    y: y * GRID,
    width: 1,
    height: 1,
    texture: {
      src: pool[i % pool.length].replace("/assets/npc/", "/assets/tokens/")
    },
    level: upper.initialLevel,
    disposition: 0,
    hidden: false,
    flags: {}
  }));
}
// Обрезаем линии по краю фрагмента, включая соседние комнаты и контур корпуса.
function clip(w, box, level, mkId) {
  const [x, y, u, v] = w.c,
    dx = u - x,
    dy = v - y;
  let a = 0,
    b = 1;
  for (const [p, q] of [
    [-dx, x - box.x],
    [dx, box.x + box.w - x],
    [-dy, y - box.y],
    [dy, box.y + box.h - y]
  ]) {
    if (!p && q < 0) return null;
    if (p < 0) a = Math.max(a, q / p);
    if (p > 0) b = Math.min(b, q / p);
  }
  if (a >= b) return null;
  const c = [a, b].flatMap(k => [
    Math.round(x + k * dx - box.x),
    Math.round(y + k * dy - box.y)
  ]);
  if (c[0] === c[2] && c[1] === c[3]) return null;
  return { ...w, _id: mkId(level + w._id), levels: [level], c };
}

export async function buildBattleScenes({
  OUT,
  mapSrc,
  MODULE_ID,
  mkId,
  stats,
  actors,
  artByActor,
  entryOf,
  folderId,
  warn
}) {
  const src = mapSrc;
  const { data: map, info: meta } = await sharp(src)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  await mkdir(path.join(OUT, "assets", "battle"), { recursive: true });
  const scenes = [];
  let sort = 300000;
  for (const [roomKey, rect] of Object.entries(ROOM_RECTS)) {
    const room = Number(roomKey);
    const page = entryOf.get(`room-${room}`);
    if (!page) {
      warn(`боевая карта комнаты ${room}: нет страницы в журнале`);
      continue;
    }
    const box = cropBox(rect, meta.width, meta.height);
    const rel = `assets/battle/room-${room}.webp`;
    await sharp(map, {
      raw: { width: meta.width, height: meta.height, channels: meta.channels }
    })
      .extract({ left: box.x, top: box.y, width: box.w, height: box.h })
      .webp({ quality: 82 })
      .toFile(path.join(OUT, rel));

    const levelId = mkId("level:battle:" + room);
    const layout = place(room, actors, artByActor, mkId, MODULE_ID, levelId);
    const local = ({ x, y }) => ({ x: x - box.x, y: y - box.y });
    const tokens = layout.tokens.map(t => ({
      ...t,
      ...local(t),
      _id: mkId("battle:" + t._id)
    }));
    const spots = layout.spots.map(local).reverse();
    const [x0, y0, x1, y1] = rect.map(n => n * S);
    const inner = {
      x0: x0 - box.x,
      y0: y0 - box.y,
      x1: x1 - box.x,
      y1: y1 - box.y
    };
    scenes.push({
      _id: mkId(`scene:battle:${room}`),
      name: `Бой: ${page.title}`,
      navigation: false,
      navName: "",
      journal: page.entryId,
      journalEntryPage: page.pageId,
      initialLevel: levelId,
      levels: [
        {
          _id: levelId,
          name: `Комната ${room}`,
          elevation: { top: 25, bottom: 0 },
          background: {
            color: "#999999",
            src: `modules/${MODULE_ID}/${rel}`,
            tint: "#ffffff",
            alphaThreshold: 0.75
          },
          foreground: { src: null, tint: "#ffffff", alphaThreshold: 0.75 },
          fog: { src: null },
          textures: {
            anchorX: 0.5,
            anchorY: 0.5,
            offsetX: 0,
            offsetY: 0,
            fit: "fill",
            scaleX: 1,
            scaleY: 1,
            rotation: 0
          },
          visibility: { levels: [] },
          sort: 0,
          flags: {},
          _stats: stats()
        }
      ],
      width: box.w,
      height: box.h,
      padding: 0,
      grid: {
        type: 1,
        size: GRID,
        distance: 5,
        units: "ft",
        color: "#000000",
        alpha: 0.2
      },
      tokenVision: false,
      fog: { mode: 0 },
      environment: { darknessLevel: 0, globalLight: { enabled: true } },
      notes: [],
      tokens,
      walls: walls(false, mkId("level:lower"), mkId)
        .map(w => clip(w, box, levelId, mkId))
        .filter(Boolean),
      lights: LIGHTS[room]
        ? [
            lightDoc(
              mkId,
              `battle:${room}`,
              (inner.x0 + inner.x1) / 2,
              (inner.y0 + inner.y1) / 2,
              LIGHTS[room]
            )
          ]
        : [],
      sounds: [],
      drawings: [],
      tiles: [],
      folder: folderId,
      sort: sort++,
      ownership: { default: 0 },
      flags: { [MODULE_ID]: { battle: { room, spots, ox: box.x, oy: box.y } } },
      _stats: stats()
    });
  }
  return scenes;
}
