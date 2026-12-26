// Освещение и зрение текущей сцены в один клик: для ведущего, который не хочет разбираться в настройках сцены.
import { isBattleGM } from "./battle.mjs";
import { MODULE_ID, esc } from "./shared.mjs";
const PRESETS = {
  bright: {
    label: "Светло (общий свет, без тумана)",
    vision: false,
    darkness: 0,
    global: true
  },
  dusk: {
    label: "Сумерки (полутьма, герои видят в пределах стен)",
    vision: true,
    darkness: 0.5,
    global: true
  },
  dark: {
    label: "Темно (видно только при свете ламп и источников героев)",
    vision: true,
    darkness: 0.9,
    global: false
  }
};

const heroTokens = scene =>
  scene.tokens.filter(
    t => t.actor?.type === "character" && t.actor.hasPlayerOwner
  );

async function apply(scene, p) {
  const before = scene.getFlag(MODULE_ID, "lighting");
  if (!before)
    await scene.setFlag(MODULE_ID, "lighting", {
      tokenVision: scene.tokenVision,
      darkness: scene.environment.darknessLevel,
      global: scene.environment.globalLight.enabled,
      doors: scene.walls
        .filter(w => w.door)
        .map(w => ({ _id: w.id, ds: w.ds })),
      sight: heroTokens(scene).map(t => ({
        _id: t.id,
        sight: { enabled: t.sight.enabled }
      }))
    });
  await scene.update({
    tokenVision: p.vision,
    environment: {
      darknessLevel: p.darkness,
      globalLight: { enabled: p.global }
    }
  });
  // без включённого зрения у токена герои в тёмной сцене ничего не видят
  const updates = p.vision
    ? heroTokens(scene)
        .filter(t => !t.sight.enabled)
        .map(t => ({ _id: t.id, sight: { enabled: true } }))
    : [];
  if (updates.length) await scene.updateEmbeddedDocuments("Token", updates);
}

// Режим определяется по фактическим настройкам сцены, а не по последнему выбору.
const currentMode = scene =>
  Object.keys(PRESETS).find(k => {
    const p = PRESETS[k];
    return (
      scene.tokenVision === p.vision &&
      scene.environment?.darknessLevel === p.darkness &&
      scene.environment?.globalLight?.enabled === p.global
    );
  });
// Одно окно освещения за раз: повторный клик не открывает второе.
let busy = false;
async function once(fn) {
  if (busy) return ui.notifications.warn("Окно освещения уже открыто.");
  busy = true;
  try {
    return await fn();
  } finally {
    busy = false;
  }
}

// Что не вернулось к снимку. Документы, удалённые после снимка, не считаются.
function notRestored(scene, old) {
  const src = d => d._source ?? d;
  const s = src(scene),
    missed = [];
  if (
    s.tokenVision !== old.tokenVision ||
    s.environment.darknessLevel !== old.darkness ||
    s.environment.globalLight.enabled !== old.global
  )
    missed.push("свет сцены");
  const doors = (old.doors ?? []).filter(
    d => scene.walls.has(d._id) && src(scene.walls.get(d._id)).ds !== d.ds
  ).length;
  if (doors) missed.push(`двери: ${doors}`);
  const sight = (old.sight ?? []).filter(
    t =>
      scene.tokens.has(t._id) &&
      src(scene.tokens.get(t._id)).sight?.enabled !== t.sight?.enabled
  ).length;
  if (sight) missed.push(`зрение героев: ${sight}`);
  return missed;
}

// Foundry молча отбрасывает новую темноту, если ведущий включил на сцене замок темноты.
const lockHint = scene =>
  (scene._source ?? scene).environment.darknessLock
    ? "на сцене включён замок темноты, снимите его в настройках сцены"
    : "проверьте модули, которые отменяют изменения,";

