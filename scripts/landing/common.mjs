// Общее для стартовой сцены: места, герои и защита от повторного запуска.
import { IDS, MODULE_ID } from "../shared.mjs";

// Итоговое место токена. Во время анимации перемещения в Foundry 14 поля x, y, width и height
// документа возвращают промежуточные значения, а штампы и досье считаются по конечной точке.
export function place(t) {
  const s = t._source ?? t;
  return {
    id: t.id,
    x: s.x,
    y: s.y,
    width: s.width,
    height: s.height,
    rotation: s.rotation ?? 0
  };
}

// Проверка «только раз» действует в одном окне, поэтому сцену меняет лишь активный ведущий.
export function isActiveGM(refusal) {
  if (game.user.isGM && game.users.activeGM?.isSelf) return true;
  const name = game.user.isGM && game.users.activeGM?.name;
  ui.notifications.warn(
    name
      ? `Это действие выполняет активный ведущий (${foundry.utils.escapeHTML(name)}).`
      : refusal
  );
  return false;
}

// Слоты досье: из флага сцены (активный вариант раскладки), запасной вариант: ids.landingSlots.
export function getSlots(scene) {
  const flagged = scene?.getFlag?.(MODULE_ID, "slots");
  if (Array.isArray(flagged) && flagged.length) return flagged;
  return IDS?.landingSlots ?? [];
}

// Герой для надписей: у несвязанного токена token.actor носит имя токена, поэтому берём исходного актёра.
export const heroActor = token => token.baseActor ?? token.actor;

// Имя игрока для подписи: пользователь с этим героем персонажем, иначе первый не-ГМ владелец актёра.
export function playerOf(actor) {
  if (!actor) return "";
  const user =
    game.users.find(u => !u.isGM && u.character?.id === actor.id) ??
    game.users.find(u => !u.isGM && actor.testUserPermission?.(u, "OWNER"));
  return user?.name ?? "";
}

export function sealedTokens(scene) {
  const sealed = new Set(
    scene.tokens
      .filter(t => t.getFlag(MODULE_ID, "seal"))
      .map(t => t.getFlag(MODULE_ID, "seal"))
  );
  return scene.tokens.filter(t => sealed.has(t.id));
}

// Защита от двойного запуска макроса: пока окно или действие не завершено, повторный вызов ничего не делает.
const dialogsOpen = new Set();
export async function onlyOnce(key, fn) {
  if (dialogsOpen.has(key)) return;
  dialogsOpen.add(key);
  try {
    return await fn();
  } finally {
    dialogsOpen.delete(key);
  }
}
