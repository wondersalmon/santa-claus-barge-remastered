// Сборка дополнительных статблоков: именные персонажи, для которых автор указывает стандартный статблок.
const SKILL = {
  acrobatics: "acr",
  investigation: "inv",
  perception: "prc",
  stealth: "ste",
  deception: "dec",
  insight: "ins",
  persuasion: "per",
  arcana: "arc",
  athletics: "ath",
  intimidation: "itm",
  history: "his"
};
const WIDTH = { tiny: 1, sm: 1, med: 1, lg: 2, huge: 3 };
const WEAPON_ICON = "systems/dnd5e/icons/svg/items/weapon.svg";

export { EXTRA } from "./data/extra.mjs";

// Активность для черты: клон готовой активности-утилиты шаблона с нужным типом и параметрами.
export function makeActivity(
  tplUtil,
  id,
  {
    type = "utility",
    activation = "action",
    save = null,
    recharge = false
  } = {}
) {
  const act = structuredClone(tplUtil);
  act._id = id;
  act.type = type;
  act.name = "";
  act.activation = { type: activation, value: 1, override: false };
  act.consumption = {
    scaling: { allowed: false },
    spellSlot: false,
    targets: recharge
      ? [{ type: "itemUses", target: "", value: "1", scaling: {} }]
      : []
  };
  act.description = { value: "" };
  act.effects = [];
  act.range = { units: "self", override: false };
  act.uses = { spent: 0, recovery: [] };
  if (type === "save" && save) {
    delete act.roll;
    act.save = {
      ability: [save.ability],
      dc: { calculation: "", formula: String(save.dc) },
      bonus: "",
      visible: true
    };
    act.damage = {
      onSave: save.onSave ?? "half",
      parts: (save.parts ?? []).map(([number, denomination, kind]) => ({
        types: kind ? [kind] : [],
        number,
        denomination,
        bonus: "",
        scaling: { mode: "", number: 1 },
        custom: { enabled: false },
        modifiers: []
      }))
    };
    act.target = {
      template: {
        contiguous: false,
        units: "ft",
        stationary: false,
        ...(save.template
          ? { type: save.template.type, size: String(save.template.size) }
          : {})
      },
      affects: { choice: false },
      override: false,
      prompt: true
    };
  }
  return act;
}

const damagePart = ([number, denomination, kind]) => ({
  types: kind ? [kind] : [],
  number,
  denomination,
  bonus: "",
  scaling: { mode: "", number: 1 },
  custom: { enabled: false },
  modifiers: []
});

// Превращает готовую активность в спасбросок, сохраняя ID, активацию и расход. dc: число или "spellcasting".
export function toSave(
  act,
  { ability, dc, onSave = "none", parts = [], formula = null, template = null }
) {
  act.type = "save";
  delete act.roll;
  delete act.attack;
  act.save = {
    ability: [ability],
    dc:
      typeof dc === "number"
        ? { calculation: "", formula: String(dc) }
        : { calculation: dc, formula: "" },
    bonus: "",
    visible: true
  };
  const damage = parts.map(damagePart);
  if (formula)
    damage.push({
      ...damagePart([null, null, ""]),
      custom: { enabled: true, formula }
    });
  act.damage = { onSave, parts: damage };
  if (template)
    act.target = {
      template: {
        contiguous: false,
        units: "ft",
        stationary: false,
        type: template.type,
        size: String(template.size)
      },
      affects: { choice: false },
      override: false,
      prompt: true
    };
  return act;
}

// Ячейки и заклинания-предметы подготовленного заклинателя.
function addSpells(a, def, { srdByName, spellRu, mkId, stats, warn }) {
  const { level, slots, spells } = def.casting;
  a.system.attributes.spell = { ...a.system.attributes.spell, level };
  a.system.spells = { ...a.system.spells };
  for (let n = 1; n <= 9; n++)
    a.system.spells[`spell${n}`] = {
      value: slots[n - 1] ?? 0,
      override: slots[n - 1] ?? 0
    };
  spells.forEach((en, i) => {
    const src = srdByName.get(en);
    if (!src) {
      warn(`«${def.name}»: нет заклинания ${en} в src/spells-srd`);
      return;
    }
    const it = structuredClone(src);
    delete it._key;
    it._id = mkId(`spell:extra:${def.name}:${en}`);
    it.name = spellRu[en] ?? en;
    it.flags = {};
    it.folder = null;
    it.ownership = { default: 0 };
    it._stats = stats();
    it.sort = 900000 + i * 1000;
    it.system.method = "spell";
    it.system.prepared = 1;
    for (const e of it.effects ?? []) {
      delete e._key;
      e._stats = stats();
    }
    // проверка «Маскировки» (распознать обман) не тратит ячейку
    const acts = Object.values(it.system.activities ?? {});
    for (const act of acts)
      if (act.type === "check" && acts.length > 1)
        act.consumption.spellSlot = false;
    a.items.push(it);
  });
}

