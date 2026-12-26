// Вход в бой: герои переходят с палубы на карту комнаты.
import { MODULE_ID, battleFlag, esc, isBattleGM, loadIds } from "../shared.mjs";
import { battleScenes, pickScene, reportGM, uniqueNames } from "./common.mjs";
import { pickSpot } from "./spots.mjs";
import {
  at,
  deckLink,
  dropRegionEffects,
  heroState,
  heroesOf,
  isHeroToken,
  isReturnCopy,
  mirror,
  originDeck,
  reportMirror
} from "./sync.mjs";

// Персонажи, назначенные игрокам (запас на случай, когда на палубе нет токенов героев).
function assignedHeroes() {
  return [
    ...new Set(
      game.users
        .filter(u => !u.isGM && u.character?.type === "character")
        .map(u => u.character)
    )
  ];
}

// Кто идёт в бой: токены на палубе, а если их там нет, персонажи, назначенные игрокам.
// null — идти некому или герои стоят на другой палубе, ведущий предупреждён.
function chooseHeroes(battle, deck, otherDeck) {
  const deckHeroes = deck?.tokens.filter(isHeroToken) ?? [];
  if (!deckHeroes.length) {
    if (otherDeck?.tokens.some(isHeroToken)) {
      ui.notifications.warn(
        "Герои находятся на другой палубе. Откройте её и повторите запуск боя."
      );
      return null;
    }
  }
  // связанные токены одного актёра — один герой; несвязанные токены имеют собственное состояние
  const sources = deckHeroes.length
    ? deckHeroes
        .filter(
          (t, i) =>
            !t.actorLink ||
            deckHeroes.findIndex(
              o => o.actorLink && o.actorId === t.actorId
            ) === i
        )
        .map(token => ({ actor: token.actor, token }))
    : assignedHeroes().map(actor => ({ actor, token: null }));
  // несвязанный герой уже ведёт бой в другой комнате: второй копии не делаем, чтобы не потерять его состояние
  const busyElsewhere = new Set(
    battleScenes()
      .filter(b => b.id !== battle.id)
      .flatMap(b =>
        heroesOf(b).flatMap(h => [
          deckLink(b, h),
          ...(deck?.tokens.filter(t => isReturnCopy(b, h, t)).map(t => t.id) ??
            [])
        ])
      )
      .filter(Boolean)
  );
  for (let i = sources.length - 1; i >= 0; i--) {
    const { token } = sources[i];
    if (token && !token.actorLink && busyElsewhere.has(token.id)) {
      ui.notifications.warn(
        `«${token.name}» уже в бою в другой комнате: сначала вернитесь на палубу.`
      );
      sources.splice(i, 1);
    }
  }
  if (!sources.length) {
    ui.notifications.warn(
      "Нет героев: поставьте их токены на нижнюю палубу или назначьте игрокам персонажей."
    );
    return null;
  }
  return sources;
}

// Подготовка: данные токенов и места на карте боя. Документы не меняются. null — группе не хватило места.
async function planEntry(battle, deck, sources, present, upper) {
  const g = battle.grid.size;
  const { ox, oy, spots } = battleFlag(battle);
  // герои незавершённого боя остаются на карте со своим состоянием, добавляются только недостающие
  const isPresent = ({ actor, token }) =>
    present.some(p => {
      if (!token) return p.actorId === actor.id;
      // превращённый герой носит другого актёра, а после прерванного возврата на палубе стоит копия с новым ID: это тот же герой
      return (
        deckLink(battle, p, deck) === token.id ||
        isReturnCopy(battle, p, token) ||
        (token.actorLink && p.actorLink && p.actorId === token.actorId)
      );
    });

  const level = battle.levels?.contents?.[0]?.id ?? battle.initialLevel ?? null;
  const taken = battle.tokens.map(t => ({
    x: at(t).x,
    y: at(t).y,
    w: t.width * g,
    h: t.height * g
  }));
  const data = [];
  const crossed = [];
  for (const source of sources) {
    if (isPresent(source)) continue;
    const { actor, token } = source;
    // токен с палубы копируется вместе с delta (хиты, эффекты и предметы несвязанного героя)
    const t = token
      ? dropRegionEffects(token.toObject(), deck)
      : (await actor.getTokenDocument({})).toObject();
    delete t._id;
    if (t.delta) delete t.delta._id;
    const w = (t.width || 1) * g,
      h = (t.height || 1) * g;
    const original =
      token && !upper ? { x: at(token).x - ox, y: at(token).y - oy } : null;
    const spot = pickSpot(spots, w, h, taken, g, battle.walls, original);
    if (!spot) {
      ui.notifications.warn(
        "Нет места для всей группы в комнате. Освободите клетки или начните бой на палубе."
      );
      return null;
    }
    const pos = { x: spot.x, y: spot.y };
    if (spot.crossed) crossed.push(token?.name ?? actor.name);
    taken.push({ ...pos, w, h });
    data.push({
      ...t,
      name: token ? token.name : actor.name,
      actorId: token ? token.actorId : actor.id,
      ...pos,
      elevation: 0,
      disposition: 1,
      hidden: token?.hidden ?? false,
      ...(level ? { level } : {}),
      flags: {
        ...(t.flags ?? {}),
        [MODULE_ID]: {
          ...heroState(token),
          hero: true,
          deckToken: token?.id ?? null
        }
      }
    });
  }
  return { data, crossed };
}

