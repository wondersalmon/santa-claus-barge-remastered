// Возврат на палубу: подготовка, запись и восстановление после прерванной записи.
import { MODULE_ID, battleFlag, isBattleGM, loadIds } from "../shared.mjs";
import {
  pickScene,
  reportGM,
  unfinishedBattles,
  uniqueNames
} from "./common.mjs";
import {
  MOVE,
  at,
  deckLink,
  dropRegionEffects,
  heroState,
  mirror,
  originDeck,
  reportMirror,
  returnKeyOf,
  sameHero,
  stateKeys
} from "./sync.mjs";

let endingBattle = false;
export async function endBattle() {
  if (!isBattleGM()) return;
  if (endingBattle) return;
  endingBattle = true;
  try {
    return await endBattleOnce();
  } finally {
    endingBattle = false;
  }
}

// Возврат из указанной комнаты без её открытия (окно управления). Общая блокировка с endBattle.
export async function returnFromBattle(sceneId) {
  if (!isBattleGM()) return;
  if (endingBattle) return;
  const battle = game.scenes.get(sceneId);
  if (!battleFlag(battle))
    return ui.notifications.warn("Эта сцена не боевая карта комнаты.");
  endingBattle = true;
  try {
    return await endBattleOnce(battle);
  } finally {
    endingBattle = false;
  }
}

// Открыта не боевая карта: предлагаем выбрать один из незавершённых боёв. false — отмена.
async function pickUnfinished() {
  const list = unfinishedBattles().map(b => b.scene);
  if (!list.length) return null;
  const pick = await pickScene(
    "Вернуться на палубу",
    "Выберите незавершённый бой, из которого вернуть героев.",
    list,
    "Вернуть героев"
  );
  if (!pick || !isBattleGM()) return false;
  const battle = game.scenes.get(pick);
  return battleFlag(battle) ? battle : null;
}

// Индекс палубы за один проход: ключ возврата (со всеми дублями по порядку) и актёр.
function indexDeck(deck) {
  const byKey = new Map(),
    byActor = new Map();
  const add = (map, k, t) => {
    const list = map.get(k);
    if (list) list.push(t);
    else map.set(k, [t]);
  };
  for (const t of deck.tokens) {
    const k = t.getFlag(MODULE_ID, "returnKey");
    if (k != null) add(byKey, k, t);
    add(byActor, t.actorId, t);
  }
  return { byKey, byActor };
}

// Подготовка: подбор токенов палубы и списки записей. Документы не меняются.
function planReturn(battle, deck, ids) {
  const { ox, oy } = battleFlag(battle);
  const deckLevel = deck.levels?.contents?.[0]?.id ?? deck.initialLevel ?? null;
  const heroes = battle.tokens.filter(t => t.getFlag(MODULE_ID, "hero"));
  const update = [];
  const create = [];
  const replaced = [];
  const transfers = new Map();
  const originalIds = new Map();
  const index = indexDeck(deck);
  // токены палубы, уже закреплённые за кем-то из героев боя
  const claimed = new Set(
    heroes.map(h => deckLink(battle, h, deck)).filter(Boolean)
  );
  for (const h of heroes) {
    let pos = { x: Math.round(at(h).x + ox), y: Math.round(at(h).y + oy) };
    const sourceId = deckLink(battle, h, deck);
    const key = returnKeyOf(battle, h);
    if (sourceId) originalIds.set(key, sourceId);
    const [prior, ...stale] = (index.byKey.get(key) ?? []).filter(t =>
      sameHero(h, t)
    );
    replaced.push(...stale.map(t => t.id));
    const source = prior ?? (sourceId ? deck.tokens.get(sourceId) : null);
    if (prior && sourceId && deck.tokens.has(sourceId) && prior.id !== sourceId)
      replaced.push(sourceId);
    // без запомненного токена ищем свободный токен того же актёра с тем же типом связи
    const there =
      source ??
      (index.byActor.get(h.actorId) ?? []).find(
        t => t.actorLink === h.actorLink && !claimed.has(t.id)
      );
    if (deck.id === ids.sceneUpper) {
      if (there) pos = { x: at(there).x, y: at(there).y };
      else {
        const g = deck.grid.size;
        const choices = Array.from({ length: 60 }, (_, i) => ({
          x: (24 + (i % 12)) * g,
          y: (46 + Math.floor(i / 12)) * g
        }));
        pos = choices.find(
          p =>
            ![...deck.tokens.contents, ...create].some(
              t =>
                p.x < t.x + t.width * g &&
                p.x + h.width * g > t.x &&
                p.y < t.y + t.height * g &&
                p.y + h.height * g > t.y
            )
        );
        if (!pos) return { error: "Нет свободного места на верхней палубе." };
      }
    }
    if (there) claimed.add(there.id);
    const state = heroState(h);
    if (there && !h.actorLink && !there.actorLink) {
      // несвязанный герой: токен палубы пересоздаётся с состоянием из боя (частичное обновление не убрало бы потраченные эффекты и предметы)
      const t = there.toObject();
      delete t._id;
      t.delta = dropRegionEffects(h.toObject(), battle).delta;
      if (t.delta) delete t.delta._id;
      const flags = (t.flags[MODULE_ID] ??= {});
      for (const k of stateKeys) delete flags[k];
      Object.assign(flags, state, { returnKey: key });
      transfers.set(key, there.id);
      create.push({ ...t, ...pos });
      replaced.push(there.id);
    } else if (there && h.actorLink) {
      const row = { _id: there.id, ...pos };
      for (const k of stateKeys) {
        if (k in state) row["flags." + MODULE_ID + "." + k] = state[k];
        else if (there.getFlag(MODULE_ID, k) != null)
          row["flags." + MODULE_ID + ".-=" + k] = null;
      }
      update.push(row);
    } else {
      const t = dropRegionEffects(h.toObject(), battle);
      delete t._id;
      if (t.delta) delete t.delta._id;
      (t.flags ??= {})[MODULE_ID] = { ...state, returnKey: key };
      transfers.set(key, null);
      create.push({ ...t, ...pos, ...(deckLevel ? { level: deckLevel } : {}) });
    }
  }
  return { heroes, update, create, replaced, transfers, originalIds };
}

