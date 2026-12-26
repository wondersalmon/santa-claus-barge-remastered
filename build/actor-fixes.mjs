// Правки выгруженных актёров: перевод остатков английского, КД, бонусы, легендарные действия и логово.
import { makeActivity, toSave } from "./statblocks.mjs";

// Остатки английского в описаниях действий (формат 5etools) -> русский.
const DMG_RU = {
  cold: "холодом",
  fire: "огнём",
  poison: "ядом",
  necrotic: "некротической энергией",
  lightning: "электричеством",
  thunder: "звуком",
  radiant: "излучением",
  force: "силой",
  psychic: "психической энергией",
  acid: "кислотой"
};
export function ruText(s) {
  return s
    .replace(/Melee Weapon Attack:/g, "Рукопашная атака оружием:")
    .replace(/Ranged Weapon Attack:/g, "Дальнобойная атака оружием:")
    .replace(/Melee Spell Attack:/g, "Рукопашная атака заклинанием:")
    .replace(/Ranged Spell Attack:/g, "Дальнобойная атака заклинанием:")
    .replace(
      / to hit, reach (\d+) ft\., one target\./g,
      " к попаданию, досягаемость $1 фт., одна цель."
    )
    .replace(
      / to hit, range (\d+)(?:\/(\d+))? ft\., one target\./g,
      (m, a, b) =>
        ` к попаданию, дистанция ${a}${b ? `/${b}` : ""} фт., одна цель.`
    )
    .replace(/\bHit:/g, "Попадание:")
    .replace(
      / (cold|fire|poison|necrotic|lightning|thunder|radiant|force|psychic|acid) damage\b/g,
      (m, t) => ` урона ${DMG_RU[t]}`
    )
    .replace(/(\)|\]\]) damage plus/g, "$1 урона плюс")
    .replace(/(\)|\]\]) damage\b/g, "$1 урона")
    .replace(
      /\s*\((?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throw\)/g,
      ""
    )
    .replace(/со сл\. DC (\d+)\s*(,?)/g, "со сл. $1$2")
    .replace(
      /(со сл\. )?DC <span class="ve-rd__dc">(\d+)<\/span>/g,
      (m, lead, dc) => `${lead ?? "сл. "}${dc}`
    )
    .replace(/\bDC (\d+)/g, "сл. $1")
    .replace(/ \((?:Hide|Disengage|dragon's breath)\)/g, "")
    .replace(/характеристиками quickling/g, "характеристиками квиклинга");
}
// Стоимость легендарного действия из названия: «(2 легендарных действия)», «(3 действия)».
const LEGENDARY_COST = /\((\d+) (?:легендарных )?действи/;
// Бонус атаки по правилам dnd5e: модификатор + бонус мастерства по CR.
function expectedAttack(a, ability) {
  const prof = Math.floor((Math.max(a.system.details.cr ?? 0, 1) - 1) / 4) + 2;
  return (
    Math.floor(((a.system.abilities[ability]?.value ?? 10) - 10) / 2) + prof
  );
}

// Спасброски и лимиты, которые в выгрузке остались только текстом: [актёр, начало названия умения, правка].
// uses: число в день; recharge: порог перезарядки; save: параметры toSave.
const ITEM_FIXES = [
  [
    /гоблин/,
    "Бомба",
    {
      uses: 2,
      save: {
        ability: "dex",
        dc: 13,
        parts: [[6, 6, "fire"]],
        template: { type: "sphere", size: 10 }
      }
    }
  ],
  [/Сладкая Дама/, "Сахарная пудра в глаза", { recharge: 5 }],
  [/Сладкая Дама/, "Призыв малыша чупа-чупса", { uses: 3 }],
  // урон: 1к10 за каждые 10 хитов, оставшихся у голема
  [
    /голем/,
    "Самоубийство",
    {
      once: true,
      save: {
        ability: "str",
        dc: 13,
        onSave: "half",
        formula: "(floor(@attributes.hp.value / 10))d10"
      }
    }
  ],
  [
    /фаза 1/,
    "Постой, отдохни!",
    { save: { ability: "con", dc: 18, parts: [[4, 10, "cold"]] } }
  ],
  // сложность в тексте автора не указана: берётся сложность заклинаний этой фазы
  [
    /фаза 3/,
    "Дыхание холода",
    {
      save: {
        ability: "con",
        dc: "spellcasting",
        parts: [[3, 8, "cold"]],
        template: { type: "cone", size: 20 }
      }
    }
  ],
  // add: отдельная кнопка спасброска рядом с атакой или у черты без кнопок
  [/Мехагном/, "Усыплялка", { add: true, save: { ability: "int", dc: 10 } }],
  [/эльф$/, "Электрошокер", { add: true, save: { ability: "con", dc: 10 } }],
  [/голем/, "Смерть", { add: true, save: { ability: "dex", dc: 10 } }],
  // «Приказ» мехагнома: сложность из текста автора, а не от характеристики
  [/Мехагном/, "Приказ", { dc: 11 }],
  // области атак Распределителя
  [
    /Распределитель/,
    "Линия",
    { template: { type: "line", size: 30, width: 5 } }
  ],
  [/Распределитель/, "Конус", { template: { type: "cone", size: 40 } }],
  [/Распределитель/, "Круг", { template: { type: "sphere", size: 20 } }],
  [
    /фаза 1/,
    "Вкусный рожок",
    { uses: 3, once: true, heal: { number: 2, denomination: 10, bonus: "2" } }
  ],
  [
    /Распределитель/,
    "Квадрат",
    { save: { ability: "int", dc: 17, template: { type: "square", size: 15 } } }
  ],
  [/фаза 2/, "На подарок!", { save: { ability: "wis", dc: 18 } }],
  [/фаза 2/, "Сядь на коленки", { save: { ability: "str", dc: 18 } }],
  [/фаза 3/, "Истинное Рождество!", { save: { ability: "cha", dc: 21 } }]
];

function fixItems(a, warn) {
  for (const [actorRe, prefix, fix] of ITEM_FIXES) {
    if (!actorRe.test(a.name)) continue;
    const item = a.items.find(i => i.name.startsWith(prefix));
    const acts = Object.values(item?.system.activities ?? {});
    if (item && fix.add) {
      const tpl =
        acts[0] ??
        a.items.flatMap(i => Object.values(i.system.activities ?? {}))[0];
      const act = makeActivity(tpl, "bskSaveActivity0", {
        activation: "special"
      });
      item.system.activities = {
        ...item.system.activities,
        [act._id]: toSave(act, fix.save)
      };
      continue;
    }
    if (!acts.length) {
      warn(`«${a.name}»: умение «${prefix}» не найдено, правка не применена`);
      continue;
    }
    // первое умение с этим названием: одноимённое легендарное действие («Линия») не трогаем
    if (fix.dc)
      for (const act of acts)
        if (act.save)
          act.save.dc = { calculation: "", formula: String(fix.dc) };
    if (fix.template)
      acts[0].target = {
        ...acts[0].target,
        override: false,
        prompt: true,
        template: {
          contiguous: false,
          units: "ft",
          type: fix.template.type,
          size: String(fix.template.size),
          ...(fix.template.width ? { width: String(fix.template.width) } : {})
        }
      };
    if (fix.heal) {
      acts[0].type = "heal";
      delete acts[0].roll;
      acts[0].healing = {
        ...fix.heal,
        types: ["healing"],
        custom: { enabled: false },
        scaling: { mode: "", number: 1 }
      };
    }
    // у атаки с отдельной активностью урона спасбросок заменяет урон, а расход остаётся на атаке
    if (fix.save)
      toSave(
        acts.find(x => x.type !== "attack"),
        fix.save
      );
    const max = fix.uses ?? (fix.recharge || fix.once ? 1 : null);
    if (!max) continue;
    const recovery = fix.recharge
      ? [
          {
            period: "recharge",
            type: "recoverAll",
            formula: String(fix.recharge)
          }
        ]
      : fix.once
        ? []
        : [{ period: "day", type: "recoverAll" }];
    item.system.uses = { max: String(max), spent: 0, recovery };
    const first = acts[0];
    first.consumption = {
      ...first.consumption,
      targets: [
        ...(first.consumption?.targets ?? []),
        { type: "itemUses", target: "", value: "1", scaling: {} }
      ]
    };
  }
}

function translateDetails(a) {
  const d = a.system.details;
  if (d.alignment === "Unaligned") d.alignment = "без мировоззрения";
  if (d.alignment === "Chaotic Good") d.alignment = "хаотично-добрый";
  const lang = a.system.traits.languages;
  if (lang.custom === "understands Common but can't speak")
    lang.custom = "понимает Общий, но не говорит";
}

function fixArmorClass(a, warn) {
  // КД из книги уже включает заклинания («маг. доспех», «магдоспех + щит веры + ускорение»). Plutonium зашил их
  // в формулу (+3, +7), и эффекты заклинаний ложились сверху (Санта 21). Основа без брони 10 + Лов, остальное
  // дают эффекты заклинаний: магический доспех 13 + Лов, щит веры +2, ускорение +2 и удвоение скорости.
  const AC_FROM_SPELLS = {
    "Рождественский гоблин": 12,
    "Рождественский эльф «Сладкая Дама»": 13,
    "Санта Клаус, фаза 1 (Рожочек)": 12
  };
  if (a.name in AC_FROM_SPELLS) {
    a.system.attributes.ac = {
      ...a.system.attributes.ac,
      calcs: ["unarmored", "armored"],
      flat: 0,
      formulas: [],
      override: null
    };
    const base = 10 + Math.floor((a.system.abilities.dex.value - 10) / 2);
    if (base !== AC_FROM_SPELLS[a.name])
      warn(
        `«${a.name}»: КД без заклинаний ${base}, ожидалось ${AC_FROM_SPELLS[a.name]}`
      );
  }
  // Книжные 19 у Санты получаются только с двумя концентрациями сразу (щит веры и ускорение).
  if (a.name === "Санта Клаус, фаза 1 (Рожочек)") {
    a.system.attributes.concentration = {
      ...a.system.attributes.concentration,
      limit: 2
    };
    a.system.details.biography = {
      value:
        "<p><strong>КД 12 без заклинаний.</strong> Книжные 19 складываются из заклинаний: магический доспех (15), щит веры (+2) и ускорение (+2, скорость 80 фт.). Наложите их перед боем или в бою. Санта держит две концентрации одновременно, как и подразумевает статблок автора.</p>",
      public: ""
    };
  }
  // Фаза 2: «тяжёлая мантия Деда Мороза: 14 + Лов (макс. 2)» как подписанная формула вместо безымянного «+4».
  if (a.name === "Санта Клаус, фаза 2 (Дед)") {
    a.system.attributes.ac = {
      ...a.system.attributes.ac,
      calcs: [],
      flat: 0,
      override: null,
      formulas: [
        {
          formula: "14 + min(@abilities.dex.mod, 2)",
          label: "Тяжёлая мантия Деда Мороза",
          armored: null,
          shielded: null
        }
      ]
    };
  }
}

// Лишняя единица в бонусах «Сахарной пудры» и навыков.
function fixExtraBonuses(a) {
  // «Сахарная пудра»: по формуле системы выходит на 1 выше авторских +5.
  if (/Сладкая Дама/.test(a.name)) {
    for (const act of Object.values(
      a.items.find(i => i.name.startsWith("Сахарная пудра"))?.system
        .activities ?? {}
    ))
      if (act.type === "attack") act.attack.bonus = "-1";
  }

  // Тот же остаток прежнего CR у навыков: roll.bonus "1" завышал их на 1 против PDF.
  if (/Сладкая Дама|Санта Клаус/.test(a.name)) {
    for (const skill of Object.values(a.system.skills ?? {}))
      if (skill.roll?.bonus === "1") skill.roll.bonus = "";
  }
}

function fixDistributorResistance(a) {
  // Физический немагический урон вместо английской приписки, которую система не применяет.
  if (a.name === "Распределитель") {
    const dr = a.system.traits.dr;
    dr.value = [
      ...new Set([...dr.value, "bludgeoning", "piercing", "slashing"])
    ];
    dr.bypasses = ["mgc"];
    // bypasses система применяет только к физическому урону, остальное ведущий делит вручную.
    dr.custom =
      "Прочий немагический урон (огонь, холод и т. п.): уменьшите вдвое вручную";
  }
}

function fixWeaponAttacks(a, warn) {
  // Атаки Сладкой Дамы и Санты: Plutonium оставил attack.bonus "1" от прежнего CR, итог был на +1 выше текста автора.
  if (/Сладкая Дама|Санта Клаус/.test(a.name)) {
    for (const it of a.items) {
      if (it.type !== "weapon") continue;
      for (const act of Object.values(it.system.activities ?? {})) {
        if (act.type !== "attack") continue;
        if (act.attack.bonus === "1") act.attack.bonus = "";
        const text = /1d20\+(\d+)/.exec(it.system.description?.value ?? "");
        const got =
          expectedAttack(a, act.attack.ability) + Number(act.attack.bonus || 0);
        if (text && Number(text[1]) !== got)
          warn(
            `«${a.name}»: «${it.name}» бросает +${got}, в тексте автора +${text[1]}`
          );
      }
    }
  }
}

function fixLegendary(a) {
  // Легендарное сопротивление: максимум в поле актёра и идентификатор, который ищет система.
  const legres = a.items.find(i =>
    /^Легендарное сопротивление \((\d+)\/день\)/.test(i.name)
  );
  if (legres && !a.system.resources.legres.max) {
    a.system.resources.legres.max = Number(/\((\d+)\//.exec(legres.name)[1]);
    legres.system.identifier = "legendary-resistance";
  }

  // Стоимость легендарных действий: «(2 легендарных действия)» -> activation.value, без жёсткой траты 1 в consumption.
  for (const it of a.items) {
    const cost = Number(LEGENDARY_COST.exec(it.name)?.[1]);
    if (!cost) continue;
    for (const act of Object.values(it.system.activities ?? {})) {
      if (act.activation?.type !== "legendary") continue;
      act.activation.value = cost;
      act.consumption.targets = (act.consumption.targets ?? []).filter(
        t => !(t.type === "attribute" && /^resources\.legact/.test(t.target))
      );
      act.consumption.targets.push({
        type: "attribute",
        target: "resources.legact.value",
        value: String(cost),
        scaling: {}
      });
    }
  }
}

function addLairActions(a, { lairActions, mkId, stats, warn }) {
  // Действия логова Санты (при импорте потеряны).
  if (/^Санта Клаус/.test(a.name) && lairActions?.length) {
    const tplFeat = a.items.find(
      i => i.type === "feat" && i.name === "Слабость"
    );
    const tplUtil = Object.values(
      a.items.find(i => i.name === "Мультиатака")?.system.activities ?? {}
    )[0];
    if (!tplFeat || !tplUtil) {
      warn(`«${a.name}»: нет шаблона для действий логова`);
      return;
    }
    const clean = t =>
      ruText(
        t
          .replace(/\{@b ([^}]+)\}/g, "$1")
          .replace(/\{@dc (\d+)\}/g, "$1")
          .replace(/\{@damage 1d6\}/g, "1к6")
          .replace(
            /спасбросок \(Dexterity saving throw\)/g,
            "спасбросок Ловкости"
          )
      );
    const intro = clean(lairActions.find(x => typeof x === "string"));
    const list = (lairActions.find(x => x && x.type === "list")?.items ?? [])
      .map(clean)
      .map(t => {
        const m = /^(.+?!|.+?\?)\s+(.*)$/.exec(t);
        return { name: m[1], text: m[2] };
      });
    const mkFeat = (name, text, n) => {
      const x = structuredClone(tplFeat);
      x._id = mkId(`lair:${a._id}:${name}`);
      x.name = name;
      x.flags = {};
      x._stats = stats();
      x.sort = 800000 + n * 1000;
      x.effects = [];
      x.system.identifier = `lair-${n}`;
      x.system.uses = { max: "", spent: 0, recovery: [] };
      x.system.description = { value: text, chat: "" };
      x.system.activities = {};
      return x;
    };
    const header = mkFeat(
      "Действия логова",
      `<p>${intro}</p><ul>${list.map(l => `<li><p>${l.name}</p></li>`).join("")}</ul>`,
      0
    );
    const feats = list.map((l, i) => {
      const x = mkFeat(l.name, `<p>${l.text}</p>`, i + 1);
      const save = /спасбросок/.test(l.text)
        ? {
            ability: "dex",
            dc: Number(/сл\. (\d+)/.exec(l.text)?.[1]),
            onSave: "half",
            parts: [[1, 6, ""]]
          }
        : null;
      x.system.activities["dnd5eactivity000"] = makeActivity(
        tplUtil,
        "dnd5eactivity000",
        { type: save ? "save" : "utility", activation: "lair", save }
      );
      // Урон зависит от пройденного пути: система спросит число отрезков по 10 футов и бросит столько же к6.
      if (save && /За каждые 10 футов/.test(l.text)) {
        const act = x.system.activities["dnd5eactivity000"];
        act.consumption.scaling = { allowed: true, max: "" };
        act.damage.parts[0].scaling = { mode: "whole", number: 1 };
        x.system.description.value +=
          "<p><em>Для ведущего:</em> при использовании укажите в поле масштаба, сколько полных отрезков по 10 футов пролетело существо. Модуль бросит столько же к6. Если отрезков нет, урон не бросайте.</p>";
      }
      return x;
    });
    a.items.push(header, ...feats);
    a.system.resources.lair = { value: true, initiative: 20, inside: false };
  }
}

// Правки выгруженного актёра: русификация, бонусы атак, легендарные ресурсы, действия логова.
export function fixActor(a, { lairActions, mkId, stats, warn }) {
  translateDetails(a);
  fixItems(a, warn);
  fixArmorClass(a, warn);
  fixExtraBonuses(a);
  fixDistributorResistance(a);
  fixWeaponAttacks(a, warn);
  fixLegendary(a);
  addLairActions(a, { lairActions, mkId, stats, warn });
}
