// Места за столом: число мест, расстановка героев и штампы «Принят».
import { HERO_SIZE, SEAL_SIZE, planSeals, slotIndexOf } from "../seals.mjs";
import { IDS, MODULE_ID, isHeroActor, loadIds } from "../shared.mjs";
import { getSlots, isActiveGM, onlyOnce, place } from "./common.mjs";

// Смена числа мест: фон и слоты выбранного варианта, герои пересаживаются на новые слоты, печати пересчитываются.
let sealsSuspended = false;
export async function setPlayerCount(n) {
  if (!isActiveGM("Изменить число мест может только ведущий.")) return;
  const ids = await loadIds();
  const variants = ids.landingVariants ?? {};
  const max = Object.keys(variants).length || 6;
  const count = Math.min(max, Math.max(1, Math.round(Number(n)) || 0));
  const variant = variants[count];
  const scene = game.scenes.get(ids.sceneLanding);
  if (!variant || !scene)
    return ui.notifications.warn(
      "Стартовая сцена или вариант раскладки не найдены: сначала загрузите сцену."
    );
  const table = scene.levels?.contents?.[0] ?? scene;
  // То же число мест: пересадка только сняла бы штампы. Сразу после импорта флагов ещё нет, тогда идём дальше.
  if (
    scene.getFlag(MODULE_ID, "players") === count &&
    table.background?.src === variant.image &&
    JSON.stringify(scene.getFlag(MODULE_ID, "slots")) ===
      JSON.stringify(variant.slots)
  ) {
    await syncSeals();
    return ui.notifications.info(
      `Стартовая сцена: мест уже ${count}, ничего не изменено.`
    );
  }
  sealsSuspended = true;
  try {
    // начатый пересчёт ещё пишет позиции по старым местам
    await sealPass;
    const grid = scene.grid.size;
    const oldSlots = getSlots(scene);
    const all = scene.tokens.contents;
    const seals = all.filter(t => t.getFlag(MODULE_ID, "seal")).map(t => t.id);
    // Все токены героев: сначала сидевшие на досье (по порядку старых мест), затем отложенные ранее.
    const heroes = all
      .filter(t => !t.getFlag(MODULE_ID, "seal") && isHeroActor(t.actor))
      .map(t => ({ t, i: slotIndexOf(place(t), oldSlots, grid) }));
    const ordered = [
      ...heroes.filter(e => e.i >= 0).sort((a, b) => a.i - b.i),
      ...heroes.filter(e => e.i < 0)
    ].map(e => e.t);
    if (seals.length) await scene.deleteEmbeddedDocuments("Token", seals);
    // Фон (уровень сцены в v14) и флаги со слотами.
    const level = scene.levels?.contents?.[0];
    if (level) await level.update({ "background.src": variant.image });
    else await scene.update({ "background.src": variant.image });
    await scene.update({
      [`flags.${MODULE_ID}.slots`]: variant.slots,
      [`flags.${MODULE_ID}.players`]: count
    });
    // Пересадка по порядку на слоты нового варианта; лишних кладём маленькими токенами в ряд у нижнего края, без печати и блокировки.
    const updates = [];
    let parked = 0;
    ordered.forEach((t, k) => {
      const slot = variant.slots[k];
      if (slot)
        updates.push({
          _id: t.id,
          x: Math.round(slot.x - (HERO_SIZE * grid) / 2),
          y: Math.round(slot.y - (HERO_SIZE * grid) / 2),
          width: HERO_SIZE,
          height: HERO_SIZE,
          rotation: 0
        });
      else {
        const x = parked < 4 ? 40 + parked * 110 : 1500 + (parked - 4) * 110;
        updates.push({
          _id: t.id,
          x,
          y: scene.height - grid - 20,
          width: 1,
          height: 1,
          rotation: 0,
          locked: false
        });
        parked++;
      }
    });
    if (updates.length) await scene.updateEmbeddedDocuments("Token", updates);
    if (parked)
      ui.notifications.warn(
        `Мест в досье: ${count}, героев больше. Лишних токенов: ${parked}, они стоят внизу сцены без штампа. Увеличьте число мест, и они вернутся в досье.`
      );
  } finally {
    sealsSuspended = false;
  }
  await syncSeals();
  ui.notifications.info(`Стартовая сцена: мест ${count}.`);
}

