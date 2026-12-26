// Общее для входа в бой и возврата: список боёв, выбор сцены и отчёт ведущему.
import { MODULE_ID, battleFlag, esc } from "../shared.mjs";

export const battleScenes = () => game.scenes.filter(s => battleFlag(s));

// Имена показываем, только когда они однозначно определяют героя.
export function uniqueNames(list) {
  const names = list.map(t => t?.name ?? "");
  return names.every((n, i) => n && names.indexOf(n) === i) ? names : [];
}

// Приватный отчёт ведущим: этап, счётчики и безопасный повтор. Игроки сообщение не получают.
export function reportGM(title, stage, lines = [], action = "") {
  try {
    const whisper = game.users.filter(u => u.isGM).map(u => u.id);
    const content = [
      `<strong>${esc(title)}</strong>`,
      `Этап: ${esc(stage)}.`,
      ...lines.map(esc),
      action ? `Что сделать: ${esc(action)}` : ""
    ]
      .filter(Boolean)
      .join("<br>");
    const pending = globalThis.ChatMessage?.create?.({
      content,
      whisper,
      speaker: { alias: "Баржа" }
    });
    pending?.catch?.(e => console.error(MODULE_ID, e));
  } catch (error) {
    console.error(MODULE_ID, error);
  }
}

// Незавершённые бои: на карте есть герои или не снят флаг исходной палубы. Ничего не запускает.
export function unfinishedBattles() {
  return battleScenes()
    .map(scene => {
      const originId = scene.getFlag(MODULE_ID, "origin") ?? null;
      const heroes = scene.tokens.filter(t => t.getFlag(MODULE_ID, "hero"));
      const combat =
        game.combats?.find(
          c =>
            c.scene?.id === scene.id ||
            c.combatants.some(q => q.sceneId === scene.id)
        ) ?? null;
      return {
        scene,
        room: battleFlag(scene).room,
        originId,
        origin: originId ? (game.scenes.get(originId) ?? null) : null,
        heroes,
        combat
      };
    })
    .filter(b => b.originId || b.heroes.length)
    .sort((a, b) => a.room - b.room);
}

// Выбор из списка с явной отменой: Esc, закрытие и «Отмена» ничего не выполняют.
export async function pickScene(title, text, list, okLabel, field = "Комната") {
  const options = list
    .map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`)
    .join("");
  return foundry.applications.api.DialogV2.wait({
    window: { title },
    classes: ["bsk-pick-dialog"],
    content: `<p>${esc(text)}</p><label class="bsk-pick">${esc(field)} <select name="scene">${options}</select></label>`,
    buttons: [
      {
        action: "ok",
        label: okLabel,
        icon: "fa-solid fa-check",
        default: true,
        callback: (_e, button) => button.form.elements.scene.value
      },
      {
        action: "cancel",
        label: "Отмена",
        icon: "fa-solid fa-xmark",
        callback: () => null
      }
    ],
    rejectClose: false
  });
}
