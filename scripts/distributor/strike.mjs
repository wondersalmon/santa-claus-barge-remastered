// Удар заряженными зонами: готовность, урон, антимагия и снятие зон.
import { animate } from "../animation.mjs";
import { MODULE_ID, isBattleGM } from "../shared.mjs";
import { puzzle } from "./charge.mjs";
import {
  battle,
  dialog,
  escape,
  names,
  own,
  remove,
  say,
  waiting,
  warn,
  zone
} from "./common.mjs";
import { targets } from "./shapes.mjs";

export function ready(z, combat, t) {
  if (!combat) return true;
  if (z.combat && combat.id !== z.combat) return false;
  return (
    combat.combatant?.tokenId === t.id &&
    (combat.round > z.round ||
      (combat.round === z.round && combat.turn > z.turn))
  );
}
function hpOf(token) {
  const hp = token.actor?.system.attributes?.hp;
  return hp ? { value: hp.value, temp: hp.temp ?? 0 } : null;
}
async function applyStrike(t, victims, roll, type, message) {
  const rows = [];
  for (const v of victims) {
    const label = escape(v.name);
    try {
      const before = hpOf(v);
      if (!before) {
        rows.push(label + " • нет шкалы хитов");
        continue;
      }
      await v.actor.applyDamage(
        [{ value: roll.total, type, properties: new Set() }],
        { isDelta: true, origin: message }
      );
      const after = hpOf(v);
      if (!after) throw Error("Недоступны хиты после удара");
      const temp =
        before.temp || after.temp
          ? " • временные " + before.temp + " → " + after.temp
          : "";
      const unchanged =
        before.value === after.value && before.temp === after.temp;
      const note = unchanged
        ? before.value === 0 && !before.temp
          ? " • уже 0 хитов"
          : " • без изменений"
        : "";
      rows.push(
        label + " • хиты " + before.value + " → " + after.value + temp + note
      );
    } catch (e) {
      console.error(e);
      rows.push(label + " • ошибка применения, проверьте хиты вручную");
    }
  }
  try {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ token: t }),
      whisper: [game.user.id],
      content: "<strong>Результат удара</strong><br>" + rows.join("<br>")
    });
  } catch (e) {
    console.error(MODULE_ID, e, rows);
    ui.notifications.error(
      "Урон применён, но отчёт в чат не отправлен. Проверьте хиты целей, итоги записаны в консоль."
    );
  }
}
// Отметка ставится до урона: сбой после него не приведёт ко второму удару теми же зонами.
async function settle(t, zones) {
  await t.parent.updateEmbeddedDocuments(
    "Region",
    zones.map(r => ({
      _id: r.id,
      ["flags." + MODULE_ID + ".zone"]: { ...zone(r), struck: true }
    }))
  );
  return zones.every(r => zone(r)?.struck);
}
async function strike(t, shape, combat) {
  const zones = own(t).filter(
    r => waiting(r) && zone(r).shape === shape && ready(zone(r), combat, t)
  );
  if (!zones.length) return false;
  const victims = targets(zones, t.id);
  // Скрытые цели участвуют в расчёте, но не в подсветке и сетевых анимациях.
  const ids = victims.filter(v => !v.hidden).map(v => v.id);
  if (canvas.scene?.id === t.parent.id) {
    try {
      canvas.tokens.setTargets(ids);
    } catch (e) {
      console.warn(MODULE_ID, e);
    }
    animate("hit", zones, ids);
  }
  if (shape === "circle") {
    for (const r of zones) {
      animate("end", r);
      // Foundry отправляет TOKEN_ENTER и уже стоящим внутри токенам.
      if (
        CONFIG.RegionBehavior?.dataModels?.["dnd5e.antimagic"] &&
        !r.behaviors.some(b => b.type === "dnd5e.antimagic")
      ) {
        try {
          await r.createEmbeddedDocuments("RegionBehavior", [
            { type: "dnd5e.antimagic", name: "Антимагия", system: {} }
          ]);
        } catch (e) {
          console.error(e);
          warn(
            "Не удалось включить системную антимагию. Проверьте магические эффекты вручную."
          );
        }
      }
      await r.update({
        name: "Антимагия • 1 раунд",
        color: "#5937b7",
        ["flags." + MODULE_ID + ".zone"]: {
          ...zone(r),
          active: true,
          combat: combat?.id ?? null,
          round: combat?.round ?? 0,
          turn: combat?.turn ?? -1
        }
      });
    }
    await say(
      t,
      "Круг • выход и заклинания заблокированы на один раунд. Вне боя снимите зону вручную."
    );
    return true;
  }
  if (shape === "square") {
    const immune = [],
      failed = [];
    // Сбой у одной цели не отменяет квадрат для остальных и удары другими зонами.
    for (const v of victims)
      try {
        if ((await puzzle(v)) === "immune") immune.push(escape(v.name));
      } catch (e) {
        console.error(MODULE_ID, e);
        failed.push(escape(v.name));
      }
    if (failed.length)
      warn(
        names[shape] +
          " • проверьте спасбросок Интеллекта вручную, СЛ 17: " +
          failed.join(", ") +
          "."
      );
    if (!victims.length) await say(t, names[shape] + " • в зоне никого нет.");
    // Иммунитет видит только ведущий: иначе квадрат исчезает без объяснения.
    else if (immune.length)
      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ token: t }),
        whisper: [game.user.id],
        content:
          names[shape] +
          " • иммунитет к задаче ещё действует, спасброска нет: " +
          immune.join(", ") +
          "."
      });
  } else if (victims.length) {
    const line = shape === "line",
      type = line ? "bludgeoning" : "fire";
    const roll = await new Roll(line ? "4d12 + 8" : "12d8").evaluate();
    const message = await roll.toMessage({
      speaker: ChatMessage.getSpeaker({ token: t }),
      flavor: names[shape] + " • " + (line ? "дробящий" : "огонь"),
      ...(t.hidden ? { whisper: [game.user.id] } : {})
    });
    const ok = await dialog().confirm({
      window: { title: "Применить урон?" },
      content: `<p>${roll.total} • ${victims.map(v => escape(v.name)).join(", ")}</p><p>«Нет»: урон не применяется, зона снимается. Урон можно применить вручную по броску в чате.</p>`,
      rejectClose: false
    });
    if (!isBattleGM() || !zones.every(r => own(t).includes(r))) return false;
    if (ok) {
      if (!(await settle(t, zones))) {
        warn(
          "Зона не изменилась, урон не применён. Проверьте модули, которые отменяют изменение областей. Урон можно применить вручную по броску в чате."
        );
        return true;
      }
      await applyStrike(t, victims, roll, type, message);
      try {
        await remove(t, zones);
      } catch (e) {
        console.error(MODULE_ID, e);
      }
      if (own(t).some(r => zones.includes(r)))
        warn(
          "Урон уже применён, но зона осталась на сцене. Снимите её вручную, повторного удара не будет."
        );
      return true;
    }
  } else await say(t, names[shape] + " • в зоне никого нет.");
  await remove(t, zones);
  return true;
}
export async function resolve(t, shape, combat = battle(t)) {
  let done = false;
  for (const kind of shape ? [shape] : ["circle", "square", "line", "cone"])
    if (await strike(t, kind, combat)) done = true;
  if (!done)
    return warn(
      "Нет готовых зарядов. В бою удар доступен в начале следующего хода."
    );
  if (!combat && !own(t).some(waiting)) await t.unsetFlag(MODULE_ID, "bonus");
}
