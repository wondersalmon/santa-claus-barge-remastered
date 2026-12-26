import { bestiary } from "./bestiary.mjs";
// Дополнительные игровые профили. Упрощённые черты отмечены в биографиях.
const attack = (atk, n, d, type, reach = 5, ab = "str", extra = []) => ({
  atk,
  ab,
  reach,
  parts: [[n, d, type], ...extra],
  text: `Досягаемость ${reach} фт. ${n}к${d} + модификатор характеристики.`
});
const trait = (feat, text) => ({ feat, text, act: "utility" });
const save = (feat, text, ability, dc, parts = [], recharge, template) => ({
  feat,
  text,
  recharge,
  act: "save",
  save: { ability, dc, parts, template }
});
const multi = n => trait("Мультиатака", n);
const slam = (n, d, r) => attack("Удар", n, d, "bludgeoning", r);
const stone = {
  di: ["poison"],
  ci: ["poisoned", "exhaustion", "paralyzed", "petrified"],
  dr: ["bludgeoning", "piercing", "slashing"],
  drBypass: ["mgc"]
};
function profile(name, type, size, cr, ac, hp, abil, items, opts = {}) {
  return {
    name,
    type,
    size,
    cr,
    ac,
    hp,
    abil,
    items,
    align: "нейтральный",
    lang: "Общий",
    speed: { walk: 30 },
    art: { icon: true },
    bio: "Игровая адаптация для Баржи. Особенности и заклинания сокращены. См. описание комнаты.",
    ...opts
  };
}
export const crew = [
  profile(
    "Иуда",
    "humanoid",
    "sm",
    4,
    13,
    [45, "7d8 + 14"],
    [13, 12, 14, 16, 13, 11],
    [
      attack("Посох", 1, 6, "bludgeoning"),
      save(
        "Огненный шар",
        "Радиус 20 фт., избирательный взрыв инженера.",
        "dex",
        13,
        [[8, 6, "fire"]],
        null,
        { type: "sphere", size: 20 }
      ),
      trait(
        "Инженер",
        "Знает все механизмы Баржи. Может исключить союзников из области взрыва."
      )
    ],
    {
      art: { file: "goblin-mechanic" },
      skills: { arcana: 1, investigation: 1 },
      spellAbility: "int",
      senses: { darkvision: 60 }
    }
  ),
  profile(
    "Миссис Клаус",
    "humanoid",
    "med",
    8,
    16,
    [136, "16d8 + 64"],
    [12, 18, 18, 16, 14, 18],
    [
      multi("Две атаки клинком."),
      attack("Астральный клинок", 1, 8, "piercing", 5, "dex", [
        [4, 8, "radiant"]
      ]),
      trait(
        "Звёздный шаг",
        "Бонусным действием телепортируется в видимое свободное место в пределах 30 фт."
      ),
      trait(
        "Тревога",
        "Знает персонал, маршрут и коды доступа. При ней ключи от всех дверей."
      )
    ],
    {
      art: { file: "mrs-claus" },
      save: ["dex", "cha"],
      skills: { insight: 1, persuasion: 1 },
      senses: { darkvision: 60 }
    }
  ),
  profile(
    "Угольный голем",
    "elemental",
    "lg",
    5,
    17,
    [126, "12d10 + 60"],
    [20, 8, 20, 5, 10, 5],
    [
      multi("Два удара."),
      slam(2, 8, 10),
      trait(
        "Осада",
        "Двойной урон объектам. Поднимается из угля за раунд при угрозе."
      )
    ],
    {
      ...stone,
      art: { file: "golem-of-coal" },
      dv: ["thunder"],
      speed: { walk: 30, burrow: 30 },
      senses: { darkvision: 60, tremorsense: 60 }
    }
  ),
  ...bestiary
];
