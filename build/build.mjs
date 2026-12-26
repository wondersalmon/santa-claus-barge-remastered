// Сборка модуля «Баржа Санта-Клаусина» Remastered: Markdown-главы -> JournalEntry, сцены, таблица подарков, ассеты, паки.
import { existsSync } from "node:fs";
import {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
  copyFile
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { marked } from "marked";
import sharp from "sharp";
import { ClassicLevel } from "classic-level";
import { configureBoss } from "./abilities.mjs";
import { assignAbilityIcons } from "./ability-icons.mjs";
import { buildActors, loadExports, RING_COLORS } from "./actors.mjs";
import { prepareDecks, buildBattleScenes } from "./battle.mjs";
import { bestiary } from "./bestiary.mjs";
import { loadChapters } from "./chapters.mjs";
import { mkId, printWarnings, stats, warn } from "./common.mjs";
import { deploymentPlan } from "./deployment.mjs";
import { giftsTable } from "./gifts.mjs";
import { buildLandingPack } from "./landing.mjs";
import { MUSIC, buildPlaylists } from "./music.mjs";
import { LOWER_PINS, buildScenes } from "./scenes.mjs";
import { MODULE_ID, VERSION, TITLE } from "./target.mjs";
import { bakeToken } from "./tokens.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// без кэша sharp не держит открытыми файлы собранного каталога
sharp.cache(false);
const FINAL = path.join(ROOT, "dist", MODULE_ID);
// сборка идёт во временный каталог: при сбое прежний dist остаётся целым
const OUT = `${FINAL}.tmp`;
// готовое приключение в JSON для тестов
const ADVENTURE = path.join(ROOT, "work", "adventure.json");

// ---------- Markdown -> страницы ----------
const renderer = new marked.Renderer();
renderer.blockquote = function ({ tokens }) {
  return `<blockquote class="bsk-readaloud">${this.parser.parse(tokens)}</blockquote>\n`;
};
renderer.image = ({ href, title, text }) => {
  const clean = href.replace(/^\.?\//, "");
  const src = /^(https?:|modules\/)/.test(href)
    ? href
    : `modules/${MODULE_ID}/${clean}`;
  return `<img src="${src}" alt="${text ?? ""}"${title ? ` title="${title}"` : ""}>`;
};
marked.setOptions({ renderer, gfm: true, breaks: false });

function toHtml(md, ctx) {
  // HTML-комментарии в модуль не идут, о каждом сборка предупреждает
  md = md.replace(/<!--([\s\S]*?)-->/g, (_, c) => {
    warn(`${ctx}: ${c.trim()}`);
    return "";
  });
  return marked.parse(md.trim());
}

// ---------- Главы ----------
function buildJournals(chapters) {
  const entryOf = new Map(); // pageKey -> {entryId,pageId,title}
  for (const ch of chapters) {
    const entryId = mkId(`entry:${ch.key}`);
    ch.entryId = entryId;
    for (const p of ch.pages) {
      if (entryOf.has(p.key))
        warn(`дубликат ключа страницы ${p.key} (${ch.file})`);
      p.pageId = mkId(`page:${ch.key}:${p.key}`);
      entryOf.set(p.key, { entryId, pageId: p.pageId, title: p.title });
    }
  }
  const link = (key, ctx) => {
    const t = entryOf.get(key);
    if (!t) {
      warn(`${ctx}: нет цели ссылки ${key}`);
      return `<em>${key}</em>`;
    }
    return `@UUID[JournalEntry.${t.entryId}.JournalEntryPage.${t.pageId}]{${t.title}}`;
  };
  const entries = chapters.map((ch, ci) => ({
    _id: ch.entryId,
    name: ch.name,
    pages: ch.pages.map((p, i) => {
      const md = p.md
        .replace(/\[\[room:([\d.]+)\]\]/g, (_, n) => `@@LINK:room-${n}@@`)
        .replace(
          /\[\[handout:([\w-]+)\]\]/g,
          (_, n) => `@@LINK:handout-${n}@@`
        );
      let html = toHtml(md, `${ch.file} «${p.title}»`);
      html = html.replace(/@@LINK:([\w.-]+)@@/g, (_, key) =>
        link(key, `${ch.file} «${p.title}»`)
      );
      return {
        _id: p.pageId,
        name: p.title,
        type: "text",
        title: { show: true, level: 1 },
        text: { format: 1, content: html },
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
  }));
  return { entries, entryOf };
}

// ---------- Карты как страницы-изображения ----------
function mapsEntry(order, entryOf) {
  const id = mkId("entry:maps");
  const rooms = [...entryOf.entries()]
    .filter(([k]) => k.startsWith("room-"))
    .sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }));
  const indexHtml =
    "<p>Номера на картах совпадают с номерами комнат. Нажмите на комнату, чтобы открыть её описание.</p><ul>" +
    rooms
      .map(
        ([, t]) =>
          `<li>@UUID[JournalEntry.${t.entryId}.JournalEntryPage.${t.pageId}]{${t.title}}</li>`
      )
      .join("") +
    "</ul>";
  const pg = (key, name, src, i) => ({
    _id: mkId(`page:maps:${key}`),
    name,
    type: "image",
    src,
    title: { show: true, level: 1 },
    image: { caption: name },
    sort: (i + 1) * 100000,
    ownership: { default: -1 },
    flags: {},
    _stats: stats()
  });
  return {
    _id: id,
    name: "Карты с пометками",
    pages: [
      pg(
        "upper",
        "Верхняя палуба (с пометками)",
        `modules/${MODULE_ID}/assets/maps/upper-deck-numbered.webp`,
        0
      ),
      pg(
        "lower",
        "Нижняя палуба (с пометками)",
        `modules/${MODULE_ID}/assets/maps/lower-deck-numbered.webp`,
        1
      ),
      {
        _id: mkId("page:maps:index"),
        name: "Указатель комнат",
        type: "text",
        title: { show: true, level: 1 },
        text: { format: 1, content: indexHtml },
        sort: 300000,
        ownership: { default: -1 },
        flags: {},
        _stats: stats()
      }
    ],
    folder: null,
    sort: order * 100000,
    ownership: { default: 0 },
    flags: {},
    _stats: stats()
  };
}

// ---------- Файлы ----------
const COVER = "huge-warehouse-of-christmas-gifts.webp";

// Портреты из files/npc: категория -> пути assets/npc/... Порядок бестиария задаёт build/bestiary.mjs.
async function scanNpc() {
  const dir = path.join(ROOT, "files", "npc");
  const manifest = {};
  for (const cat of (await readdir(dir)).sort()) {
    const files =
      cat === "bestiary"
        ? bestiary.map(b => b.art.file)
        : (await readdir(path.join(dir, cat)))
            .filter(f => f.endsWith(".webp"))
            .sort();
    manifest[cat] = files.map(f => `assets/npc/${cat}/${f}`);
  }
  return manifest;
}

async function copyAssets(manifest) {
  const files = path.join(ROOT, "files");
  const a = path.join(OUT, "assets");
  const copy = async (from, to) => {
    await mkdir(path.dirname(to), { recursive: true });
    await copyFile(from, to);
  };
  const maps = path.join(a, "maps");
  await mkdir(maps, { recursive: true });
  for (const [name, src, numbered] of [
    ["upper", "Верхняя палуба.webp", "6.jpg"],
    ["lower", "Нижняя палуба.webp", "8.jpg"]
  ]) {
    await sharp(path.join(files, "Карта", src))
      .resize(4650, 6300, { fit: "fill" })
      .webp({ quality: 84 })
      .toFile(path.join(maps, name + "-deck.webp"));
    await sharp(path.join(files, "Карта", numbered))
      .resize(3100, 4200, { fit: "fill" })
      .webp({ quality: 84 })
      .toFile(path.join(maps, name + "-deck-numbered.webp"));
  }
  let n = 0;
  for (const f of await readdir(path.join(files, "locations"))) {
    await copy(path.join(files, "locations", f), path.join(a, "locations", f));
    n++;
  }
  for (const rel of Object.values(manifest).flat()) {
    await copy(
      path.join(files, path.relative("assets", rel)),
      path.join(OUT, rel)
    );
    n++;
  }
  for (const { out } of MUSIC) {
    await copy(path.join(files, "music", out), path.join(a, "music", out));
    n++;
  }
  return n;
}

// Круглые токены с рамкой для всех пулов НПС.
// Токены с обрезкой по лицу (доли исходной картинки).
const TOKEN_CROPS = { "grinch.webp": { x: 0.22, y: 0, size: 0.62 } };

for (const [name, [x, y, size]] of Object.entries({
  ankheg: [0.12, 0.13, 0.76],
  barlgura: [0.2, 0.02, 0.6],
  water: [0.16, 0, 0.68],
  harpy: [0.25, 0, 0.5],
  girallon: [0.17, 0, 0.66],
  yeti: [0.2, 0, 0.6],
  quad: [0.06, 0, 0.88],
  ice: [0.13, 0, 0.74],
  mimic: [0.04, 0.02, 0.92],
  statue: [0.22, 0, 0.56],
  steam: [0.18, 0.01, 0.64],
  tree: [0.12, 0.01, 0.76]
}))
  TOKEN_CROPS[name + ".webp"] = { x, y, size };
async function bakeTokens(manifest) {
  for (const [cat, list] of Object.entries(manifest)) {
    const color = RING_COLORS[cat] ?? "#c9a24a";
    for (const rel of list)
      await bakeToken(
        path.join(OUT, rel),
        path.join(OUT, rel.replace("assets/npc/", "assets/tokens/")),
        color,
        TOKEN_CROPS[path.basename(rel)] ?? null
      );
  }
}

function moduleJson() {
  return {
    id: MODULE_ID,
    title: TITLE,
    description: DESCRIPTION_HTML,
    version: VERSION,
    compatibility: { minimum: "14", verified: "14.370" },
    authors: [
      { name: "Павлов Фёдор", flags: {} },
      { name: "wondersalmon", flags: {} }
    ],
    esmodules: ["scripts/main.mjs"],
    styles: ["styles/bsk.css"],
    languages: [],
    relationships: {
      systems: [
        { id: "dnd5e", type: "system", compatibility: { minimum: "6.1.0" } }
      ]
    },
    packs: [
      {
        name: "adventure",
        label: TITLE,
        path: "packs/adventure",
        type: "Adventure",
        system: "dnd5e",
        ownership: { PLAYER: "NONE", ASSISTANT: "OWNER" }
      },
      {
        name: "landing",
        label: `${TITLE}: сбор заговорщиков`,
        path: "packs/landing",
        type: "Adventure",
        system: "dnd5e",
        ownership: { PLAYER: "NONE", ASSISTANT: "OWNER" }
      }
    ]
  };
}

const BLURB = [
  "Рождество — праздник, который Санта-Клаус дарит всем уже сотни лет. Но сегодня на борту Астральной Баржи «Санта-Клаусина», бороздящей планы бытия, неспокойно: кто-то задумал положить конец празднику.",
  "Вас позвал Гринч — гоблин, которому плохо сформулированное желание однажды испортило жизнь. За дверью таверны «Конец Надежды» в Сигиле вас ждёт плавучая фабрика подарков, её эльфы, гоблины, мехагномы и ожившие снеговики — и сам Санта, пока он не покинул корабль.",
  "Изучите Баржу, договоритесь или сразитесь, подберите момент — и решите, что делать с Рождеством."
];
const FACTS = ["4 героя 7 уровня", "4–6 часов игры", "D&D 5e"];
const RECOMMEND =
  "Для смены формы выделите Санту и запустите «Следующая фаза Санты». Для Распределителя используйте действия листа или макрос управления. Анимации необязательны.";
const CREDITS =
  "Автор приключения: Павлов Фёдор. Вёрстка оригинального документа: Eliza Moore. Сборка для Foundry VTT: wondersalmon.";
const DESCRIPTION_HTML = `${BLURB.map(t => `<p>${t}</p>`).join("")}<p><strong>${FACTS.join(" · ")}</strong></p><p>${RECOMMEND}</p><p><em>${CREDITS}</em></p>`;

// Замена прежней сборки готовой; если переименовать не удалось, прежняя возвращается на место.
// Windows не даёт переименовать каталог, пока sharp, антивирус или индексатор держат в нём файл.
async function renameRetry(from, to) {
  for (let i = 0; ; i++) {
    try {
      return await rename(from, to);
    } catch (err) {
      if (i >= 20 || !["EPERM", "EACCES", "EBUSY"].includes(err.code))
        throw err;
      await new Promise(r => setTimeout(r, 500));
    }
  }
}

async function publish() {
  const old = `${FINAL}.old`;
  // прерванная прошлая публикация: рабочая сборка осталась в .old
  if (!existsSync(FINAL) && existsSync(old)) await renameRetry(old, FINAL);
  await rm(old, { recursive: true, force: true });
  const had = existsSync(FINAL);
  if (had) await renameRetry(FINAL, old);
  try {
    await renameRetry(OUT, FINAL);
  } catch (err) {
    if (had) await renameRetry(old, FINAL);
    throw err;
  }
  await rm(old, { recursive: true, force: true });
}

// ---------- Шаги сборки ----------
const makeFolderIds = () => ({
  JournalEntry: mkId("folder:journal"),
  Scene: mkId("folder:scene"),
  Actor: mkId("folder:actor"),
  RollTable: mkId("folder:table"),
  Battle: mkId("folder:battle"),
  Macro: mkId("folder:macro"),
  MacroBattle: mkId("folder:macro:battle"),
  MacroTools: mkId("folder:macro:tools"),
  MacroLight: mkId("folder:macro:light"),
  ActorNamed: mkId("folder:actor:named"),
  ActorMonsters: mkId("folder:actor:monsters"),
  ActorSanta: mkId("folder:actor:santa")
});

async function prepareActors(manifest, folderIds) {
  const exports = await loadExports(ROOT);
  const { actors, artByActor } = buildActors({
    exports,
    manifest,
    moduleId: MODULE_ID,
    mkId,
    stats,
    folderId: folderIds.Actor,
    warn
  });
  configureBoss(actors, mkId);
  assignAbilityIcons(actors, MODULE_ID);
  for (const actor of actors)
    actor.flags[MODULE_ID] = { ...actor.flags[MODULE_ID], imported: true };
  return { actors, artByActor };
}

function assignFolders({ actors, entries, scenes, tables }, folderIds) {
  for (const a of actors)
    a.folder = /^Санта Клаус/.test(a.name)
      ? folderIds.ActorSanta
      : a.img.includes("/npc/bestiary/") ||
          a.name === "Угольный голем" ||
          /^(Рождественск(ий|ая) (гоблин|голем|эльф|нежить)$|Рождественский эльф «Сладкая Дама»$|Мехагном$|Распределитель$)/.test(
            a.name
          )
        ? folderIds.ActorMonsters
        : folderIds.ActorNamed;
  for (const e of entries) e.folder = folderIds.JournalEntry;
  for (const sc of scenes) sc.folder = folderIds.Scene;
  for (const t of tables) t.folder = folderIds.RollTable;
}

function buildFolders(folderIds) {
  const folders = [
    ["JournalEntry", TITLE],
    ["Scene", TITLE],
    ["Actor", TITLE],
    ["RollTable", TITLE]
  ].map(([type, name], i) => ({
    _id: folderIds[type],
    name,
    type,
    color: "#6b7fb0",
    sorting: "a",
    sort: (i + 1) * 100000,
    folder: null,
    description: "",
    flags: {},
    _stats: stats()
  }));
  const sub = (key, name, type, parent, sort, color = "#6b7fb0") =>
    folders.push({
      _id: folderIds[key],
      name,
      type,
      color,
      sorting: "a",
      sort,
      folder: parent,
      description: "",
      flags: {},
      _stats: stats()
    });
  sub("ActorMonsters", "Монстры", "Actor", folderIds.Actor, 100000);
  sub("ActorNamed", "Именные NPC", "Actor", folderIds.Actor, 200000);
  sub("ActorSanta", "Санта Клаус (фазы)", "Actor", folderIds.Actor, 300000);
  folders.push({
    _id: folderIds.Macro,
    name: TITLE,
    type: "Macro",
    color: "#6b7fb0",
    sorting: "a",
    sort: 500000,
    folder: null,
    description: "",
    flags: {},
    _stats: stats()
  });
  sub("MacroBattle", "Бой", "Macro", folderIds.Macro, 100000);
  sub("MacroTools", "Инструменты", "Macro", folderIds.Macro, 200000);
  sub("MacroLight", "Свет", "Macro", folderIds.Macro, 150000);
  folders.push({
    _id: folderIds.Battle,
    name: "Боевые карты комнат",
    type: "Scene",
    color: "#8a4a4a",
    sorting: "a",
    sort: 150000,
    folder: folderIds.Scene,
    description: "",
    flags: {},
    _stats: stats()
  });
  return folders;
}

async function buildMacros(folderIds) {
  const macro = (key, name, img, command, folder, sort, level = 0) => ({
    _id: mkId(`macro:${key}`),
    name,
    type: "script",
    author: null,
    img,
    scope: "global",
    command,
    folder,
    sort,
    ownership: { default: level },
    flags: { [MODULE_ID]: { key } },
    _stats: stats()
  });
  const call = fn => `game.modules.get("${MODULE_ID}")?.api?.${fn}?.();`;
  return [
    macro(
      "deploy",
      "Быстрая расстановка",
      "icons/svg/book.svg",
      call("deploy"),
      folderIds.MacroBattle,
      50000
    ),
    macro(
      "distributor",
      "Распределитель • управление",
      "icons/svg/target.svg",
      await readFile(path.join(ROOT, "macros", "telegraph-line.js"), "utf8"),
      folderIds.MacroBattle,
      300000
    ),
    macro(
      "clear",
      "Снять зоны Распределителя",
      "icons/svg/cancel.svg",
      await readFile(path.join(ROOT, "macros", "clear-templates.js"), "utf8"),
      folderIds.MacroBattle,
      400000
    ),
    macro(
      "encounter",
      "Создать столкновение",
      "icons/svg/sword.svg",
      call("encounter"),
      folderIds.MacroBattle,
      500000
    ),
    macro(
      "phase",
      "Следующая фаза Санты",
      "icons/svg/mystery-man.svg",
      call("nextPhase"),
      folderIds.MacroBattle,
      600000
    ),
    macro(
      "battle-start",
      "Бой в комнате",
      "icons/svg/sword.svg",
      call("startBattle"),
      folderIds.MacroBattle,
      100000
    ),
    macro(
      "battle-end",
      "Вернуться на палубу",
      "icons/svg/door-exit.svg",
      call("endBattle"),
      folderIds.MacroBattle,
      200000
    ),
    macro(
      "lighting-set",
      "Свет и зрение",
      "icons/svg/light.svg",
      call("setLighting"),
      folderIds.MacroLight,
      100000
    ),
    macro(
      "lighting-reset",
      "Сбросить свет",
      "icons/svg/light-off.svg",
      call("resetLighting"),
      folderIds.MacroLight,
      200000
    ),
    macro(
      "assign-npc-art",
      "Назначить арты НПС",
      "icons/svg/mystery-man.svg",
      await readFile(path.join(ROOT, "macros", "assign-npc-art.js"), "utf8"),
      folderIds.MacroTools,
      100000
    )
  ];
}

async function writeAdventurePack(adventure) {
  const packDir = path.join(OUT, "packs", "adventure");
  await mkdir(packDir, { recursive: true });
  const db = new ClassicLevel(packDir, {
    keyEncoding: "utf8",
    valueEncoding: "json"
  });
  await db.open();
  await db.put(`!adventures!${adventure._id}`, adventure);
  await db.close();
}

// Стили, инструкция и скрипты модуля.
async function copyModuleFiles() {
  await mkdir(path.join(OUT, "styles"), { recursive: true });
  await copyFile(
    path.join(ROOT, "styles", "bsk.css"),
    path.join(OUT, "styles", "bsk.css")
  );
  await copyFile(
    path.join(ROOT, "src", "INSTALL.md"),
    path.join(OUT, "README.md")
  );
  const scripts = await readdir(path.join(ROOT, "scripts"), {
    recursive: true
  });
  for (const file of scripts.filter(f => f.endsWith(".mjs"))) {
    const target = path.join(OUT, "scripts", file);
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(path.join(ROOT, "scripts", file), target);
  }
}

// Данные для scripts/ids.json, кроме стартовой сцены.
function buildIds({ adventureId, entries, scenes }) {
  const introEntry =
    entries.find(e => e._id === mkId("entry:01-vvedenie")) ?? entries[0];
  return {
    handFont: existsSync(path.join(ROOT, "landing", "fonts", "hand.ttf")),
    adventureId,
    sceneLower: scenes[1]._id,
    sceneUpper: scenes[0]._id,
    journalIntro: introEntry._id,
    journalIntroPage: introEntry.pages[0]._id,
    blurb: BLURB,
    facts: FACTS,
    credits: CREDITS,
    recommend: RECOMMEND,
    cover: `modules/${MODULE_ID}/assets/locations/${COVER}`
  };
}

// рукописный шрифт стартовой сцены кладётся в landing/fonts/hand.ttf; без него работает запасной системный
async function copyHandFont() {
  if (existsSync(path.join(ROOT, "landing", "fonts", "hand.ttf"))) {
    await mkdir(path.join(OUT, "assets", "fonts"), { recursive: true });
    await copyFile(
      path.join(ROOT, "landing", "fonts", "hand.ttf"),
      path.join(OUT, "assets", "fonts", "hand.ttf")
    );
    await copyFile(
      path.join(ROOT, "landing", "fonts", "LICENSE.txt"),
      path.join(OUT, "assets", "fonts", "LICENSE.txt")
    );
  }
}

async function writeManifests(ids, manifest) {
  await writeFile(
    path.join(OUT, "scripts", "ids.json"),
    JSON.stringify(ids, null, "\t") + "\n"
  );
  await writeFile(
    path.join(OUT, "assets", "npc", "manifest.json"),
    JSON.stringify(manifest, null, "\t") + "\n"
  );
  await writeFile(
    path.join(OUT, "module.json"),
    JSON.stringify(moduleJson(), null, "\t") + "\n"
  );
}

function report({ chapters, actors, scenes, imgs }) {
  const pages = chapters.reduce((s, c) => s + c.pages.length, 0);
  const rooms = chapters
    .flatMap(c => c.pages)
    .filter(p => p.room)
    .map(p => p.room);
  const tokenCount = scenes.reduce((s, x) => s + x.tokens.length, 0);
  console.log(
    `главы: ${chapters.length}, страниц: ${pages}, комнат: ${rooms.length}, актёров: ${actors.length}, токенов: ${tokenCount}, изображений: ${imgs}`
  );
  const missing = Object.keys(LOWER_PINS).filter(n => !rooms.includes(n));
  if (missing.length) console.log(`нет страниц комнат: ${missing.join(", ")}`);
  printWarnings();
}

async function main() {
  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });
  const chapters = await loadChapters(path.join(ROOT, "src", "journal"), warn);
  const { entries, entryOf } = buildJournals(chapters);
  entries.push(mapsEntry(chapters.length + 1, entryOf));
  const scenes = buildScenes(chapters, entryOf);
  const tables = [giftsTable()];

  // актёры, токены на сценах
  const manifest = await scanNpc();
  const folderIds = makeFolderIds();
  const { actors, artByActor } = await prepareActors(manifest, folderIds);
  prepareDecks(scenes, actors, artByActor, mkId);
  assignFolders({ actors, entries, scenes, tables }, folderIds);
  scenes.push(
    ...(await buildBattleScenes({
      OUT,
      mapSrc: path.join(ROOT, "files", "Карта", "Нижняя палуба.webp"),
      MODULE_ID,
      mkId,
      stats,
      actors,
      artByActor,
      entryOf,
      folderId: folderIds.Battle,
      warn
    }))
  );
  const deployment = deploymentPlan({
    scenes,
    entryOf,
    mkId,
    stats,
    folder: folderIds.JournalEntry,
    id: MODULE_ID
  });
  entries.push(deployment.journal);
  const folders = buildFolders(folderIds);
  const macros = await buildMacros(folderIds);

  const advId = mkId("adventure");
  const adventure = {
    _id: advId,
    name: TITLE,
    img: `modules/${MODULE_ID}/assets/locations/${COVER}`,
    caption: "Ваншот D&D 5e для 4 героев 7 уровня, 4–6 часов игры",
    description: DESCRIPTION_HTML,
    actors,
    combats: [],
    items: [],
    journal: entries,
    scenes,
    tables,
    macros,
    cards: [],
    playlists: buildPlaylists(),
    folders,
    sort: 0,
    flags: {},
    _stats: stats()
  };
  await writeAdventurePack(adventure);

  await copyModuleFiles();
  await writeFile(
    path.join(OUT, "scripts", "deployment.json"),
    JSON.stringify(deployment.data)
  );
  const ids = buildIds({ adventureId: advId, entries, scenes });
  const landing = await buildLandingPack({ OUT, MODULE_ID, mkId, stats, warn });
  Object.assign(ids, landing);
  await copyHandFont();
  const imgs = await copyAssets(manifest);
  await bakeTokens(manifest);
  await copyFile(
    path.join(ROOT, "src", "BESTIARY.md"),
    path.join(OUT, "assets", "BESTIARY.md")
  );
  await writeManifests(ids, manifest);
  await publish();
  await mkdir(path.dirname(ADVENTURE), { recursive: true });
  await writeFile(ADVENTURE, JSON.stringify(adventure, null, "\t") + "\n");

  report({ chapters, actors, scenes, imgs });
}
main().catch(e => {
  console.error(e);
  process.exit(1);
});
