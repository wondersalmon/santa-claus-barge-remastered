// Посадочная сцена: отдельный Adventure-пак `landing` внутри основного модуля (необязательная установка).
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { marked } from "marked";
import { ClassicLevel } from "classic-level";
import sharp from "sharp";
import { loadChapters } from "./chapters.mjs";
import { TITLE } from "./target.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "landing");
// Контекст сборки основного модуля задаётся в buildLandingPack.
let MODULE_ID, OUT, mkId, stats;

// Стартовая сцена: стол Гринча в таверне «Конец Надежды». До 6 досье заговорщиков (слоты под портреты героев) и ряд заметок снизу.
// Шесть вариантов раскладки под число игроков (1–6): досье по центру. Слоты каждого варианта уходят в ids.json (landingVariants),
// в сцене активный вариант хранится во флаге slots; по слотам модуль ставит токены героев.
const LANDING = {
  W: 1920,
  H: 1080,
  ticketW: 560,
  ticketH: 324,
  slot: 220,
  pitchX: 590,
  pitchY: 340,
  topY: 200,
  areaCenterY: 532,
  maxPlayers: 6
};
function layoutSlots(n) {
  const { W, ticketW, ticketH, slot, pitchX, pitchY, topY, areaCenterY } =
    LANDING;
  const perRow = n <= 3 ? [n] : n === 4 ? [2, 2] : n === 5 ? [3, 2] : [3, 3];
  const y0 = perRow.length === 1 ? Math.round(areaCenterY - ticketH / 2) : topY;
  return perRow.flatMap((cnt, r) =>
    Array.from({ length: cnt }, (_, c) => {
      const tx = Math.round(W / 2 - ticketW / 2 + (c - (cnt - 1) / 2) * pitchX),
        ty = y0 + r * pitchY;
      return {
        x: tx + 30 + slot / 2,
        y: ty + 40 + slot / 2,
        ticketX: tx,
        ticketY: ty
      };
    })
  );
}
const LANDING_VARIANTS = Object.fromEntries(
  Array.from({ length: LANDING.maxPlayers }, (_, i) => [
    i + 1,
    layoutSlots(i + 1)
  ])
);
const LANDING_SLOTS = LANDING_VARIANTS[LANDING.maxPlayers];
const LANDING_PINS = [
  [520, 960, "О приключении", "about"],
  [960, 960, "Приглашение Гринча", "letter"],
  [1400, 960, "Для ведущего", "gm"]
];

const ART = path.join(SRC, "art");
// Эмблема баржи: тёмные чернила → золотистый оттиск на прозрачном фоне.
async function emblemUri(size) {
  const { data, info } = await sharp(path.join(ART, "emblem.png"))
    .resize(size, size)
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(info.width * info.height * 4);
  for (let i = 0; i < data.length; i++) {
    const a = Math.max(0, Math.min(255, (235 - data[i]) * 2.2));
    out[i * 4] = 0xd6;
    out[i * 4 + 1] = 0xc2;
    out[i * 4 + 2] = 0x8a;
    out[i * 4 + 3] = a;
  }
  const buf = await sharp(out, {
    raw: { width: info.width, height: info.height, channels: 4 }
  })
    .png()
    .toBuffer();
  return `data:image/png;base64,${buf.toString("base64")}`;
}

