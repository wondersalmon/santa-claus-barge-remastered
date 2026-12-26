// Сцены палуб: заметки комнат и цветной свет. Боевые карты собирает build/battle.mjs.
import { LIGHTS, ROOM_RECTS, lightDoc } from "./battle.mjs";
import { mkId, stats, warn } from "./common.mjs";
import { MODULE_ID } from "./target.mjs";

const DECK_PX = 100; // размер клетки в пикселях

// Координаты — центры меток в миниатюре 664x900 (масштаб 6200/664).
const K = 6200 / 664;
export const LOWER_PINS = {
  1: [330, 52],
  2: [330, 100],
  3: [490, 82],
  4: [178, 90],
  5: [330, 168],
  6: [437, 153],
  7: [258, 153],
  8: [262, 225],
  9: [166, 192],
  10: [381, 228],
  11: [381, 277],
  12: [443, 228],
  13: [443, 277],
  14: [511, 228],
  15: [511, 277],
  16: [381, 409],
  17: [381, 358],
  18: [443, 409],
  19: [443, 358],
  20: [511, 409],
  21: [511, 358],
  22: [258, 332],
  23: [229, 332],
  24: [181, 332],
  25: [143, 372],
  26: [294, 380],
  27: [228, 404],
  28: [170, 404],
  29: [155, 452],
  30: [197, 468],
  31: [243, 468],
  32: [294, 470],
  33: [373, 488],
  34: [414, 486],
  35: [462, 486],
  36: [516, 486],
  37: [213, 611],
  38: [407, 572],
  39: [495, 572],
  40: [400, 664],
  41: [496, 664],
  42: [484, 773],
  43: [330, 774],
  44: [186, 773],
  45: [570, 263],
  46: [575, 490],
  47: [576, 570],
  48: [576, 664],
  49: [575, 727],
  50: [576, 774],
  51: [86, 773],
  52: [86, 545],
  53: [86, 322],
  54: [84, 157]
};
const UPPER_PINS = {
  "1.1a": [330, 40],
  "1.1b": [330, 433],
  "1.1c": [330, 830],
  1.2: [196, 157],
  1.3: [330, 182],
  1.4: [453, 138],
  1.5: [196, 570],
  1.6: [289, 567],
  1.7: [447, 489],
  1.8: [474, 570],
  1.9: [200, 783],
  "1.10": [365, 783],
  1.11: [500, 783]
};

function note(key, entryId, pageId, label, [px, py], i) {
  return {
    _id: mkId(`note:${key}`),
    entryId,
    pageId,
    x: Math.round(px * K),
    y: Math.round(py * K),
    elevation: 0,
    sort: i,
    texture: { src: "icons/svg/book.svg", tint: null },
    iconSize: 60,
    text: label,
    fontFamily: "Signika",
    fontSize: 36,
    textAnchor: 1,
    textColor: "#ffffff",
    global: false,
    flags: {}
  };
}

export function buildScenes(chapters, entryOf) {
  const lowerNotes = [];
  let i = 0;
  for (const [n, pos] of Object.entries(LOWER_PINS)) {
    const t = entryOf.get(`room-${n}`);
    if (!t) {
      warn(`сцена «Нижняя палуба»: нет страницы комнаты ${n}`);
      continue;
    }
    lowerNotes.push(note(`lower:${n}`, t.entryId, t.pageId, n, pos, i++));
  }
  const deckPage = [...entryOf.entries()].find(([, v]) =>
    /^Верхняя палуба/i.test(v.title)
  )?.[1];
  const upperNotes = [];
  i = 0;
  if (deckPage)
    for (const [n, pos] of Object.entries(UPPER_PINS))
      upperNotes.push(
        note(
          `upper:${n}`,
          deckPage.entryId,
          deckPage.pageId,
          n.replace(/[a-c]$/, ""),
          pos,
          i++
        )
      );
  else
    warn(
      "сцена «Верхняя палуба»: не найдена страница «Верхняя палуба…», заметки не созданы"
    );

  const scene = (key, name, file, notes, sort) => ({
    _id: mkId(`scene:${key}`),
    name,
    navigation: true,
    navName: name,
    initialLevel: mkId(`level:${key}`),
    levels: [
      {
        _id: mkId(`level:${key}`),
        name,
        elevation: { top: 25, bottom: 0 },
        background: {
          color: "#999999",
          src: `modules/${MODULE_ID}/assets/maps/${file}`,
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
    width: 6200,
    height: 8400,
    padding: 0,
    grid: {
      type: 1,
      size: DECK_PX,
      distance: 5,
      units: "ft",
      color: "#000000",
      alpha: 0.2
    },
    tokenVision: false,
    fog: { mode: 0 },
    environment: { darknessLevel: 0, globalLight: { enabled: true } },
    notes,
    tokens: [],
    walls: [],
    lights: [],
    sounds: [],
    drawings: [],
    tiles: [],
    folder: null,
    sort,
    ownership: { default: 0 },
    flags: {},
    _stats: stats()
  });
  const upper = scene(
    "upper",
    "Верхняя палуба",
    "upper-deck.webp",
    upperNotes,
    100000
  );
  const lower = scene(
    "lower",
    "Нижняя палуба",
    "lower-deck.webp",
    lowerNotes,
    200000
  );
  // Цветные акценты света в ключевых комнатах нижней палубы (те же, что на боевых картах).
  lower.lights = Object.entries(LIGHTS).map(([room, d]) => {
    const [x0, y0, x1, y1] = ROOM_RECTS[room];
    return lightDoc(
      mkId,
      `lower:${room}`,
      ((x0 + x1) / 2) * DECK_PX,
      ((y0 + y1) / 2) * DECK_PX,
      d
    );
  });
  return [upper, lower];
}
