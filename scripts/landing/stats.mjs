// Бросок характеристик на досье и его сброс ведущим.
import { MODULE_ID, loadIds } from "../shared.mjs";
import {
  heroActor,
  isActiveGM,
  onlyOnce,
  playerOf,
  sealedTokens
} from "./common.mjs";

// Хозяин героя: ведущий или пользователь с правом владельца на токен/актёра.
export function isHeroOwner(token) {
  if (game.user.isGM) return true;
  const actor = token?.actor;
  if (!actor) return false;
  return !!(token.isOwner || actor.isOwner);
}

// Токены, у которых бросок уже идёт (защита от повторного входа до записи флага).
const rollingStats = new Set();
export const isRolling = id => rollingStats.has(id);

// Бросок характеристик: 4d6, отбросить меньший, шесть раз по порядку. Один раз на героя, пока ведущий не сбросит.
export async function rollStats(token) {
  const ids = await loadIds();
  if (!token) {
    const scene = game.scenes.get(ids.sceneLanding);
    const mine = scene
      ? sealedTokens(scene).filter(
          t =>
            isHeroOwner(t) &&
            !t.getFlag(MODULE_ID, "seal") &&
            !t.getFlag(MODULE_ID, "stats")
        )
      : [];
    token =
      canvas.tokens?.controlled
        .map(t => t.document)
        .find(t => mine.includes(t)) ?? mine[0];
  }
  if (!token)
    return ui.notifications.warn(
      "Сначала поставьте токен героя на досье и дождитесь штампа."
    );
  if (
    token.parent?.id !== ids.sceneLanding ||
    !sealedTokens(token.parent).includes(token)
  )
    return ui.notifications.warn("Бросок доступен после штампа на досье.");
  if (!isHeroOwner(token))
    return ui.notifications.warn("Это токен другого игрока.");
  if (token.getFlag(MODULE_ID, "stats") || rollingStats.has(token.id))
    return ui.notifications.warn(
      "Характеристики уже брошены. Повторный бросок разрешает только ведущий."
    );
  rollingStats.add(token.id);
  try {
    await rollStatsOnce(token);
  } finally {
    rollingStats.delete(token.id);
  }
}

async function rollStatsOnce(token) {
  const rolls = [];
  for (let i = 0; i < 6; i++) rolls.push(await new Roll("4d6kh3").evaluate());
  const stats = rolls.map(r => r.total).sort((a, b) => b - a);
  // флаг пишем до сообщения в чат: повторный вход уже увидит результат
  await token.setFlag(MODULE_ID, "stats", stats);
  const rows = [...rolls]
    .sort((a, b) => b.total - a.total)
    .map(
      r =>
        `<li><b>${r.total}</b> <span style="opacity:.6">(${r.dice[0].results.map(d => (d.discarded ? `<s>${d.result}</s>` : d.result)).join(", ")})</span></li>`
    )
    .join("");
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ token }),
    flavor:
      "Набор характеристик (6 × 4d6, меньший кубик отбрасывается). Распределите значения по своему выбору.",
    content: `<ul style="margin:0;padding-left:1.2em">${rows}</ul><p><i>Сумма: ${stats.reduce((a, b) => a + b, 0)}</i></p>`,
    rolls
  });
}

// Сброс бросков (ведущий): у выделенных токенов, иначе у всех на стартовой сцене.
export async function resetRolls() {
  if (!isActiveGM("Сбросить броски может только ведущий.")) return;
  return onlyOnce("reset", resetRollsOnce);
}

async function resetRollsOnce() {
  const ids = await loadIds();
  const scene = game.scenes.get(ids.sceneLanding);
  if (!scene) return;
  const rolled = scene.tokens.contents.filter(t =>
    t.getFlag(MODULE_ID, "stats")
  );
  if (!rolled.length)
    return ui.notifications.info("Ни у кого нет брошенных характеристик.");
  // выделенные токены сбрасываются сразу, без выбора
  const sel = (canvas.tokens?.controlled ?? [])
    .map(t => t.document)
    .filter(t => rolled.includes(t));
  let targets = sel;
  if (!sel.length) {
    const label = t => {
      const actor = heroActor(t);
      const player = playerOf(actor);
      return foundry.utils.escapeHTML(
        `${actor?.name || t.name}${player ? ` (${player})` : ""}`
      );
    };
    const rows = rolled
      .map(
        t =>
          `<label class="checkbox"><input type="checkbox" name="t" value="${foundry.utils.escapeHTML(t.id)}"> <span>${label(t)}</span></label>`
      )
      .join("");
    const picked = await foundry.applications.api.DialogV2.prompt({
      window: {
        title: "Сбросить броски характеристик",
        icon: "fa-solid fa-rotate-left"
      },
      content: `<fieldset class="bsk-qol-picklist"><legend>Выберите игроков, которым разрешить бросить характеристики заново.</legend><div class="bsk-qol-scroll">${rows}</div><label class="checkbox bsk-qol-all"><input type="checkbox" name="all"> <span>Сбросить всем (${rolled.length})</span></label></fieldset><p class="bsk-fine">Esc или закрытие окна ничего не сбрасывают.</p>`,
      ok: {
        label: "Сбросить",
        callback: (_e, button) => {
          const form = button.form;
          if (form.elements.all?.checked) return rolled.map(t => t.id);
          return [...form.querySelectorAll('input[name="t"]:checked')].map(
            i => i.value
          );
        }
      },
      rejectClose: false
    });
    if (!picked?.length || !game.user.isGM) return;
    targets = rolled.filter(
      t => picked.includes(t.id) && scene.tokens.has(t.id)
    );
  }
  for (const t of targets) await t.unsetFlag(MODULE_ID, "stats");
  ui.notifications.info(`Сброшено бросков: ${targets.length}.`);
}
