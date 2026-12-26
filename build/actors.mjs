// Преобразование актёров и заклинаний, выгруженных из мира (Plutonium), в данные модуля:
// без привязки к Plutonium, с локальными артами, с заклинаниями-предметами, с расстановкой токенов.
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fixActor, ruText } from "./actor-fixes.mjs";
import { crew } from "./crew.mjs";
import { SPELLS, SPELL_RU, SPELL_TEXT_RU } from "./data/spells.mjs";
import { EXTRA, buildExtra } from "./statblocks.mjs";

export { SPELLS, SPELL_RU, ruText };

// Арты: категория + (для именных) часть имени файла.
const ART = [
  [/Санта.*(фаза 3|Сердце)/i, { cat: "important", file: "ice-heart" }],
  [/Рожочек/i, { cat: "important", file: "ice-cream-monster" }],
  [/Санта/i, { cat: "important", file: "santa-claus" }],
  [/Распределитель/i, { cat: "important", file: "huge-robot" }],
  [/голем/i, { cat: "golems", tokens: "snowmen" }],
  [/Мехагном/i, { cat: "mechagnomes" }],
  [/нежить/i, { cat: "undead" }],
  [/гоблин/i, { cat: "goblins" }],
  [/Сладкая Дама/i, { cat: "elves-candy" }],
  [/эльф/i, { cat: "elves" }]
];

const ICON_FIX = [
  [
    /sword-brandish|mailed-fist|pocket-bow/,
    "systems/dnd5e/icons/svg/items/weapon.svg"
  ],
  [/spell-book|fairy-wand/, "systems/dnd5e/icons/svg/items/spell.svg"]
];

// @variantrule[Name|XPHB]{метка} и подобные энричеры 5etools → обычный текст
function stripEnrichers(s, spellRu) {
  return s.replace(
    /@(variantrule|action|spell|creature|condition|skill|item|damage|sense|status)\[([^\]]*)\](?:\{([^}]*)\})?/g,
    (m, tag, body, label) => {
      if (label) return label;
      const name = body.split("|")[0];
      if (tag === "spell") return spellRu(name);
      return name;
    }
  );
}
function mapStrings(o, fn) {
  if (Array.isArray(o))
    return o.forEach((v, i) => {
      if (typeof v === "string") o[i] = fn(v);
      else mapStrings(v, fn);
    });
  if (o && typeof o === "object")
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === "string") o[k] = fn(v);
      else mapStrings(v, fn);
    }
}

export async function loadExports(root) {
  const read = async dir => {
    const out = [];
    for (const f of (await readdir(dir))
      .filter(x => x.endsWith(".json"))
      .sort())
      out.push(JSON.parse(await readFile(path.join(dir, f), "utf8")));
    return out;
  };
  // Действия логова Санты потеряны при выгрузке из Plutonium: берём их из legendaryGroup в monsters.json.
  const monsters = JSON.parse(
    await readFile(path.join(root, "src", "monsters.json"), "utf8")
  );
  const lairActions =
    (monsters.legendaryGroup ?? []).find(g => g.name === "Санта Клаус")
      ?.lairActions ?? [];
  return {
    actors: await read(path.join(root, "src", "actors-export")),
    spells: await read(path.join(root, "src", "spells-export")),
    srdSpells: await read(path.join(root, "src", "spells-srd")),
    lairActions
  };
}

// Цвет запечённой рамки круглого токена по категории (см. build/tokens.mjs).
export const RING_COLORS = {
  important: "#c9a24a",
  golems: "#8ab4d6",
  goblins: "#5f9a3f",
  mechagnomes: "#b0763a",
  undead: "#8d8fa3",
  snowmen: "#6fa8d6",
  elves: "#b84a4a",
  "elves-candy": "#d96ca0"
};

function artFor(name, manifest, base) {
  const rule = ART.find(([re]) => re.test(name))?.[1];
  if (!rule) return null;
  const list = manifest[rule.cat] ?? [];
  const portrait = rule.file ? list.find(p => p.includes(rule.file)) : list[0];
  if (!portrait) return null;
  const tokenDir = rule.file ? null : (rule.tokens ?? rule.cat);
  return {
    cat: rule.cat,
    portrait: `${base}/${portrait}`,
    tokenFile: rule.file
      ? `${base}/${portrait.replace("assets/npc/", "assets/tokens/")}`
      : null,
    tokenDir,
    pool: (manifest[rule.tokens ?? rule.cat] ?? []).map(p => `${base}/${p}`)
  };
}