// Поставить токены героев (актёры с владельцем-игроком) на свободные досье.
export async function placeHeroes() {
  if (!isActiveGM("Расставить героев может только ведущий.")) return;
  return onlyOnce("place", placeHeroesOnce);
}

async function placeHeroesOnce() {
  const ids = await loadIds();
  const scene = game.scenes.get(ids.sceneLanding);
  if (!scene)
    return ui.notifications.warn(
      "Стартовая сцена не найдена: сначала загрузите её."
    );
  const slots = getSlots(scene);
  const heroes = game.actors.filter(isHeroActor);
  if (!heroes.length)
    return ui.notifications.warn("В мире нет героев, принадлежащих игрокам.");
  const grid = scene.grid.size;
  const level = scene.levels?.contents?.[0]?.id ?? scene.initialLevel ?? null;
  const taken = new Set(scene.tokens.map(t => t.actorId));
  const free = slots.filter(
    sl =>
      !scene.tokens.some(doc => {
        const t = place(doc);
        return (
          Math.abs(t.x + (t.width * grid) / 2 - sl.x) < 60 &&
          Math.abs(t.y + (t.height * grid) / 2 - sl.y) < 60
        );
      })
  );
  const data = [];
  for (const actor of heroes) {
    if (taken.has(actor.id)) continue;
    const slot = free.shift();
    if (!slot) {
      ui.notifications.warn(
        `Свободных досье больше нет: на сцене мест ${slots.length}. Измените число мест макросом «Изменить число мест».`
      );
      break;
    }
    const t = (await actor.getTokenDocument({})).toObject();
    delete t._id;
    data.push({
      ...t,
      name: actor.name,
      actorId: actor.id,
      rotation: 0,
      width: HERO_SIZE,
      height: HERO_SIZE,
      x: Math.round(slot.x - (HERO_SIZE * grid) / 2),
      y: Math.round(slot.y - (HERO_SIZE * grid) / 2),
      ...(level ? { level } : {})
    });
  }
  if (data.length) await scene.createEmbeddedDocuments("Token", data);
  ui.notifications.info(`Стартовая сцена: расставлено героев ${data.length}.`);
}

// Диалог макроса «Изменить число мест» (ведущий).
export async function setPlayersDialog() {
  if (!isActiveGM("Изменить число мест может только ведущий.")) return;
  return onlyOnce("players", async () => {
    const ids = await loadIds();
    const current = Math.min(
      6,
      Math.max(
        1,
        Number(
          game.scenes.get(ids.sceneLanding)?.getFlag(MODULE_ID, "players")
        ) || 6
      )
    );
    const result = await foundry.applications.api.DialogV2.prompt({
      window: { title: "Изменить число мест", icon: "fa-solid fa-user-secret" },
      content: `<div class="bsk-qol-form"><div class="form-group"><label for="bsk-players-count">Сколько игроков (1–6)</label><div class="form-fields"><input id="bsk-players-count" type="number" name="players" min="1" max="6" step="1" value="${current}" required autofocus aria-describedby="bsk-players-note"></div></div><p id="bsk-players-note" class="bsk-fine">Фон и досье сменятся у всех. Лишние герои встанут внизу сцены без штампа. Esc или закрытие окна ничего не меняют.</p></div>`,
      ok: {
        label: "Применить",
        icon: "fa-solid fa-check",
        callback: (ev, button) =>
          new foundry.applications.ux.FormDataExtended(button.form).object
            .players
      },
      rejectClose: false
    });
    if (result && game.user.isGM) await setPlayerCount(Number(result));
  });
}