// Запись исходной палубы, героев и их связей. false — вход отменён: палуба не записалась либо созданы не все герои, тогда созданные удалены.
async function writeEntry(
  battle,
  data,
  { originId, ongoing, present, mirrored }
) {
  // Палуба записывается до героев: обрыв на любом шаге оставляет бой, который можно продолжить или закончить.
  if (ongoing !== originId) {
    await battle.setFlag(MODULE_ID, "origin", originId);
    if (battle.getFlag(MODULE_ID, "origin") !== originId) {
      ui.notifications.error(
        "Не удалось записать исходную палубу. Герои не перенесены. Проверьте модули и повторите вход в бой."
      );
      return false;
    }
  }
  // Новый бой без единого героя не должен числиться незавершённым.
  const forgetOrigin = async () => {
    if (!ongoing && !heroesOf(battle).length)
      await battle.unsetFlag(MODULE_ID, "origin");
  };
  if (data.length) {
    let added;
    try {
      added = await battle.createEmbeddedDocuments("Token", data);
    } catch (error) {
      await forgetOrigin().catch(e => console.error(MODULE_ID, e));
      throw error;
    }
    if (added.length !== data.length) {
      if (added.length)
        await battle.deleteEmbeddedDocuments(
          "Token",
          added.map(t => t.id)
        );
      await forgetOrigin();
      reportGM(
        `Переход в «${battle.name}» отменён`,
        "создание героев на карте боя",
        [
          `Перенесено: 0 (создано и удалено при откате: ${added.length}). Осталось перенести: ${data.length}. Уже были на карте: ${present.length}.`,
          ...(uniqueNames(data).length
            ? ["Герои: " + uniqueNames(data).join(", ") + "."]
            : []),
          ...(mirrored.updated
            ? [
                `Жители комнаты уже обновлены по состоянию на палубе: ${mirrored.updated}. Это не откатывается.`
              ]
            : [])
        ],
        "проверьте модули, отменяющие создание токенов, и снова запустите «Бой в комнате» для этой комнаты. Дубликаты не появятся."
      );
      ui.notifications.error(
        "Не все герои созданы. Проверьте токены и повторите вход в бой."
      );
      return false;
    }
    await battle.setFlag(MODULE_ID, "links", {
      ...(battle.getFlag(MODULE_ID, "links") ?? {}),
      ...Object.fromEntries(
        added.map(t => [t.id, t.getFlag(MODULE_ID, "deckToken") ?? null])
      )
    });
  }
  return true;
}

let startingBattle = false;
export async function startBattle(sceneId) {
  if (!isBattleGM()) return;
  if (startingBattle) return;
  startingBattle = true;
  try {
    return await startBattleOnce(sceneId);
  } finally {
    startingBattle = false;
  }
}

async function startBattleOnce(sceneId) {
  const ids = await loadIds();
  const list = battleScenes().sort(
    (a, b) =>
      a.getFlag(MODULE_ID, "battle").room - b.getFlag(MODULE_ID, "battle").room
  );
  if (!list.length)
    return ui.notifications.warn(
      "Боевые карты не найдены: сначала импортируйте приключение."
    );
  if (!sceneId) {
    const pick = await pickScene(
      "Бой в комнате",
      "Выберите комнату. Герои с текущей палубы перейдут на карту боя, она станет активной у игроков.",
      list,
      "Начать бой"
    );
    if (!pick) return;
    sceneId = pick;
  }
  if (!isBattleGM()) return;
  const battle = game.scenes.get(sceneId);
  if (!battle || !battleFlag(battle))
    return ui.notifications.warn("Эта сцена не боевая карта комнаты.");
  const present = heroesOf(battle);
  const ongoing = battle.getFlag(MODULE_ID, "origin") ?? null;
  const origin =
    ongoing ?? (present.length ? originDeck(battle, ids)?.id : null);
  // Угадывать палубу нельзя: герои вернулись бы не туда, откуда пришли.
  if (present.length && !origin)
    return ui.notifications.warn(
      "На карте есть герои, но не записано, с какой палубы они пришли. Сначала выполните «Вернуться на палубу» и укажите палубу."
    );
  const upper = (origin ?? canvas.scene?.id) === ids.sceneUpper;
  const deck = game.scenes.get(upper ? ids.sceneUpper : ids.sceneLower);
  const { ox, oy, spots, room } = battleFlag(battle);
  if (!spots?.length)
    return ui.notifications.warn(
      "На этой карте нет данных о клетках комнаты. Сделайте копию мира и загрузите приключение повторно: «Управление приключением» → «Повторный импорт…». Токены на сценах приключения при этом удаляются."
    );
  const lower = game.scenes.get(ids.sceneLower);
  if (origin && deck?.id !== origin)
    return ui.notifications.warn("Продолжите бой с исходной палубы.");

  const sources = chooseHeroes(
    battle,
    deck,
    game.scenes.get(upper ? ids.sceneLower : ids.sceneUpper)
  );
  if (!sources) return;
  const plan = await planEntry(battle, deck, sources, present, upper);
  if (!plan) return;
  const { data, crossed } = plan;
  if (!isBattleGM()) return;
  // Герои без записи о палубе остались от прерванного входа: жители тогда уже перенесены.
  let mirrored = { updated: 0, failed: [] };
  if (!ongoing && !present.length && lower)
    mirrored = (await mirror(lower, battle, room, -ox, -oy)) ?? mirrored;
  reportMirror(mirrored, battle);
  const written = await writeEntry(battle, data, {
    originId: deck?.id ?? ids.sceneLower,
    ongoing,
    present,
    mirrored
  });
  if (!written) return;
  if (crossed.length)
    ui.notifications.warn(
      `Поперёк стены поставлены: ${crossed.map(esc).join(", ")}. Свободной площадки такого размера в комнате нет, поправьте положение вручную.`
    );
  await battle.activate();
  ui.notifications.info(
    present.length
      ? `Бой продолжен: добавлено героев ${data.length}, уже были на карте ${present.length}.`
      : `Бой начат: на карту перенесено героев ${data.length}.`
  );
}