export function buildExtra({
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
  spellRu,
  warn
}) {
  const a = structuredClone(template);
  delete a._key;
  a._id = mkId(`extra:${def.name}`);
  a.name = def.name;
  a.flags = {};
  a._stats = stats();
  a.ownership = { default: 0 };
  a.folder = folderId;
  a.effects = [];
  const s = a.system;
  s.identifier = `npc-${a._id.toLowerCase()}`;
  ["str", "dex", "con", "int", "wis", "cha"].forEach((k, i) => {
    s.abilities[k].value = def.abil[i];
    s.abilities[k].proficient = def.save?.includes(k) ? 1 : 0;
  });
  s.attributes.hp = {
    value: def.hp[0],
    max: def.hp[0],
    temp: 0,
    tempmax: 0,
    formula: def.hp[1]
  };
  s.attributes.ac = { ...s.attributes.ac, calcs: ["natural"], flat: def.ac };
  s.attributes.movement = {
    ...s.attributes.movement,
    speeds: Object.fromEntries(
      Object.entries(def.speed).map(([k, v]) => [k, String(v)])
    ),
    hover: Boolean(def.hover)
  };
  s.attributes.senses = {
    ranges: {
      blindsight: def.senses?.blindsight ?? 0,
      darkvision: def.senses?.darkvision ?? 0,
      tremorsense: def.senses?.tremorsense ?? 0,
      truesight: 0
    },
    units: "ft",
    special: ""
  };
  if (def.blind)
    s.attributes.senses.special = "Слеп за пределами этого радиуса";
  if (def.spellAbility) s.attributes.spellcasting = def.spellAbility;
  for (const sk of Object.values(s.skills)) sk.value = 0;
  for (const [k, v] of Object.entries(def.skills ?? {}))
    if (s.skills[SKILL[k]]) s.skills[SKILL[k]].value = v;
  s.traits.size = def.size;
  s.traits.di = { value: def.di ?? [], custom: "", bypasses: [] };
  s.traits.dr = {
    value: def.dr ?? [],
    custom: "",
    bypasses: def.dr ? (def.drBypass ?? []) : []
  };
  s.traits.dv = { value: def.dv ?? [], custom: "", bypasses: [] };
  s.traits.ci = { value: def.ci ?? [], custom: "" };
  s.traits.languages = { value: [], custom: def.lang, communication: {} };
  s.details.cr = def.cr;
  s.details.type = { value: def.type, subtype: def.subtype ?? "" };
  s.details.alignment = def.align;
  s.details.biography = { value: `<p>${def.bio}</p>`, public: "" };
  s.details.source = {
    custom: "",
    book: def.book ?? "БСК",
    page: def.page ?? "",
    license: "",
    rules: "2014",
    revision: 1
  };
  a.prototypeToken.name = def.name;
  a.prototypeToken.width = a.prototypeToken.height = WIDTH[def.size] ?? 1;
  a.prototypeToken.sight = {
    ...(a.prototypeToken.sight ?? {}),
    visionMode: "basic",
    range: null
  };
  a.prototypeToken.ring = {
    enabled: false,
    colors: { ring: null, background: null },
    effects: 1,
    subject: { scale: 1, texture: null }
  };
  a.prototypeToken.texture.scaleX = a.prototypeToken.texture.scaleY = 1;

  if (def.art?.icon) {
    a.img = "icons/svg/mystery-man.svg";
    a.prototypeToken.texture.src = "icons/svg/mystery-man.svg";
    a.prototypeToken.randomImg = false;
  } else if (def.pool) {
    const list = manifest[def.pool] ?? [];
    a.img = `${base}/${list[0]}`;
    a.prototypeToken.texture.src = `${base}/assets/tokens/${def.pool}/*.webp`;
    a.prototypeToken.randomImg = true;
  } else {
    a.img = `${base}/${artPortrait}`;
    a.prototypeToken.texture.src = `${base}/${artPortrait.replace("assets/npc/", "assets/tokens/")}`;
    a.prototypeToken.randomImg = false;
  }

  const tplUtil = Object.values(
    template.items.find(i => i.name.startsWith("Мультиатака"))?.system
      .activities ?? {}
  )[0];
  a.items = def.items.map((it, n) => {
    const x = structuredClone(it.atk ? tplAtk : tplFeat);
    delete x._key;
    x._id = mkId(`extra:${def.name}:${it.atk ?? it.feat}`);
    x.name = it.atk ?? it.feat;
    x.flags = {};
    x._stats = stats();
    x.ownership = { default: 0 };
    x.effects = [];
    x.sort = (n + 1) * 100000;
    x.system.identifier = `item-${n + 1}`;
    x.system.source = { ...s.details.source };
    x.system.description = { value: `<p>${it.text}</p>`, chat: "" };
    if (it.atk) {
      x.img = WEAPON_ICON;
      if (it.ranged)
        x.system.range = {
          value: it.ranged[0],
          long: it.ranged[1],
          reach: null,
          units: "ft"
        };
      else if (it.thrown) {
        x.system.range = {
          value: it.thrown[0],
          long: it.thrown[1],
          reach: it.reach,
          units: "ft"
        };
        x.system.properties = ["fin", "thr"];
      } else
        x.system.range = {
          value: null,
          long: null,
          reach: it.reach,
          units: "ft"
        };
      for (const act of Object.values(x.system.activities)) {
        if (act.type === "attack") {
          act.attack.ability = it.ab;
          act.attack.type = {
            value: it.ranged ? "ranged" : "melee",
            classification: ""
          };
          act.description = { value: `<p>${it.text}</p>` };
          const parts = act.damage.parts;
          const mk = ([num, den, type], i) => ({
            ...structuredClone(parts[0]),
            types: [type],
            number: num,
            denomination: den,
            bonus: i === 0 ? "@mod" : ""
          });
          act.damage.parts = it.parts.map(mk);
        }
      }
    } else {
      x.system.activities = {};
      if (def.book) {
        x.system.uses = { max: "", spent: 0, recovery: [] };
        x.img = it.save ? "icons/svg/daze.svg" : "icons/svg/book.svg";
      }
      if (it.recharge)
        x.system.uses = {
          max: "1",
          spent: 0,
          recovery: [
            {
              period: "recharge",
              type: "recoverAll",
              formula: String(it.recharge)
            }
          ]
        };
      if (it.rest)
        x.system.uses = {
          max: "1",
          spent: 0,
          recovery: [{ period: "sr", type: "recoverAll" }]
        };
      if (it.act && tplUtil) {
        const id = "dnd5eactivity000";
        x.system.activities[id] = makeActivity(tplUtil, id, {
          type: it.act,
          activation: it.activation ?? "action",
          save: it.save,
          recharge: Boolean(it.recharge || it.rest)
        });
        const act = x.system.activities[id];
        if (it.range)
          act.range = { units: "ft", value: String(it.range), override: true };
        if (it.save?.template?.width)
          act.target.template.width = String(it.save.template.width);
        if (it.save?.parts?.[0]?.[3])
          act.damage.parts[0].bonus = it.save.parts[0][3];
        if (it.save && !it.save.template)
          act.target.affects = { type: "creature", count: "1", choice: false };
        if (it.save) act.target.override = true;
      }
    }
    return x;
  });
  if (def.innate) addInnate(a, def, { srdByName, mkId, stats, tplUtil });
  if (def.casting) addSpells(a, def, { srdByName, spellRu, mkId, stats, warn });
  return a;
}

