import { animate } from "./animation.mjs";
import { isBattleGM } from "./battle.mjs";
import { MODULE_ID, esc } from "./shared.mjs";
// Окно одного ведущего закрывает busy, окна разных ведущих — проверка активного.
let encounterBusy = false;
export async function encounter() {
  if (!isBattleGM() || !canvas.scene) return;
  if (encounterBusy)
    return ui.notifications.warn("Столкновение уже создаётся.");
  encounterBusy = true;
  try {
    return await encounterOnce();
  } finally {
    encounterBusy = false;
  }
}
async function encounterOnce() {
  const scene = canvas.scene;
  const selected = canvas.tokens.controlled.map(t => t.document);
  const tokens = (
    selected.length ? selected : scene.tokens.contents.filter(t => !t.hidden)
  ).filter(t => t.actor && !t.getFlag(MODULE_ID, "absorbed"));
  if (!tokens.length) return ui.notifications.warn("Нет участников.");
  const ok = await foundry.applications.api.DialogV2.confirm({
    window: { title: "Создать столкновение" },
    content: `<p>Добавить ${selected.length ? "выделенных" : "всех видимых"} участников (${tokens.length}) в трекер этой сцены? Инициативу и начало раунда выбирает ведущий.</p>`,
    rejectClose: false
  });
  if (!ok || !isBattleGM()) return;
  // Пока окно было открыто, токены могли удалить, а бой начать.
  const alive = tokens.filter(t => scene.tokens.get(t.id) === t);
  if (!alive.length)
    return ui.notifications.warn("Участников на сцене больше нет.");
  const current = game.combat;
  const sameScene =
    current &&
    (current.scene?.id === scene.id ||
      (!current.scene && current.combatants.some(q => q.sceneId === scene.id)));
  const combat = sameScene
    ? current
    : await Combat.create({ scene: scene.id, active: true });
  if (!combat)
    return ui.notifications.warn(
      "Столкновение не создано. Проверьте модули, которые отменяют создание боя."
    );
  const data = alive
    .filter(
      t =>
        !combat.combatants.some(
          c =>
            c.tokenId === t.id && (c.sceneId ?? combat.scene?.id) === scene.id
        )
    )
    .map(t => ({
      tokenId: t.id,
      actorId: t.actorId,
      sceneId: scene.id,
      hidden: t.hidden
    }));
  if (data.length) await combat.createEmbeddedDocuments("Combatant", data);
}
const roman = ["", "I", "II", "III"];
let phaseBusy = false;
export async function nextPhase() {
  if (!isBattleGM()) return;
  const controlled = canvas.tokens.controlled;
  if (!controlled.length)
    return ui.notifications.warn(
      "Выделите токен Санты. Сейчас ничего не выделено."
    );
  if (controlled.length !== 1)
    return ui.notifications.warn(
      "Выделено токенов • " +
        controlled.length +
        ". Оставьте выделенным только Санту."
    );
  const t = controlled[0]?.document;
  const phase = t?.actor?.getFlag(MODULE_ID, "phase");
  if (!phase)
    return ui.notifications.warn(
      "Выделенный токен не Санта. Выделите Санту первой или второй фазы."
    );
  if (phase >= 3)
    return ui.notifications.warn(
      "Санта уже в третьей, последней форме. Четвёртой формы нет."
    );
  const actor = game.actors.find(
    a => a.getFlag(MODULE_ID, "phase") === phase + 1
  );
  if (!actor)
    return ui.notifications.warn(
      "Не найдена следующая фаза. Проверьте импорт актёров."
    );
  if (phaseBusy) return ui.notifications.warn("Смена фазы уже выполняется.");
  phaseBusy = true;
  try {
    const { hp } = actor.system.attributes;
    const legact = actor.system.resources.legact;
    const now = t.actor.system?.attributes?.hp;
    const spent = Number(t.actor.system?.resources?.legact?.spent ?? 0);
    const reset = [
      now?.temp
        ? "временные хиты " + now.temp + " → " + (hp.temp ?? 0)
        : "временные хиты сбрасываются",
      "легендарные действия • потрачено " +
        spent +
        " → " +
        (legact?.spent ?? 0),
      "эффекты и предметы токена"
    ];
    const content = `<dl class="bsk-phase">
<dt>Сейчас</dt><dd>форма ${roman[phase]} • ${esc(t.name ?? t.actor.name)}${now ? " • хиты " + now.value + " из " + now.max : ""}</dd>
<dt>Станет</dt><dd>форма ${roman[phase + 1]} • ${esc(actor.name)} • хиты ${hp.max} из ${hp.max}</dd>
<dt>Сбрасывается</dt><dd>${esc(reset.join("; "))}</dd>
<dt>Сохраняется</dt><dd>место токена и инициатива в трекере</dd>
</dl><p>После смены переместите токен по сценарию.${phase + 1 === 3 ? " Это последняя форма." : ""}</p>`;
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: "Следующая фаза Санты" },
      content,
      rejectClose: false
    });
    if (!ok || !isBattleGM()) return;
    // Пока окно было открыто, токен могли удалить или уже сменить фазу.
    if (
      (t.parent && t.parent.tokens.get(t.id) !== t) ||
      t.actor?.getFlag(MODULE_ID, "phase") !== phase
    )
      return ui.notifications.warn(
        "Состояние Санты изменилось. Выделите токен и повторите."
      );
    await swap(t, actor, hp, legact);
  } finally {
    phaseBusy = false;
  }
}
async function swap(t, actor, hp, legact) {
  const data = (await actor.getTokenDocument({})).toObject();
  await t.update(
    {
      actorId: actor.id,
      actorLink: false,
      name: actor.name,
      texture: data.texture,
      width: data.width,
      height: data.height,
      delta: {
        system: {
          attributes: {
            hp: { value: hp.max, temp: hp.temp ?? 0, tempmax: hp.tempmax ?? 0 }
          },
          resources: { legact: { spent: legact?.spent ?? 0 } }
        },
        items: [],
        effects: []
      }
    },
    { recursive: false }
  );
  // Отменённая смена токена не должна менять имя и актёра в трекере.
  if ((t._source ?? t).actorId !== actor.id)
    return ui.notifications.warn(
      "Смена фазы отменена. Проверьте модули, которые отменяют изменение токена, и повторите."
    );
  const fighter = game.combat?.combatants.find(
    c =>
      c.tokenId === t.id && (c.sceneId ?? game.combat.scene?.id) === t.parent.id
  );
  if (fighter)
    await fighter.update({
      actorId: actor.id,
      name: actor.name,
      defeated: false
    });
  animate("phase", t.object);
}
