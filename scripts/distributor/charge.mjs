// Зарядка зон, бюджет мультиатаки, задача квадрата и легендарные действия.
import { animate } from "../animation.mjs";
import { MODULE_ID, isBattleGM } from "../shared.mjs";
import {
  alive,
  battle,
  center,
  names,
  own,
  say,
  waiting,
  warn,
  zone
} from "./common.mjs";
import { cost, distance, shapeData } from "./shapes.mjs";

const sizes = { line: 30, cone: 40, circle: 20, square: 15 };
const colors = {
  line: "#e44139",
  cone: "#ff9500",
  circle: "#916bff",
  square: "#21cdda"
};
// Общий расчёт бюджета для меню и зарядки.
export function budget(t, combat = battle(t)) {
  const used = own(t)
    .filter(waiting)
    .map(zone)
    .filter(z => !z.extra)
    .reduce((v, z) => v + cost(z.shape), 0);
  const bonus = t.getFlag(MODULE_ID, "bonus");
  const extra =
    bonus &&
    (!combat || (bonus.combat === combat.id && combat.round === bonus.round))
      ? 2
      : 0;
  return { used, extra, limit: 4 + extra, left: 4 + extra - used };
}
export async function charge(t, shape, extra = false) {
  const combat = battle(t);
  if (!extra && cost(shape) > budget(t, combat).left)
    return warn("Лимит мультиатаки исчерпан.");
  const n = sizes[shape];
  const unit = t.parent.grid.size / t.parent.grid.distance;
  const data = {
    name: names[shape] + " • Зарядка",
    color: colors[shape],
    shapes: [shapeData(shape, n, unit)],
    levels: [canvas.level?.id ?? t.level?.id ?? t.parent.initialLevel],
    visibility: CONST.REGION_VISIBILITY.ALWAYS,
    highlightMode: "coverage",
    displayMeasurements: true,
    flags: {
      [MODULE_ID]: {
        zone: {
          owner: t.id,
          shape,
          extra,
          combat: combat?.id ?? null,
          round: combat?.round ?? 0,
          turn: combat?.turn ?? -1,
          active: false
        }
      }
    }
  };
  const preview = await canvas.regions.placeRegion(data, { create: false });
  if (!preview || canvas.scene?.id !== t.parent.id || !isBattleGM()) return;
  // Пока ведущий выбирал место, ход или зоны могли измениться.
  if (!alive(t))
    return warn("Распределитель недоступен. Откройте меню заново.");
  const fresh = battle(t);
  if (!extra && cost(shape) > budget(t, fresh).left)
    return warn("Лимит мультиатаки исчерпан.");
  Object.assign(data.flags[MODULE_ID].zone, {
    combat: fresh?.id ?? null,
    round: fresh?.round ?? 0,
    turn: fresh?.turn ?? -1
  });
  const shapes = preview.toObject().shapes;
  const point = shapes[0];
  const ranged = shape === "circle" || shape === "square";
  // Foundry прилипает к точкам через полклетки, а токен может стоять со сдвигом от сетки:
  // начало линии или конуса в пределах полклетки от токена переносится на его границу.
  if (!ranged) {
    const c = center(t),
      hw = (t.width * t.parent.grid.size) / 2,
      hh = (t.height * t.parent.grid.size) / 2;
    const x = Math.min(c.x + hw, Math.max(c.x - hw, point.x)),
      y = Math.min(c.y + hh, Math.max(c.y - hh, point.y));
    if (Math.hypot(point.x - x, point.y - y) <= t.parent.grid.size / 2 + 0.5)
      Object.assign(point, { x, y });
  }
  const origin =
    shape === "square"
      ? { x: point.x + point.width / 2, y: point.y + point.height / 2 }
      : point;
  if (distance(t, origin) > (ranged ? 60 : 0) + 0.05)
    return warn(
      ranged
        ? "Центр должен быть в пределах 60 футов."
        : "Начало шаблона должно быть на токене или его границе."
    );
  const [r] = await t.parent.createEmbeddedDocuments("Region", [
    { ...data, shapes }
  ]);
  if (!r) return warn("Зона не создана. Действия не потрачены.");
  animate("warn", r);
  await say(t, names[shape] + " • область видна до начала следующего хода.");
  return true;
}
export async function puzzle(t) {
  if (!t.actor) return;
  if (Number(t.getFlag(MODULE_ID, "immune") ?? 0) > game.time.worldTime)
    return "immune";
  const result = await t.actor.rollSavingThrow(
    { ability: "int", target: 17 },
    { configure: false },
    t.hidden ? { create: false } : {}
  );
  const roll = Array.isArray(result) ? result[0] : result;
  if (!Number.isFinite(roll?.total))
    throw Error("Проверьте спасбросок Интеллекта вручную, СЛ 17.");
  if (roll.total >= 17) {
    await t.unsetFlag(MODULE_ID, "puzzle");
    await t.setFlag(MODULE_ID, "immune", game.time.worldTime + 3600);
    await say(t, "Задача решена. Иммунитет к квадрату на 1 час.");
  } else {
    await t.setFlag(MODULE_ID, "puzzle", true);
    await say(
      t,
      "Квадрат • действие уходит на задачу. Повторный спасбросок в конце хода."
    );
  }
}
export async function legendary(t, command) {
  const n = { extra: 1, summon: 2, absorb: 3 }[command],
    a = t.actor;
  const spent = a.system.resources.legact.spent ?? 0;
  if (spent + n > 3) return warn("Не хватает легендарных действий.");
  if (command === "extra" && (await charge(t, "line", true)) !== true) return;
  if (command === "summon") {
    const helper = game.actors.find(q => q.getFlag(MODULE_ID, "helper"));
    if (!helper) throw Error("Не найден мехагном.");
    const g = t.parent.grid.size;
    const spots = [];
    for (let i = -1; i <= t.width; i++)
      for (let j = -1; j <= t.height; j++) {
        const x = t.x + i * g,
          y = t.y + j * g;
        if (x < 0 || y < 0 || x + g > t.parent.width || y + g > t.parent.height)
          continue;
        if (
          !t.parent.tokens.some(
            q =>
              x < q.x + q.width * g &&
              q.x < x + g &&
              y < q.y + q.height * g &&
              q.y < y + g
          )
        )
          spots.push({ x, y });
      }
    if (!spots.length) return warn("Нет места для мехагнома.");
    const data = (
      await helper.getTokenDocument({
        ...spots[0],
        actorLink: false,
        disposition: t.disposition
      })
    ).toObject();
    delete data._id;
    const [helperToken] = await t.parent.createEmbeddedDocuments("Token", [
      data
    ]);
    if (!helperToken)
      return warn("Помощник не создан. Хиты и действия сохранены.");
    await a.update({
      "system.attributes.hp.value": Math.max(
        0,
        a.system.attributes.hp.value - 15
      )
    });
  }
  if (command === "absorb") {
    const helpers = Array.from(game.user.targets)
      .map(q => q.document)
      .filter(
        q =>
          q.actor?.getFlag(MODULE_ID, "helper") && distance(t, center(q)) <= 15
      );
    if (helpers.length !== 1)
      return warn("Выберите целью одного мехагнома в пределах 15 футов.");
    const c = battle(t);
    if (helpers[0].getFlag(MODULE_ID, "absorbed"))
      return warn("Этот мехагном уже поглощён.");
    await helpers[0].update({
      hidden: true,
      ["flags." + MODULE_ID + ".absorbed"]: true
    });
    const fighter = c?.combatants.find(q => q.tokenId === helpers[0].id);
    if (fighter) await fighter.update({ defeated: true, hidden: true });
    await t.setFlag(MODULE_ID, "bonus", {
      combat: c?.id ?? null,
      round:
        (c?.round ?? 0) +
        (c && c.turn >= c.turns.findIndex(q => q.tokenId === t.id) ? 1 : 0)
    });
  }
  await a.update({ "system.resources.legact.spent": spent + n });
}
