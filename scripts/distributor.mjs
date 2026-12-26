// Распределитель: вызов команд и подписка на хуки, остальной код в distributor/. Другие скрипты подключают этот файл.
import { animate, clearStaleWarnings } from "./animation.mjs";
import { puzzle } from "./distributor/charge.mjs";
import {
  belongs,
  guard,
  own,
  tryRemove,
  turnToken,
  waiting,
  warn,
  zone
} from "./distributor/common.mjs";
import { commandFor, manageZones, menu } from "./distributor/menu.mjs";
import { activeCircles, forgetCircles } from "./distributor/shapes.mjs";
import { ready, resolve } from "./distributor/strike.mjs";
import { MODULE_ID, isBattleGM } from "./shared.mjs";
import { initWorkshop } from "./workshop.mjs";

export { cost, shapeData, targets } from "./distributor/shapes.mjs";
export { ready };

export async function distributor(command = "menu", actor, shape) {
  // Одна проверка на команду: иначе игрок получает одно и то же предупреждение дважды.
  if (!isBattleGM()) return;
  const selected = canvas.tokens.controlled
    .map(o => o.document)
    .filter(t => t.actor?.getFlag(MODULE_ID, "boss"));
  const t = actor?.token ?? (selected.length === 1 ? selected[0] : null);
  if (actor && t && actor.id !== t.actorId)
    return warn("Выделите токен этого актёра.");
  // Выбор в меню не удерживает блокировку автоматического хода.
  if (
    command === "menu" &&
    t &&
    !t.getFlag(MODULE_ID, "away") &&
    t.parent.id === canvas.scene?.id
  )
    return menu(t);
  // Без выделенного босса меню открывает список зон открытой сцены.
  if (
    command === "menu" &&
    !t &&
    !actor &&
    canvas.scene?.regions.some(r => zone(r))
  ) {
    ui.notifications.info(
      selected.length > 1
        ? "Выделено несколько Распределителей. Открыт список зон сцены."
        : "Распределитель не выделен. Открыт список зон сцены."
    );
    return manageZones(canvas.scene);
  }
  return guard(t, () => commandFor(t, command, shape));
}
export function initDistributor() {
  initWorkshop();
  Hooks.on("sequencerEffectManagerReady", () => {
    clearStaleWarnings(canvas.scene).catch(error =>
      console.warn(MODULE_ID, "Не удалось снять старую подсветку", error)
    );
  });
  Hooks.on("dnd5e.preUseActivity", activity => {
    const item = activity.item;
    const cfg = item?.flags?.[MODULE_ID];
    if (!cfg?.command && item?.type !== "spell") return;
    const t =
      item?.actor?.token ??
      canvas.tokens?.controlled.find(o => o.actor === item?.actor)?.document;
    const casters = t
      ? [t]
      : item?.type === "spell"
        ? (item.actor?.getActiveTokens?.(false, true) ?? [])
        : [];
    if (
      item?.type === "spell" &&
      casters.some(token =>
        activeCircles(token.parent).some(r => r.tokens.has(token))
      )
    ) {
      warn("Заклинание недоступно внутри круга антимагии.");
      return false;
    }
    if (!cfg?.command || !item.actor?.getFlag(MODULE_ID, "boss")) return;
    void distributor(
      cfg.strikeId && cfg.strikeId === (activity.id ?? activity._id)
        ? "hit"
        : cfg.command,
      item.actor,
      cfg.shape
    );
    return false;
  });
  for (const event of ["createRegion", "updateRegion"])
    Hooks.on(event, r => {
      forgetCircles(r.parent);
    });
  Hooks.on("canvasReady", () => {
    if (canvas.scene) forgetCircles(canvas.scene);
  });
  const checkExit = (t, u) => {
    if (u.x == null && u.y == null && u.elevation == null) return;
    for (const r of activeCircles(t.parent)) {
      if (!zone(r)?.active || !r.tokens.has(t)) continue;
      const point = {
        x: (u.x ?? t.x) + (t.width * t.parent.grid.size) / 2,
        y: (u.y ?? t.y) + (t.height * t.parent.grid.size) / 2,
        elevation: u.elevation ?? t.elevation
      };
      if (!r.testPoint(point)) {
        warn("До конца действия круга выход невозможен.");
        return false;
      }
    }
  };
  Hooks.on("preUpdateToken", checkExit);
  Hooks.on("preMoveToken", (t, movement) => {
    if (!activeCircles(t.parent).length) return;
    for (const point of [
      ...(movement.passed?.waypoints ?? []),
      ...(movement.pending?.waypoints ?? []),
      movement.destination
    ]) {
      if (point && checkExit(t, point) === false) return false;
    }
  });
  Hooks.on("deleteRegion", r => {
    forgetCircles(r.parent);
    if (zone(r) && game.users.activeGM?.isSelf) animate("end", r);
  });
  // При удалении из трекера сам токен может остаться на сцене.
  Hooks.on("deleteCombatant", async fighter => {
    if (!game.users.activeGM?.isSelf || !fighter.tokenId) return;
    const scene =
      fighter.token?.parent ??
      game.scenes.get(fighter.sceneId ?? fighter.parent?.scene?.id);
    if (!scene) return;
    const expired = scene.regions.filter(r => {
      const z = zone(r);
      return z?.owner === fighter.tokenId && z.combat === fighter.parent?.id;
    });
    await tryRemove(scene, expired);
  });
  Hooks.on("combatTurnChange", async (c, previous, current) => {
    if (!game.users.activeGM?.isSelf || !c.started) return;
    if (
      previous &&
      (current.round < previous.round ||
        (current.round === previous.round && current.turn <= previous.turn))
    )
      return;
    // Пропущенный ход побеждённого не продлевает круг на лишний раунд.
    // Документ Combat меняется, пока ГМ выбирает область или подтверждает урон.
    const step = {
      id: c.id,
      round: current.round,
      turn: current.turn,
      combatant: { tokenId: current.tokenId }
    };
    const scenes = new Set(
      Array.from(c.combatants, q => q.token?.parent).filter(Boolean)
    );
    if (c.scene) scenes.add(c.scene);
    for (const scene of scenes) {
      const expired = scene.regions.filter(r => {
        const z = zone(r);
        if (!z?.active || z.combat !== c.id || step.round <= z.round)
          return false;
        const index =
          c.turns?.findIndex(
            q =>
              q.tokenId === z.owner &&
              (q.sceneId ?? q.token?.parent?.id ?? c.scene?.id) === scene.id
          ) ?? -1;
        return (
          step.round > z.round + 1 || step.turn >= (index < 0 ? z.turn : index)
        );
      });
      await tryRemove(scene, expired);
    }
    const last = turnToken(c, previous);
    const t = turnToken(c, current);
    if (last?.getFlag(MODULE_ID, "puzzle"))
      await guard(last, () => puzzle(last), true);
    if (!t?.actor?.getFlag(MODULE_ID, "boss")) return;
    await guard(
      t,
      async () => {
        if (!c.started || !belongs(c, t)) return;
        // застрявшая зона не отменяет удар остальными
        await tryRemove(
          t.parent,
          own(t).filter(
            r => zone(r).struck || (zone(r).active && ready(zone(r), step, t))
          )
        );
        if (t.actor.system.resources.legact.spent)
          await t.actor.update({ "system.resources.legact.spent": 0 });
        if (own(t).some(r => waiting(r) && ready(zone(r), step, t)))
          await resolve(t, null, step);
      },
      true
    );
  });
  Hooks.on("deleteCombat", async c => {
    if (!game.users.activeGM?.isSelf) return;
    for (const scene of game.scenes) {
      const expired = scene.regions.filter(r => {
        const z = zone(r);
        if (!z) return false;
        const owner = scene.tokens.get(z.owner);
        return z.combat === c.id || (!z.combat && owner && belongs(c, owner));
      });
      await tryRemove(scene, expired);
    }
  });
}