async function buildLanding(outFile, slots) {
  const emblem = await emblemUri(220);
  const { W, H, ticketW, ticketH, slot } = LANDING;
  const type = "font-family=\"'Courier New', Courier, monospace\"";
  const folders = slots
    .map((t, i) => {
      const x = t.ticketX,
        y = t.ticketY,
        sx = x + 30,
        sy = y + 40,
        tx = sx + slot + 28,
        rx = x + ticketW - 30;
      const stats = [0, 1, 2, 3, 4, 5]
        .map(
          k =>
            '<rect x="' +
            (x + 30 + k * 84) +
            '" y="' +
            (y + 292) +
            '" width="76" height="26" rx="3" fill="#f6f1e2" stroke="#8c7a52" stroke-width="1.5"/>'
        )
        .join("");
      return (
        "<g>" +
        '<g filter="url(#sh)"><rect x="' +
        x +
        '" y="' +
        y +
        '" width="' +
        ticketW +
        '" height="' +
        ticketH +
        '" rx="8" fill="#c39a5c"/></g>' +
        '<rect x="' +
        x +
        '" y="' +
        y +
        '" width="' +
        ticketW +
        '" height="' +
        ticketH +
        '" rx="8" filter="url(#card)"/>' +
        '<path d="M' +
        x +
        " " +
        (y + 34) +
        "V" +
        (y + 8) +
        "Q" +
        x +
        " " +
        y +
        " " +
        (x + 8) +
        " " +
        y +
        "H" +
        (x + 230) +
        "L" +
        (x + 252) +
        " " +
        (y + 34) +
        'Z" fill="#a9803f" opacity=".55"/>' +
        '<text x="' +
        (x + 20) +
        '" y="' +
        (y + 24) +
        '" ' +
        type +
        ' font-size="17" font-weight="bold" fill="#3b2a12" letter-spacing="2">ЛИЧНОЕ ДЕЛО</text>' +
        '<text x="' +
        (x + ticketW - 22) +
        '" y="' +
        (y + 24) +
        '" text-anchor="end" ' +
        type +
        ' font-size="17" font-weight="bold" fill="#3b2a12" letter-spacing="2">№ ' +
        String(i + 1).padStart(2, "0") +
        "</text>" +
        '<rect x="' +
        (x + 14) +
        '" y="' +
        (y + 36) +
        '" width="' +
        (ticketW - 28) +
        '" height="' +
        (ticketH - 46) +
        '" fill="#f1ebd9"/>' +
        '<rect x="' +
        (x + 14) +
        '" y="' +
        (y + 36) +
        '" width="' +
        (ticketW - 28) +
        '" height="' +
        (ticketH - 46) +
        '" filter="url(#sheet)"/>' +
        '<rect x="' +
        sx +
        '" y="' +
        sy +
        '" width="' +
        slot +
        '" height="' +
        slot +
        '" fill="#d8cfb6" stroke="#6b5a36" stroke-width="2"/>' +
        '<path d="M' +
        (sx + 168) +
        " " +
        (sy - 14) +
        'v34a9 9 0 0 0 18 0v-30a14 14 0 0 0-28 0v28" fill="none" stroke="#8d8d8d" stroke-width="2.4"/>' +
        '<text x="' +
        tx +
        '" y="' +
        (y + 74) +
        '" ' +
        type +
        ' font-size="13" fill="#6b5a36" letter-spacing="2">ЗАГОВОРЩИК</text>' +
        '<line x1="' +
        tx +
        '" y1="' +
        (y + 112) +
        '" x2="' +
        rx +
        '" y2="' +
        (y + 112) +
        '" stroke="#3b2a12" stroke-width="1.6"/>' +
        '<text x="' +
        tx +
        '" y="' +
        (y + 134) +
        '" ' +
        type +
        ' font-size="13" fill="#6b5a36" letter-spacing="2">КЛАСС / ПОДКЛАСС</text>' +
        '<line x1="' +
        tx +
        '" y1="' +
        (y + 168) +
        '" x2="' +
        rx +
        '" y2="' +
        (y + 168) +
        '" stroke="#3b2a12" stroke-width="1.6"/>' +
        '<text x="' +
        tx +
        '" y="' +
        (y + 236) +
        '" ' +
        type +
        ' font-size="12" fill="#6b5a36" letter-spacing="2">ПОДПИСЬ</text>' +
        '<line x1="' +
        (tx + 84) +
        '" y1="' +
        (y + 238) +
        '" x2="' +
        rx +
        '" y2="' +
        (y + 238) +
        '" stroke="#3b2a12" stroke-width="1.4"/>' +
        '<line x1="' +
        (x + 24) +
        '" y1="' +
        (y + 270) +
        '" x2="' +
        (x + ticketW - 24) +
        '" y2="' +
        (y + 270) +
        '" stroke="#9c8a5e" stroke-width="1.5" stroke-dasharray="3 6"/>' +
        '<text x="' +
        (x + 30) +
        '" y="' +
        (y + 286) +
        '" ' +
        type +
        ' font-size="11" fill="#6b5a36" letter-spacing="1">НАБОР ХАРАКТЕРИСТИК · РАСПРЕДЕЛИТЕ ПО СВОЕМУ ВЫБОРУ</text>' +
        stats +
        "</g>"
      );
    })
    .join("\n");
  const planks = Array.from(
    { length: 9 },
    (_, k) =>
      '<rect x="0" y="' +
      (k * 126 + ((k * 37) % 20)) +
      '" width="' +
      W +
      '" height="3" fill="#050302" opacity=".55"/>'
  ).join("");
  const rings =
    '<circle cx="250" cy="880" r="46" fill="none" stroke="#000" stroke-width="5" opacity=".22"/><circle cx="1690" cy="960" r="40" fill="none" stroke="#000" stroke-width="4" opacity=".2"/>';
  const svg =
    '<svg width="' +
    W +
    '" height="' +
    H +
    '" xmlns="http://www.w3.org/2000/svg">' +
    "<defs>" +
    '<filter id="sh" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="8" stdDeviation="9" flood-color="#000" flood-opacity=".6"/></filter>' +
    '<filter id="wood" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.003 0.16" numOctaves="4" seed="11"/><feColorMatrix type="matrix" values="0.17 0 0 0 0.03  0.1 0 0 0 0.018  0.05 0 0 0 0.01  0 0 0 0 1"/></filter>' +
    '<filter id="card" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="3" seed="4"/><feColorMatrix type="matrix" values="0 0 0 0 0.35  0 0 0 0 0.24  0 0 0 0 0.1  0 0 0 0.35 -0.05"/></filter>' +
    '<filter id="sheet" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.05 0.5" numOctaves="2" seed="9"/><feColorMatrix type="matrix" values="0 0 0 0 0.55  0 0 0 0 0.45  0 0 0 0 0.25  0 0 0 0.22 -0.03"/></filter>' +
    '<radialGradient id="glow" cx="50%" cy="46%" r="62%"><stop offset="0" stop-color="#ffb255" stop-opacity=".42"/><stop offset=".55" stop-color="#ff8a2a" stop-opacity=".08"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>' +
    '<radialGradient id="vig" cx="50%" cy="50%" r="75%"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".78"/></radialGradient>' +
    '<linearGradient id="top" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a0604" stop-opacity=".8"/><stop offset="1" stop-color="#0a0604" stop-opacity="0"/></linearGradient>' +
    "</defs>" +
    '<rect width="' +
    W +
    '" height="' +
    H +
    '" fill="#2a1d14"/><rect width="' +
    W +
    '" height="' +
    H +
    '" filter="url(#wood)"/>' +
    planks +
    rings +
    '<rect width="' +
    W +
    '" height="' +
    H +
    '" fill="url(#glow)"/><rect width="' +
    W +
    '" height="' +
    H +
    '" fill="url(#vig)"/>' +
    '<rect width="' +
    W +
    '" height="200" fill="url(#top)"/>' +
    '<image href="' +
    emblem +
    '" x="' +
    (W / 2 - 520) +
    '" y="32" width="96" height="96"/>' +
    folders +
    "</svg>";
  await mkdir(path.dirname(outFile), { recursive: true });
  await sharp(Buffer.from(svg)).webp({ quality: 90 }).toFile(outFile);
}