// Расходует ли активность лимитированного заклинания его применение: только само сотворение, не последующие действия.
function isCast(spellName, act, count) {
  if (count < 2) return true;
  if (spellName === "Detect Thoughts") return act.name === "Sense Thoughts";
  return act.consumption?.spellSlot !== false && Boolean(act.activation?.type);
}

export function buildActors({
  exports,
  manifest,
  moduleId,
  mkId,
  stats,
  folderId,
  warn
}) {
  const base = `modules/${moduleId}`;
  const spellByName = new Map(exports.spells.map(s => [s.name, s]));
  const srdByName = new Map(exports.srdSpells.map(s => [s.name, s]));
  const out = [];
  const artByActor = new Map();
  for (const src of exports.actors) {
    const a = structuredClone(src);
    // ID экспорта хешируются с ID модуля: актёры не пересекаются с модулем 0.2.1, где эти ID использовались как есть.
    // Вложенные предметы остаются в пространстве своего актёра, сохраняя относительные UUID.
    a._id = mkId("actor:export:" + src._id);
    delete a._key;
    a.flags = {};
    a.ownership = { default: 0 };
    a.folder = folderId;
    a._stats = stats();
    const art = artFor(a.name, manifest, base);
    if (art) {
      a.img = art.portrait;
      a.prototypeToken.texture.src = art.tokenDir
        ? `${base}/assets/tokens/${art.tokenDir}/*.webp`
        : art.tokenFile;
      a.prototypeToken.randomImg = Boolean(art.tokenDir);
      a.prototypeToken.texture.scaleX = 1;
      a.prototypeToken.texture.scaleY = 1;
      a.prototypeToken.ring = {
        enabled: false,
        colors: { ring: null, background: null },
        effects: 1,
        subject: { scale: 1, texture: null }
      };
      artByActor.set(a.name, art);
    } else warn(`актёр «${a.name}»: нет правила арта`);

    if (a.name === "Рождественский голем")
      a.system.details.biography = {
        value:
          "<p>Один статблок на всех охранных снежных и ледяных големов (снеговики на картах, «почерневшие ледяные големы» в угольной). Внешний вид токена случайный: каждый раз выбирается один из снеговиков. Именные персонажи вынесены в отдельных актёров.</p>",
        public: ""
      };

    // предметы: убрать следы Plutonium
    for (const it of a.items) {
      it.flags = {};
      it._stats = stats();
      it.ownership = { default: 0 };
      for (const e of it.effects ?? []) e._stats = stats();
      for (const [re, to] of ICON_FIX) if (re.test(it.img ?? "")) it.img = to;
      if (/plutonium|cdn\.5e\.tools/.test(it.img ?? ""))
        it.img = "systems/dnd5e/icons/svg/items/feature.svg";
    }

    // «Врождённые заклинания» / «Использование заклинаний»: русский список
    const listings = a.items.filter(
      i =>
        i.type === "feat" &&
        /At will:|\/day/.test(i.system.description?.value ?? "")
    );
    for (const listing of listings) {
      let html = listing.system.description.value;
      html = html
        .replace(/At will:/g, "Неограниченно:")
        .replace(
          /(\d+)\/day each:/g,
          (_, n) =>
            `${n} ${n === "1" ? "раз" : n === "2" ? "раза" : "раза"} в день каждое:`
        )
        .replace(/(\d+)\/day:/g, (_, n) => `${n} в день:`);
      html = html.replace(
        /(<li[^>]*><p[^>]*>)([^<]*)(<\/p>)/g,
        (m, a1, text, a3) => {
          const [head, ...rest] = text.split(":");
          if (!rest.length) return m;
          const names = rest
            .join(":")
            .split(",")
            .map(n => {
              const k = n.trim().toLowerCase();
              return SPELL_TEXT_RU[k] ?? n.trim();
            });
          return `${a1}${head}: ${names.join(", ")}${a3}`;
        }
      );
      listing.system.description.value = html;
    }

    // заклинания-предметы
    let idx = 0;
    for (const group of SPELLS[a.name] ?? []) {
      for (const en of group.spells) {
        // «Сон» голема накладывается ячейкой 4-го круга: нужна редакция 2014 года с запасом хитов
        const upcastSleep = a.name === "Рождественский голем" && en === "Sleep";
        const spell = (upcastSleep ? srdByName : spellByName).get(en);
        if (!spell) {
          warn(`актёр «${a.name}»: заклинание ${en} не найдено в выгрузке`);
          continue;
        }
        const it = structuredClone(spell);
        delete it._key;
        it._id = mkId(`spell:${a._id}:${en}`);
        it.name = `${SPELL_RU[en] ?? en}`;
        it.flags = {};
        it.folder = null;
        it.ownership = { default: 0 };
        it._stats = stats();
        it.sort = 900000 + idx++ * 1000;
        // врождённые заклинания масштабируются от CR (у «atwill» уровень заговора брался бы из нулевого уровня заклинателя)
        it.system.method = "innate";
        it.system.prepared = 0;
        it.system.uses =
          group.uses === null
            ? { max: "", recovery: [], spent: 0 }
            : {
                max: String(group.uses),
                recovery: [{ period: "day", type: "recoverAll" }],
                spent: 0
              };
        const acts = Object.values(it.system.activities ?? {});
        for (const act of acts) {
          const cast = isCast(en, act, acts.length);
          act.consumption = act.consumption ?? {
            targets: [],
            scaling: { allowed: false, max: "" },
            spellSlot: false
          };
          act.consumption.spellSlot = false;
          act.consumption.targets =
            group.uses === null || !cast
              ? []
              : [{ type: "itemUses", target: "", value: "1", scaling: {} }];
        }
        for (const eff of it.effects ?? []) delete eff._key;
        if (en === "Dragon's Breath")
          for (const act of acts)
            for (const part of act.damage?.parts ?? []) part.types = ["cold"];
        // ссылки на платные компендиумы заменяются обычным текстом
        const unlink = t =>
          typeof t === "string"
            ? t.replace(
                /@UUID\[Compendium\.dnd-players-handbook[^\]]*\](?:\{([^}]*)\})?/g,
                (m, label) => label ?? ""
              )
            : t;
        if (it.system.description)
          it.system.description.value = unlink(it.system.description.value);
        for (const eff of it.effects ?? [])
          eff.description = unlink(eff.description);
        // 5к8 за 1-й круг и по 2к8 за каждый круг выше
        if (upcastSleep) {
          for (const act of Object.values(it.system.activities ?? {}))
            if (act.roll) act.roll.formula = "11d8";
          it.system.description.value = `<p><strong>Голем накладывает «Сон» ячейкой 4-го круга: бросайте 11к8.</strong></p>${it.system.description.value}`;
        }
        a.items.push(it);
      }
    }
    for (const it of a.items) {
      delete it._key;
      for (const e of it.effects ?? []) {
        delete e._key;
        e._stats = stats();
      }
    }
    for (const e of a.effects ?? []) delete e._key;
    fixActor(a, { lairActions: exports.lairActions, mkId, stats, warn });
    const spRu = n => {
      const k = n.trim().toLowerCase();
      return (
        SPELL_TEXT_RU[k] ??
        Object.entries(SPELL_RU).find(([e]) => e.toLowerCase() === k)?.[1] ??
        n
      );
    };
    mapStrings(a.items, v => stripEnrichers(v, spRu));
    mapStrings(
      a.items.filter(i => i.type !== "spell"),
      ruText
    );
    out.push(a);
  }
  // Именные персонажи по стандартным статблокам (см. statblocks.mjs).
  const template = exports.actors.find(x => x.name === "Рождественский голем");
  const tplAtk = template.items.find(i => i.name === "Кулак");
  const tplFeat = template.items.find(i => i.name.startsWith("Смерть"));
  for (let def of [...EXTRA, ...crew]) {
    let artPortrait = null;
    if (!def.pool && !def.art?.icon) {
      const cat = def.art.cat ?? "important";
      const list = manifest[cat] ?? [];
      artPortrait = def.art.file
        ? list.find(p => p.includes(def.art.file))
        : list[def.art.index ?? 0];
      if (!artPortrait && def.art.fallback)
        def = { ...def, art: { icon: true } };
      else if (!artPortrait) {
        warn(`«${def.name}»: нет арта`);
        continue;
      }
    }
    const extra = buildExtra({
      def,
      template,
      tplAtk,
      tplFeat,
      mkId,
      stats,
      folderId,
      base,
      manifest,
      artPortrait,
      srdByName,
      spellRu: SPELL_RU,
      warn
    });
    // шаблон взят из сырой выгрузки: убрать пути Plutonium и у клонов
    for (const it of extra.items) {
      for (const [re, to] of ICON_FIX) if (re.test(it.img ?? "")) it.img = to;
      if (/plutonium|cdn\.5e\.tools/.test(it.img ?? ""))
        it.img = "systems/dnd5e/icons/svg/items/weapon.svg";
    }
    out.push(extra);
  }
  return { actors: out, artByActor };
}