// Врождённые заклинания тратят собственные заряды, а не ячейки.
function addInnate(a, def, { srdByName, mkId, stats, tplUtil }) {
  const descriptions = {
    Blur: [
      "Размытый образ",
      "До минуты при концентрации атаки по заклинателю получают помеху. Существа, которые не полагаются на зрение или видят сквозь иллюзии, игнорируют её."
    ],
    Entangle: [
      "Опутывание",
      "Концентрация до минуты. Квадрат 20 фт. в пределах 90 фт. зарастает и становится труднопроходимым. При появлении растений существа в области совершают спасбросок Силы Сл 13. Провал опутывает до конца заклинания. Действием можно освободиться проверкой Силы Сл 13."
    ],
    "Disguise Self": [
      "Маскировка",
      "На час или до отмены действием изменяет вид тела, одежды и снаряжения, сохраняя расположение конечностей. Рост можно изменить на 1 фут. Прикосновение раскрывает обман. Для распознавания действием нужна проверка Расследования Сл 13."
    ],
    Invisibility: [
      "Невидимость",
      "Только на себя. До часа при концентрации барлгура и всё, что она несёт, невидимы. Атака или применение заклинания снимают невидимость."
    ],
    "Phantasmal Force": [
      "Воображаемая сила",
      "Концентрация до минуты. Одна видимая цель в пределах 60 фт., кроме нежити и конструктов. При провале спасброска Интеллекта Сл 13 только цель воспринимает вымышленное явление размером до куба 10 фт. со звуками, температурой и другими ощущениями. Цель верит в иллюзию и объясняет любые несоответствия. Действием может исследовать её проверкой Расследования Сл 13, успех завершает заклинание. Раз за ход заклинателя опасная иллюзия может нанести 1к6 психического урона цели внутри или в 5 фт. от неё. Цель воспринимает урон как соответствующий иллюзии."
    ]
  };
  for (const [en, count] of Object.entries(def.innate)) {
    const force = en === "Phantasmal Force";
    const it = structuredClone(srdByName.get(force ? "Blur" : en));
    delete it._key;
    it._id = mkId("innate:" + a.name + ":" + en);
    it._stats = stats();
    it.flags = {};
    it.folder = null;
    it.sort = (a.items.length + 1) * 100000;
    const [name, text] = descriptions[en],
      s = it.system;
    it.name = name;
    s.description = { value: "<p>" + text + "</p>", chat: "" };
    s.method = "innate";
    s.prepared = 1;
    s.ability = def.spellAbility;
    s.properties = s.properties.filter(p => p !== "material");
    s.materials = { value: "", consumed: false, cost: 0, supply: 0 };
    s.uses = {
      max: String(count),
      spent: 0,
      recovery: [{ period: "day", type: "recoverAll" }]
    };
    if (en === "Invisibility") {
      s.range = { units: "self" };
      s.target.affects = { type: "self" };
    }
    if (force) {
      s.identifier = "phantasmal-force";
      s.source = {
        custom: "Пересказ для модуля",
        book: "",
        page: "",
        license: "",
        rules: "2014",
        revision: 1
      };
      it.img = "icons/svg/eye.svg";
      it.effects = [];
      s.properties = ["vocal", "somatic", "concentration"];
      s.range = { units: "ft", value: "60" };
      s.target.affects = { type: "creature", count: "1" };
      const id = mkId("phantasm-save"),
        damageId = mkId("phantasm-damage");
      const cast = makeActivity(tplUtil, id, {
        type: "save",
        save: { ability: "int", dc: 13, onSave: "none" }
      });
      cast.name = "Создать иллюзию";
      cast.target.affects = s.target.affects;
      const hit = makeActivity(tplUtil, damageId, { activation: "special" });
      hit.name = "Урон иллюзии";
      hit.type = "damage";
      delete hit.roll;
      hit.damage = {
        parts: [damagePart([1, 6, "psychic"])],
        critical: { allow: false }
      };
      s.activities = { [id]: cast, [damageId]: hit };
    }
    for (const e of it.effects ?? []) {
      delete e._key;
      e.name = name;
      e._stats = stats();
      e.origin = null;
    }
    for (const act of Object.values(s.activities)) {
      act.consumption.spellSlot = false;
      act.consumption.targets = ["utility", "save"].includes(act.type)
        ? [{ type: "itemUses", target: "", value: "1", scaling: {} }]
        : [];
    }
    a.items.push(it);
  }
}