// Штамп «ПРИНЯТ» (токен на стартовой сцене): красный круглый оттиск с потёртостями на прозрачном фоне.
async function buildSeal(outFile) {
  const SZ = 256;
  const svg = `<svg width="${SZ}" height="${SZ}" xmlns="http://www.w3.org/2000/svg">
<defs><filter id="w" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  9 0 0 0 -3.6" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/></filter></defs>
<g filter="url(#w)" fill="none" stroke="#9b1c14" transform="rotate(-12 128 128)">
<circle cx="128" cy="128" r="116" stroke-width="9"/><circle cx="128" cy="128" r="98" stroke-width="3"/>
<line x1="40" y1="98" x2="216" y2="98" stroke-width="3"/><line x1="40" y1="158" x2="216" y2="158" stroke-width="3"/>
<text x="128" y="145" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-weight="bold" font-size="36" letter-spacing="2" fill="#9b1c14" stroke="none">ПРИНЯТ</text>
<text x="128" y="82" text-anchor="middle" font-family="Georgia, serif" font-size="20" letter-spacing="5" fill="#9b1c14" stroke="none">В ЗАГОВОР</text>
<text x="128" y="190" text-anchor="middle" font-family="Georgia, serif" font-size="20" letter-spacing="5" fill="#9b1c14" stroke="none">★ ★ ★</text>
</g></svg>`;
  await mkdir(path.dirname(outFile), { recursive: true });
  await sharp(Buffer.from(svg))
    .webp({ quality: 92, alphaQuality: 100 })
    .toFile(outFile);
}