export async function setLighting() {
  if (!isBattleGM()) return;
  const scene = canvas.scene;
  if (!scene) return ui.notifications.warn("Откройте сцену.");
  return once(async () => {
    const mode = currentMode(scene);
    const snapshot = scene.getFlag(MODULE_ID, "lighting");
    const options = Object.entries(PRESETS)
      .map(
        ([k, p]) =>
          `<option value="${k}"${k === mode ? " selected" : ""}>${esc(p.label)}</option>`
      )
      .join("");
    const pick = await foundry.applications.api.DialogV2.prompt({
      window: { title: "Свет и зрение" },
      content: `<dl class="bsk-lighting"><dt>Сцена</dt><dd>${esc(scene.name)}</dd><dt>Сейчас</dt><dd>${esc(mode ? PRESETS[mode].label : "собственные настройки сцены")}</dd><dt>Снимок исходного света</dt><dd>${snapshot ? "сохранён, новое переключение его не меняет" : "нет, сохранится при применении"}</dd></dl><p>Вернуть исходное состояние можно макросом «Сбросить свет».</p><div class="form-group"><label>Режим <select name="preset" autofocus>${options}</select></label></div>`,
      ok: {
        label: "Применить",
        callback: (_e, button) =>
          new foundry.applications.ux.FormDataExtended(button.form).object
            .preset
      },
      rejectClose: false
    });
    if (!pick || !PRESETS[pick] || !isBattleGM()) return;
    await apply(scene, PRESETS[pick]);
    const level = (scene._source ?? scene).environment.darknessLevel;
    if (level !== PRESETS[pick].darkness)
      return ui.notifications.warn(
        `Освещение сцены: ${PRESETS[pick].label}. Темнота не изменилась (${level} вместо ${PRESETS[pick].darkness}): ${lockHint(scene)} и повторите.`
      );
    ui.notifications.info(`Освещение сцены: ${PRESETS[pick].label}.`);
  });
}

export async function resetLighting() {
  if (!isBattleGM()) return;
  const scene = canvas.scene;
  if (!scene) return ui.notifications.warn("Откройте сцену.");
  const snapshot = scene.getFlag(MODULE_ID, "lighting");
  if (!snapshot)
    return ui.notifications.warn(
      "Для этой сцены нет снимка освещения. Сбрасывать нечего, текущий свет не изменён."
    );
  return once(async () => {
    const doors = (snapshot.doors ?? []).filter(d =>
      scene.walls.has(d._id)
    ).length;
    const heroes = (snapshot.sight ?? []).filter(s =>
      scene.tokens.has(s._id)
    ).length;
    const gone = (snapshot.sight ?? []).length - heroes;
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: "Сбросить свет" },
      content: `<p>Сцена «${esc(scene.name)}» вернётся к освещению до первого переключения.</p><ul class="bsk-lighting-reset"><li>Сцена: зрение ${snapshot.tokenVision ? "включено" : "выключено"}, темнота ${esc(snapshot.darkness)}, общий свет ${snapshot.global ? "включён" : "выключен"}.</li><li>Двери: исходное состояние вернётся у ${doors}.</li><li>Герои: зрение вернётся у ${heroes}${gone ? `, ещё ${gone} из снимка уже нет на сцене` : ""}. Герои, появившиеся после снимка, сохранят текущее зрение.</li></ul><p>Лампы и стены не удаляются.</p>`,
      rejectClose: false
    });
    if (!ok || !isBattleGM()) return;
    const old = scene.getFlag(MODULE_ID, "lighting");
    if (!old) return ui.notifications.warn("Нет сохранённого освещения.");
    await scene.update({
      tokenVision: old.tokenVision,
      environment: {
        darknessLevel: old.darkness,
        globalLight: { enabled: old.global }
      }
    });
    for (const [type, list, docs] of [
      ["Wall", old.doors ?? [], scene.walls],
      ["Token", old.sight ?? [], scene.tokens]
    ]) {
      const updates = list.filter(u => docs.has(u._id));
      if (updates.length) await scene.updateEmbeddedDocuments(type, updates);
    }
    // Снимок — единственная запись исходного света: удаляем его только после проверки.
    const missed = notRestored(scene, old);
    if (missed.length)
      return ui.notifications.warn(
        `Свет возвращён не полностью (${missed.join(", ")}). Снимок сохранён: ${lockHint(scene)} и повторите сброс.`
      );
    await scene.unsetFlag(MODULE_ID, "lighting");
    ui.notifications.info("Освещение сцены сброшено.");
  });
}
