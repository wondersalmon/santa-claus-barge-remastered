// Общее для Распределителя: его зоны, бой, сообщения и блокировка одновременных действий.
import { MODULE_ID, isBattleGM } from "../shared.mjs";

export const names = {
  line: "Линия",
  cone: "Конус",
  circle: "Круг",
  square: "Квадрат"
};
export const zone = r => r.getFlag(MODULE_ID, "zone");
// Зона ждёт удара. struck: урон уже разрешён, а сама зона почему-то осталась на сцене.
export const waiting = r => !zone(r).active && !zone(r).struck;
export const own = t => t.parent.regions.filter(r => zone(r)?.owner === t.id);
export const warn = msg => ui.notifications.warn(msg);
export const escape = s => foundry.utils.escapeHTML(String(s));
export const say = (t, content) =>
  ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ token: t }),
    content,
    ...(t.hidden ? { whisper: [game.user.id] } : {})
  });
export const center = t => ({
  x: t.x + (t.width * t.parent.grid.size) / 2,
  y: t.y + (t.height * t.parent.grid.size) / 2
});
// В непривязанном бою сцену хранит каждый участник отдельно.
export const belongs = (c, t) =>
  c.combatants.some(
    q =>
      q.tokenId === t.id &&
      (q.sceneId ?? q.token?.parent.id ?? c.scene?.id) === t.parent.id
  );
export const battle = t =>
  game.combat?.started && belongs(game.combat, t) ? game.combat : null;
export const turnToken = (c, state) =>
  state?.tokenId ? c.combatants.get(state.combatantId)?.token : null;
export const dialog = () => foundry.applications.api.DialogV2;
export const alive = t =>
  t.parent?.tokens?.get(t.id) === t && !t.getFlag(MODULE_ID, "away");
const busy = new Map();
export async function guard(t, fn, automatic = false) {
  if (t?.getFlag(MODULE_ID, "away"))
    return warn("Босс уже отправлен в мастерскую.");
  if (!isBattleGM()) return;
  if (!t || (!automatic && t.parent.id !== canvas.scene?.id))
    return warn("Выделите Распределителя на открытой сцене.");
  while (busy.has(t.uuid)) {
    if (!automatic) return warn("Дождитесь окончания предыдущего действия.");
    await busy.get(t.uuid);
  }
  if (!isBattleGM() || t.getFlag(MODULE_ID, "away")) return;
  let release;
  busy.set(
    t.uuid,
    new Promise(resolve => {
      release = resolve;
    })
  );
  try {
    return await fn();
  } catch (e) {
    console.error(e);
    ui.notifications.error("Распределитель • " + e.message);
  } finally {
    busy.delete(t.uuid);
    release();
  }
}
const removeFrom = (scene, regions) =>
  scene.deleteEmbeddedDocuments(
    "Region",
    regions.map(r => r.id)
  );
export async function remove(t, regions) {
  if (regions.length) await removeFrom(t.parent, regions);
}
// Вне guard ошибку показать некому: ведущий узнаёт о ней отсюда. true — зоны сняты.
export async function tryRemove(scene, regions) {
  if (!regions.length) return true;
  try {
    await removeFrom(scene, regions);
  } catch (e) {
    console.error(MODULE_ID, e);
  }
  // хук другого модуля может отменить удаление без ошибки
  const left = regions.filter(r => scene.regions.some(q => q.id === r.id));
  if (left.length)
    warn(
      `Не удалось снять зоны Распределителя на сцене «${escape(scene.name ?? "")}»: ${left.length}. Удалите их вручную на слое областей.`
    );
  return !left.length;
}
