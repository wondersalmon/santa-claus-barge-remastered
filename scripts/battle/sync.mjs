// Связь героев боя с токенами палубы и перенос состояния жителей между картами.
import { MODULE_ID, battleFlag, isHeroActor } from "../shared.mjs";
import { reportGM } from "./common.mjs";

export const stateKeys = ["immune", "puzzle"];
export function heroState(token) {
  return Object.fromEntries(
    stateKeys
      .map(k => [k, token?.getFlag(MODULE_ID, k)])
      .filter(([, v]) => v != null)
  );
}

// Во время анимации поля токена промежуточные, конечная точка лежит в _source.
export const at = t => t._source ?? t;
// Служебный перенос: без анимации и без остановки на стенах и закрытых дверях.
// Передавай копию: Foundry дописывает в параметры данные перемещения, и повторная запись того же токена с тем же объектом падает.
export const MOVE = {
  animate: false,
  constrainOptions: { ignoreWalls: true, ignoreCost: true }
};

// Связь «герой боя → токен палубы» хранит боевая сцена: её меняет только ведущий, а флаги токена доступны владельцу.
// Без записи (вход в бой прервался) флаг токена годится, если это тот же актёр либо если токеном палубы
// владеют все игроки героя: «Дикий облик» меняет актёра на карте боя, а подделка достанет только до своих токенов.
const sameActor = (h, t) =>
  t.actorId === h.actorId && !!t.actorLink === !!h.actorLink;
function sameOwners(h, t) {
  const owns = (actor, u) => !!actor?.testUserPermission?.(u, "OWNER");
  const owners = game.users.filter(u => !u.isGM && owns(h.actor, u));
  return owners.length > 0 && owners.every(u => owns(t.actor, u));
}
export const sameHero = (h, t) => !!t && (sameActor(h, t) || sameOwners(h, t));
export function deckLink(battle, h, deck = null) {
  const links = battle.getFlag(MODULE_ID, "links") ?? {};
  if (h.id in links) return links[h.id] || null;
  const id = h.getFlag(MODULE_ID, "deckToken");
  if (!id) return null;
  const decks = deck ? [deck] : game.scenes.filter(s => !battleFlag(s));
  return decks.some(s => sameHero(h, s.tokens.get(id))) ? id : null;
}
export const returnKeyOf = (battle, h) => battle.id + "." + h.id;
// Копия, которую оставил на палубе прерванный возврат этого же героя.
export const isReturnCopy = (battle, h, t) =>
  sameHero(h, t) &&
  t.getFlag(MODULE_ID, "returnKey") === returnKeyOf(battle, h);
export const heroesOf = battle =>
  battle.tokens.filter(t => t.getFlag(MODULE_ID, "hero"));

// Палуба, с которой начат бой. Без записи ищем единственную палубу со связанными токенами, иначе null.
export function originDeck(battle, ids) {
  const recorded = battle.getFlag(MODULE_ID, "origin");
  if (recorded) return game.scenes.get(recorded) ?? null;
  const heroes = heroesOf(battle);
  const found = [ids.sceneLower, ids.sceneUpper]
    .map(id => game.scenes.get(id))
    .filter(
      deck =>
        deck &&
        heroes.some(h => {
          const id = deckLink(battle, h, deck);
          return (
            (id && deck.tokens.has(id)) ||
            deck.tokens.some(t => isReturnCopy(battle, h, t))
          );
        })
    );
  return found.length === 1 ? found[0] : null;
}

// Эффекты областей (например, антимагия) кончаются, когда токен покидает сцену. Система снимает их только при выходе из области.
export function dropRegionEffects(data, scene) {
  const prefix = "Scene." + scene?.id + ".Region.";
  const fromRegion = origin =>
    typeof origin === "string" && origin.startsWith(prefix);
  const effects = data?.delta?.effects;
  if (Array.isArray(effects))
    data.delta.effects = effects.filter(
      e => !fromRegion(e.origin) && !fromRegion(e.system?.origin?.behavior)
    );
  return data;
}

export const isHeroToken = t => isHeroActor(t.actor);

// Метка жителя на токене героя недействительна: её мог поставить владелец, чтобы подменить обитателя комнаты.
const mob = t => (isHeroToken(t) ? undefined : t.getFlag(MODULE_ID, "mob"));
// У постоянных обитателей общий ключ на обеих картах, но свои ID документов.
export async function mirror(from, to, room, dx, dy) {
  const updates = [];
  const members = from.tokens.filter(
    t => mob(t) && t.getFlag(MODULE_ID, "room") === room
  );
  if (!members.length) return { updated: 0, failed: [] };
  const byKey = new Map(to.tokens.filter(t => mob(t)).map(t => [mob(t), t]));
  for (const t of members) {
    const other = byKey.get(mob(t));
    if (!other) continue;
    const data = dropRegionEffects(t.toObject(), from);
    const delta = data.delta ?? {};
    delete delta._id;
    const x = at(t).x + dx,
      y = at(t).y + dy;
    const fits =
      x >= 0 &&
      y >= 0 &&
      x + t.width * to.grid.size <= to.width &&
      y + t.height * to.grid.size <= to.height;
    const current = other.toObject();
    const update = { _id: other.id };
    for (const k of [
      "actorId",
      "name",
      "width",
      "height",
      "hidden",
      "disposition"
    ])
      if (current[k] !== data[k]) update[k] = data[k];
    if (fits && (x !== at(other).x || y !== at(other).y))
      Object.assign(update, { x, y });
    if (JSON.stringify(data.texture) !== JSON.stringify(current.texture))
      update.texture = data.texture;
    if (current.delta) delete current.delta._id;
    if (JSON.stringify(delta) !== JSON.stringify(current.delta ?? {}))
      update.delta = delta;
    if (
      !!t.getFlag(MODULE_ID, "absorbed") !==
      !!other.getFlag(MODULE_ID, "absorbed")
    ) {
      const flags = current.flags ?? {};
      update.flags = {
        ...flags,
        [MODULE_ID]: {
          ...flags[MODULE_ID],
          absorbed: !!t.getFlag(MODULE_ID, "absorbed")
        }
      };
    }
    if (Object.keys(update).length > 1) updates.push(update);
  }
  // Поля заменяются целиком: слияние оставило бы снятые эффекты и потраченные предметы.
  if (updates.length)
    await to.updateEmbeddedDocuments("Token", updates, {
      recursive: false,
      ...MOVE
    });
  const failed = updates
    .filter(u => {
      const t = to.tokens.get(u._id);
      return (
        !t ||
        ["x", "y", "hidden", "actorId"].some(k => k in u && at(t)[k] !== u[k])
      );
    })
    .map(u => to.tokens.get(u._id)?.name ?? u._id);
  return { updated: updates.length, failed };
}
// Ведущий узнаёт о жителях, чьё состояние не записалось. Переход из-за них не отменяется.
export function reportMirror(result, scene) {
  if (!result.failed.length) return;
  ui.notifications.warn(
    "Не все жители комнаты обновлены. Подробности в личном сообщении ведущему."
  );
  reportGM(
    `Жители на сцене «${scene.name}»`,
    "перенос состояния жителей",
    ["Не обновлены: " + result.failed.join(", ") + "."],
    "сверьте их положение и хиты вручную, проверьте модули, которые отменяют изменение токенов."
  );
}