// Строка обновления связанного героя что-то меняет (идентичные записи пропускаем, проверка остаётся).
function rowChanges(token, row) {
  if (!token || at(token).x !== row.x || at(token).y !== row.y) return true;
  return stateKeys.some(k => {
    const set = "flags." + MODULE_ID + "." + k;
    if (set in row) return token.getFlag(MODULE_ID, k) !== row[set];
    return (
      "flags." + MODULE_ID + ".-=" + k in row &&
      token.getFlag(MODULE_ID, k) != null
    );
  });
}

// Восстановление: удаляем только те копии, для которых исходник ещё существует.
async function restoreReturn(deck, staged, lighting) {
  const undo = [...staged.keys()].filter(id => deck.tokens.has(staged.get(id)));
  try {
    if (undo.length) await deck.deleteEmbeddedDocuments("Token", undo);
    if (undo.length && lighting?.sight?.length) {
      const sight = deck
        .getFlag(MODULE_ID, "lighting")
        .sight.map(row =>
          undo.includes(row._id) && !deck.tokens.has(row._id)
            ? { ...row, _id: staged.get(row._id) }
            : row
        );
      await deck.setFlag(MODULE_ID, "lighting", { ...lighting, sight });
    }
  } catch (rollbackError) {
    console.error(MODULE_ID, rollbackError);
  }
  return staged.size - undo.filter(id => !deck.tokens.has(id)).length;
}

// Применение на палубе. false — создание отменено и откатано; исключение — откат выполнен.
async function applyReturn(deck, plan, report) {
  const { create, update, replaced, transfers, originalIds } = plan;
  // Отмена в preCreateToken может вернуть неполный список без исключения.
  const staged = new Map();
  const lighting = deck.getFlag(MODULE_ID, "lighting");
  let stage = "создание копий героев на палубе";
  try {
    if (create.length) {
      const copies = await deck.createEmbeddedDocuments("Token", create);
      const byKey = new Map(
        copies.map(t => [t.getFlag(MODULE_ID, "returnKey"), t])
      );
      if (
        copies.length !== create.length ||
        [...transfers.keys()].some(k => !byKey.has(k))
      ) {
        if (copies.length)
          await deck.deleteEmbeddedDocuments(
            "Token",
            copies.map(t => t.id)
          );
        report(
          stage,
          [
            `Создано копий: ${copies.length} из ${create.length}, все удалены при откате.`
          ],
          0
        );
        ui.notifications.error(
          "Не все герои созданы. Бой сохранён. Повторите возврат на палубу."
        );
        return false;
      }
      // Сохраняем соответствие до удаления. При прерывании returnKey связывает копию с героем боя.
      for (const [key, old] of transfers) staged.set(byKey.get(key).id, old);
      if (lighting?.sight?.length) {
        stage = "перенос настроек зрения";
        const ids = new Map(
          [...transfers].map(([key, old]) => [old, byKey.get(key).id])
        );
        for (const [key, old] of originalIds)
          if (byKey.has(key)) ids.set(old, byKey.get(key).id);
        const sight = lighting.sight.map(row => ({
          ...row,
          _id: ids.get(row._id) ?? row._id
        }));
        if (sight.some((row, i) => row._id !== lighting.sight[i]._id)) {
          await deck.setFlag(MODULE_ID, "lighting", { ...lighting, sight });
          if (
            deck
              .getFlag(MODULE_ID, "lighting")
              .sight.some((row, i) => row._id !== sight[i]?._id)
          )
            throw new Error("Не удалось перенести настройки зрения");
        }
      }
    }
    if (update.length) {
      stage = "обновление связанных героев";
      const writes = update.filter(row =>
        rowChanges(deck.tokens.get(row._id), row)
      );
      if (writes.length)
        await deck.updateEmbeddedDocuments("Token", writes, { ...MOVE });
      // Foundry пропускает и отменённые, и неизменившиеся документы.
      for (const row of update) {
        const token = deck.tokens.get(row._id);
        if (
          !token ||
          at(token).x !== row.x ||
          at(token).y !== row.y ||
          stateKeys.some(
            k =>
              (token.getFlag(MODULE_ID, k) ?? null) !==
              (row["flags." + MODULE_ID + "." + k] ?? null)
          )
        )
          throw new Error("Не все изменения героев сохранены");
      }
    }
    if (replaced.length) {
      stage = "удаление прежних токенов палубы";
      await deck.deleteEmbeddedDocuments("Token", replaced);
    }
    if (replaced.some(id => deck.tokens.has(id)))
      throw new Error("Не все исходные токены удалены");
    return true;
  } catch (error) {
    const kept = await restoreReturn(deck, staged, lighting);
    report(
      stage,
      [
        kept
          ? `Копий на палубе сохранено: ${kept}, они будут использованы при повторе.`
          : "Изменения на палубе откатаны."
      ],
      0
    );
    ui.notifications.error(
      "Замена токенов прервана. Бой сохранён. Повторите возврат."
    );
    throw error;
  }
}