// Штампы: когда герой встал на слот, рядом появляется штамп «Принят» (токен без актёра, заперт).
let sealBusy = false;
let sealAgain = false;
let sealPass = null;
function syncSeals() {
  if (!game.users.activeGM?.isSelf) return;
  if (sealsSuspended) return;
  if (sealBusy) {
    sealAgain = true;
    return;
  }
  sealBusy = true;
  return (sealPass = runSealPass());
}

async function runSealPass() {
  try {
    do {
      sealAgain = false;
      const ids = await loadIds();
      const scene = game.scenes.get(ids.sceneLanding);
      const slots = getSlots(scene);
      if (!scene || !slots.length) return;
      const grid = scene.grid.size;
      const all = scene.tokens.contents;
      const seals = all
        .filter(t => t.getFlag(MODULE_ID, "seal"))
        .map(t => {
          const p = place(t);
          return {
            id: t.id,
            heroId: t.getFlag(MODULE_ID, "seal"),
            x: p.x,
            y: p.y
          };
        });
      const heroes = all
        .filter(t => !t.getFlag(MODULE_ID, "seal") && isHeroActor(t.actor))
        .map(place);
      const plan = planSeals(heroes, seals, slots, grid);
      const level =
        scene.levels?.contents?.[0]?.id ?? scene.initialLevel ?? null;
      if (plan.remove.length)
        await scene.deleteEmbeddedDocuments("Token", plan.remove);
      const free = plan.release
        .filter(id => scene.tokens.has(id))
        .map(id => ({ _id: id, locked: false }));
      if (free.length) await scene.updateEmbeddedDocuments("Token", free);
      if (plan.move.length)
        await scene.updateEmbeddedDocuments(
          "Token",
          plan.move.map(m => ({ _id: m.id, x: m.x, y: m.y }))
        );
      if (plan.create.length) {
        await scene.createEmbeddedDocuments(
          "Token",
          plan.create.map(c => ({
            name: "Штамп",
            texture: { src: `modules/${MODULE_ID}/assets/landing/seal.webp` },
            width: SEAL_SIZE,
            height: SEAL_SIZE,
            x: c.x,
            y: c.y,
            locked: true,
            sort: 100000,
            hidden: false,
            disposition: 0,
            displayName: 0,
            flags: { [MODULE_ID]: { seal: c.heroId } },
            ...(level ? { level } : {})
          }))
        );
      }
      const fresh = new Set(plan.create.map(c => c.heroId));
      const placed = plan.align.map(al => ({
        _id: al.id,
        x: al.x,
        y: al.y,
        width: HERO_SIZE,
        height: HERO_SIZE,
        rotation: 0,
        ...(fresh.has(al.id) ? { locked: true, displayName: 0 } : {})
      }));
      for (const id of fresh)
        if (!placed.some(p => p._id === id))
          placed.push({ _id: id, locked: true, displayName: 0 });
      if (placed.length) await scene.updateEmbeddedDocuments("Token", placed);
    } while (sealAgain && !sealsSuspended);
  } catch (err) {
    console.error(`${MODULE_ID} | не удалось обновить штампы`, err);
  } finally {
    sealBusy = false;
  }
}

let soon = null;
export function syncSealsSoon() {
  clearTimeout(soon);
  soon = setTimeout(syncSeals, 150);
}

export async function onLandingToken(token) {
  if (
    !game.users.activeGM?.isSelf ||
    (IDS && token.parent?.id !== IDS.sceneLanding)
  )
    return;
  if (token.getFlag?.(MODULE_ID, "seal")) return;
  const ids = await loadIds();
  if (token.parent?.id !== ids.sceneLanding) return;
  syncSeals();
  // повторный проход: к концу перемещения/создания данные токена уже окончательные
  setTimeout(syncSeals, 400);
}
