// Таблица подарков.
import { mkId, stats } from "./common.mjs";

const GIFTS = [
  "Безделушка",
  "Печеньки в виде человечков",
  "Платьице",
  "Кораблик в бутылке",
  "Армия деревянных солдатиков",
  "Гоночный автомобиль на радиоуправлении",
  "Шапка-ушанка",
  "Груда конфет",
  "Запасной глаз",
  "Переверткань",
  "Костюм пирата",
  "Подзорная труба",
  "Пирожные с малиной",
  "Сфера времени",
  "Говорящая кукла",
  "Набор для выжигания",
  "Ковбойские сапоги и шляпа",
  "Фруктовая корзина",
  "Кость шарлатана",
  "Необычный маг. предмет"
];
export const giftsTable = () => ({
  _id: mkId("table:gifts"),
  name: "Список подарков",
  description:
    "<p>Подарки, лежащие в подарочных коробках на Барже и в мастерских.</p>",
  formula: "1d20",
  replacement: true,
  displayRoll: true,
  results: GIFTS.map((name, i) => ({
    _id: mkId(`table:gifts:${i}`),
    type: "text",
    name,
    description: "",
    img: null,
    weight: 1,
    range: [i + 1, i + 1],
    drawn: false,
    flags: {},
    _stats: stats()
  })),
  folder: null,
  sort: 0,
  ownership: { default: 0 },
  flags: {},
  _stats: stats()
});