// Зоны Распределителя на карте законченного боя. Чужие области и области без метки модуля не трогаем.
async function clearZones(battle) {
  const zones = Array.from(battle.regions ?? []).filter(r =>
    r.getFlag(MODULE_ID, "zone")
  );
  if (!zones.length) return;
  try {
    await battle.deleteEmbeddedDocuments(
      "Region",
      zones.map(r => r.id)
    );
  } catch (error) {
    console.error(MODULE_ID, error);
    ui.notifications.warn(
      `Зоны Распределителя остались на карте «${battle.name}». Удалите их вручную.`
    );
  }
}

async function endBattleOnce(scene) {
  const ids = await loadIds();
  let battle =
    scene ??
    unfinishedBattles().find(b => b.scene.id === canvas.scene?.id)?.scene;
  if (!battle && scene === undefined) {
    battle = await pickUnfinished();
    if (battle === false) return;
  }
  if (
    !battle ||
    !isBattleGM() ||
    !unfinishedBattles().some(b => b.scene.id === battle.id)
  )
    return ui.notifications.warn(
      "На этой карте нет незавершённого боя. Возвращать героев не требуется."
    );
  let deck = originDeck(battle, ids);
  if (!deck && !battle.getFlag(MODULE_ID, "origin")) {
    const decks = [ids.sceneLower, ids.sceneUpper]
      .map(id => game.scenes.get(id))
      .filter(Boolean);
    const pick = await pickScene(
      "Вернуться на палубу",
      "Не записано, с какой палубы начат этот бой. Выберите, куда вернуть героев.",
      decks,
      "Вернуть героев",
      "Палуба"
    );
    if (!pick || !isBattleGM()) return;
    deck = game.scenes.get(pick);
  }
  if (!deck)
    return ui.notifications.warn("Палуба, с которой начат бой, не найдена.");
  const { ox, oy } = battleFlag(battle);
  const plan = planReturn(battle, deck, ids);
  if (plan.error) return ui.notifications.warn(plan.error);
  const { heroes } = plan;
  const action = `откройте «Управление приключением» или карту «${battle.name}» и снова выберите «Вернуться на палубу». Уже перенесённые герои не продублируются.`;
  const report = (stage, lines, done) => {
    const left = heroes.filter(t => battle.tokens.has(t.id));
    const names = uniqueNames(left);
    reportGM(
      `Возврат из «${battle.name}» прерван`,
      stage,
      [
        `Перенесено героев: ${done}. Осталось на карте боя: ${left.length}.`,
        ...(names.length ? ["Не перенесены: " + names.join(", ") + "."] : []),
        ...lines
      ],
      action
    );
  };
  if (!(await applyReturn(deck, plan, report))) return;
  // Зоны снимаются раньше героев: удаление токена внутри антимагии система встречает ошибкой.
  await clearZones(battle);
  if (heroes.length) {
    await battle.deleteEmbeddedDocuments(
      "Token",
      heroes.map(t => t.id)
    );
    if (heroes.some(t => battle.tokens.has(t.id))) {
      report(
        "удаление героев с карты боя",
        [],
        heroes.filter(t => !battle.tokens.has(t.id)).length
      );
      return ui.notifications.error("Возврат прерван. Повторите его.");
    }
  }
  const lower = game.scenes.get(ids.sceneLower);
  if (lower)
    reportMirror(
      await mirror(battle, lower, battleFlag(battle).room, ox, oy),
      lower
    );
  await battle.unsetFlag(MODULE_ID, "links");
  await battle.unsetFlag(MODULE_ID, "origin");
  await deck.activate();
  ui.notifications.info(
    `Возвращение на палубу: перенесено героев ${heroes.length}.`
  );
}
