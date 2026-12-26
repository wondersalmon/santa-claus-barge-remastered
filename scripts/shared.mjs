// Общие помощники скриптов модуля. Файл ничего не импортирует, поэтому подключать его можно откуда угодно.
export const MODULE_ID = "santa-claus-barge-remastered";

/** ID документов приключения из ids.json. До первого loadIds() здесь null. */
export let IDS = null;
export async function loadIds() {
  IDS ??= await foundry.utils.fetchJsonWithTimeout(
    `modules/${MODULE_ID}/scripts/ids.json`
  );
  return IDS;
}

export const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

/** Флаг боевой карты: номер комнаты, площадки и смещение на палубе. */
export const battleFlag = scene =>
  scene?.getFlag?.(MODULE_ID, "battle") ?? null;

/** Единый фильтр «герой»: персонаж с владельцем-игроком. */
export const isHeroActor = actor =>
  actor?.type === "character" && !!actor.hasPlayerOwner;

// Локальный флаг занятости не синхронизируется между окнами разных ведущих.
export function isBattleGM() {
  const gm = game.users.activeGM;
  if (game.user.isGM && gm?.isSelf) return true;
  const name =
    game.user.isGM && gm?.name
      ? " (" + foundry.utils.escapeHTML(gm.name) + ")"
      : "";
  ui.notifications.warn("Это действие выполняет активный ведущий" + name + ".");
  return false;
}