function buildJournals(chapters) {
  const pageOf = new Map();
  const entries = chapters.map((ch, ci) => {
    const entryId = mkId(`entry:${ch.key}`);
    return {
      _id: entryId,
      name: ch.name,
      pages: ch.pages.map((p, i) => {
        const pageId = mkId(`page:${ch.key}:${p.key}`);
        pageOf.set(p.key, { entryId, pageId });
        return {
          _id: pageId,
          name: p.title,
          type: "text",
          title: { show: true, level: 1 },
          text: { format: 1, content: marked.parse(p.md.trim()) },
          sort: (i + 1) * 100000,
          ownership: { default: -1 },
          flags: {},
          _stats: stats()
        };
      }),
      folder: null,
      sort: (ci + 1) * 100000,
      ownership: { default: ch.observer ? 2 : 0 },
      flags: {},
      _stats: stats()
    };
  });
  return { entries, pageOf };
}

function note(key, t, label, x, y, i) {
  return {
    _id: mkId(`note:${key}`),
    entryId: t.entryId,
    pageId: t.pageId,
    x,
    y,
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
    levels: [],
    flags: {}
  };
}

const plainSlot = ({ x, y, ticketX, ticketY }) => ({ x, y, ticketX, ticketY });

function buildScene(pageOf) {
  const pages = {
    about: pageOf.get("welcome-about"),
    letter: pageOf.get("welcome-letter"),
    gm: pageOf.get("landing-gm")
  };
  const notes = LANDING_PINS.map(([x, y, label, k], i) => {
    if (!pages[k]) throw new Error(`нет страницы для заметки «${label}»`);
    return note(`landing:${k}`, pages[k], label, x, y, i);
  });
  const levelId = mkId("level:landing");
  return {
    _id: mkId("scene:landing"),
    name: "Добро пожаловать",
    navigation: true,
    navName: "Добро пожаловать",
    initialLevel: levelId,
    levels: [
      {
        _id: levelId,
        name: "Добро пожаловать",
        elevation: { top: 20, bottom: 0 },
        background: {
          color: "#14213a",
          src: `modules/${MODULE_ID}/assets/landing/landing-${LANDING.maxPlayers}.webp`,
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
    width: 1920,
    height: 1080,
    padding: 0,
    grid: {
      type: 0,
      size: 100,
      distance: 5,
      units: "ft",
      color: "#000000",
      alpha: 0
    },
    tokenVision: false,
    fog: { mode: 0 },
    environment: { darknessLevel: 0, globalLight: { enabled: true } },
    initial: { x: 960, y: 540, scale: 1 },
    notes,
    tokens: [],
    walls: [],
    lights: [],
    sounds: [],
    drawings: [],
    tiles: [],
    folder: null,
    sort: 50000,
    ownership: { default: 0 },
    flags: {
      [MODULE_ID]: {
        players: LANDING.maxPlayers,
        slots: LANDING_SLOTS.map(plainSlot)
      }
    },
    _stats: stats()
  };
}

export async function buildLandingPack(ctx) {
  ({ MODULE_ID, OUT, mkId, stats } = ctx);
  const { warn } = ctx;
  const { entries, pageOf } = buildJournals(
    await loadChapters(path.join(SRC, "src"), warn)
  );
  const scene = buildScene(pageOf);
  const advId = mkId("landing-adventure");
  const fid = mkId("folder:landing-macro");
  const lmacro = (key, name, img, fn, sort, level) => ({
    _id: mkId(`macro:landing:${key}`),
    name,
    type: "script",
    author: null,
    img,
    scope: "global",
    command: `game.modules.get("${MODULE_ID}")?.api?.${fn}?.();`,
    folder: fid,
    sort,
    ownership: { default: level },
    flags: { [MODULE_ID]: { key } },
    _stats: stats()
  });
  const macros = [
    lmacro(
      "place-heroes",
      "Расставить героев по досье",
      "icons/svg/book.svg",
      "placeHeroes",
      100000,
      0
    ),
    lmacro(
      "roll-stats",
      "Бросить характеристики",
      "icons/svg/d20-grey.svg",
      "rollStats",
      200000,
      2
    ),
    lmacro(
      "set-players",
      "Изменить число мест",
      "icons/svg/hanging-sign.svg",
      "setPlayersDialog",
      300000,
      0
    ),
    lmacro(
      "edit-landing",
      "Оформить стартовую сцену",
      "icons/svg/book.svg",
      "editLanding",
      500000,
      0
    ),
    lmacro(
      "reset-rolls",
      "Сбросить броски характеристик",
      "icons/svg/cancel.svg",
      "resetRolls",
      400000,
      0
    )
  ];
  const folders = [
    {
      _id: fid,
      name: `Баржа: сбор заговорщиков`,
      type: "Macro",
      color: "#6b7fb0",
      sorting: "a",
      sort: 600000,
      folder: null,
      description: "",
      flags: {},
      _stats: stats()
    }
  ];
  const adventure = {
    _id: advId,
    name: `${TITLE}: сбор заговорщиков`,
    img: `modules/${MODULE_ID}/assets/landing/seal.webp`,
    caption: "Стартовая сцена: стол Гринча и досье заговорщиков",
    description:
      "<p>Стол Гринча в таверне «Конец Надежды»: досье заговорщиков (от одного до шести, по числу игроков) под портреты героев, штамп «Принят» при вступлении в заговор, бросок характеристик и вводные тексты. Необязательная часть приключения.</p>",
    actors: [],
    combats: [],
    items: [],
    journal: entries,
    scenes: [scene],
    tables: [],
    macros,
    cards: [],
    playlists: [],
    folders,
    sort: 0,
    flags: {},
    _stats: stats()
  };
  const packDir = path.join(OUT, "packs", "landing");
  await mkdir(packDir, { recursive: true });
  const db = new ClassicLevel(packDir, {
    keyEncoding: "utf8",
    valueEncoding: "json"
  });
  await db.open();
  await db.put(`!adventures!${advId}`, adventure);
  await db.close();
  const variants = {};
  for (const [n, slots] of Object.entries(LANDING_VARIANTS)) {
    await buildLanding(
      path.join(OUT, "assets", "landing", `landing-${n}.webp`),
      slots
    );
    variants[n] = {
      image: `modules/${MODULE_ID}/assets/landing/landing-${n}.webp`,
      slots: slots.map(plainSlot)
    };
  }
  await buildSeal(path.join(OUT, "assets", "landing", "seal.webp"));
  console.log(
    `стартовая сцена: страниц ${entries.reduce((s, e) => s + e.pages.length, 0)}, вариантов раскладки ${Object.keys(variants).length}`
  );
  return {
    landingAdventureId: advId,
    sceneLanding: scene._id,
    landingSlots: LANDING_SLOTS.map(plainSlot),
    landingVariants: variants
  };
}
