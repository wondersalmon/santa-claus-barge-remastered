import { pickSpot, isBattleGM, dropRegionEffects } from "./battle.mjs";
import { MODULE_ID, esc } from "./shared.mjs";

let plan,
  busy = false;
const warn = message => ui.notifications.warn(message);
// Метка жителя на токене героя игрока не считается: флаги своего токена может менять игрок.
const key = t =>
  t.actor?.type === "character" && t.actor.hasPlayerOwner
    ? undefined
    : t.flags?.[MODULE_ID]?.mob;

// Применяем готовые позиции в координатах выбранной сцены. При коллизии
// ищем место только внутри комнаты. Неполная группа не создаётся.
export function prepareGroup(data, room, target, scenes) {
  const row = data.rooms[room];
  if (
    !row ||
    !["deck", "battle"].includes(target) ||
    (!room && target !== "deck")
  )
    throw Error("Нет такой группы.");
  const battle = scenes.get(row.sceneId);
  const scene =
    target === "battle" ? battle : scenes.get(room ? data.lower : data.upper);
  const f = battle?.flags?.[MODULE_ID]?.battle;
  if (!scene || (room && f?.room !== room))
    throw Error("Сначала импортируйте карты приключения.");
  const dx = target === "deck" && room ? f.ox : 0,
    dy = target === "deck" && room ? f.oy : 0;
  const shift = ({ x, y }) => ({ x: x + dx, y: y + dy });
  const spots = (room ? f.spots : row.tokens).map(shift);
  const g = scene.grid.size;
  const taken = scene.tokens.map(t => ({
    x: t.x,
    y: t.y,
    w: g * t.width,
    h: g * t.height
  }));
  const existing = new Set(scene.tokens.map(key));
  const other = room && (target === "deck" ? battle : scenes.get(data.lower));
  const create = [],
    crossed = [];
  for (const t of row.tokens) {
    if (existing.has(key(t))) continue;
    const twin = other && other.tokens.find(q => key(q) === key(t));
    if (twin?.flags?.[MODULE_ID]?.away || twin?.flags?.[MODULE_ID]?.absorbed)
      continue;
    const raw = twin
      ? dropRegionEffects(twin.toObject(), other)
      : structuredClone(t);
    const w = g * raw.width,
      h = g * raw.height;
    const spot = pickSpot(spots, w, h, taken, g, scene.walls, shift(t));
    if (!spot)
      throw Error(
        "Нет места для всей группы. Освободите клетки или используйте другую карту."
      );
    const pos = { x: spot.x, y: spot.y };
    if (spot.crossed) crossed.push(raw.name);
    delete raw._id;
    if (raw.delta) delete raw.delta._id;
    taken.push({ ...pos, w, h });
    create.push({
      ...raw,
      ...pos,
      level:
        scene.initialLevel?.id ??
        scene.initialLevel ??
        scene.levels.contents[0].id
    });
  }
  return { scene, create, crossed };
}

// Сводка до записи: назначение, кто уже стоит, сколько добавится и какие исходные клетки заняты.
export function describeGroup(data, room, target, scenes) {
  const { scene, create, crossed } = prepareGroup(data, room, target, scenes);
  const row = data.rooms[room];
  const f = scenes.get(row.sceneId)?.flags?.[MODULE_ID]?.battle;
  const dx = target === "deck" && room ? f.ox : 0,
    dy = target === "deck" && room ? f.oy : 0;
  const g = scene.grid.size;
  const present = new Set(scene.tokens.map(key));
  const already = row.tokens.filter(t => present.has(key(t))).length;
  const planned = new Map(
    row.tokens.map(t => [key(t), { x: t.x + dx, y: t.y + dy }])
  );
  let moved = 0;
  const blockers = new Set();
  for (const c of create) {
    const p = planned.get(key(c));
    if (!p || (p.x === c.x && p.y === c.y)) continue;
    moved++;
    const w = g * c.width,
      h = g * c.height;
    for (const t of scene.tokens)
      if (
        p.x < t.x + g * t.width &&
        t.x < p.x + w &&
        p.y < t.y + g * t.height &&
        t.y < p.y + h
      )
        blockers.add(t.name);
  }
  return {
    scene,
    create,
    total: row.tokens.length,
    already,
    skipped: Math.max(0, row.tokens.length - already - create.length),
    hidden: create.filter(t => t.hidden).length,
    moved,
    crossed,
    blockers: [...blockers]
  };
}

// Предпросмотр только для ведущего: скрытые жители не попадают в чат.
async function confirmGroup(info, room, target) {
  const where =
    target === "deck"
      ? room
        ? "общая палуба"
        : "верхняя палуба, патруль"
      : "боевая карта комнаты №" + room;
  const busyCells = info.moved
    ? `<li>Исходные клетки заняты у ${info.moved}: участники встанут рядом в пределах комнаты.${info.blockers.length ? " Мешают: " + info.blockers.map(esc).join(", ") + "." : ""}</li>`
    : "<li>Исходные клетки свободны.</li>";
  return foundry.applications.api.DialogV2.wait({
    window: { title: "Быстрая расстановка • проверка" },
    classes: ["bsk-pick-dialog"],
    content: `<div class="bsk-deploy-summary">
   <p><strong>Назначение:</strong> «${esc(info.scene.name)}» (${where}).</p>
   <ul>
    <li>Уже на месте: ${info.already} из ${info.total}. Добавится: ${info.create.length}${info.hidden ? `, из них скрытых: ${info.hidden}` : ""}.</li>
    ${info.skipped ? `<li>Пропущено (в мастерской или поглощены): ${info.skipped}.</li>` : ""}
    ${busyCells}
    ${info.crossed.length ? `<li>Встанут поперёк стены, свободной площадки нет: ${info.crossed.map(esc).join(", ")}. Поправьте положение вручную.</li>` : ""}
   </ul>
   <p class="bsk-fine">Существующие и ручные токены не меняются. Повтор не добавит дубликатов.</p>
  </div>`,
    buttons: [
      {
        action: "ok",
        label: "Расставить",
        icon: "fa-solid fa-check",
        default: true,
        callback: () => true
      },
      {
        action: "cancel",
        label: "Отмена",
        icon: "fa-solid fa-xmark",
        callback: () => false
      }
    ],
    rejectClose: false
  });
}

async function place(room, target, preview) {
  if (preview) {
    const info = describeGroup(plan, room, target, game.scenes);
    if (!info.create.length)
      return ui.notifications.info(
        "Группа уже расставлена или в этой комнате нет постоянных обитателей."
      );
    if (!(await confirmGroup(info, room, target)) || !isBattleGM()) return;
    // состояние могло измениться, пока окно было открыто
    const again = prepareGroup(plan, room, target, game.scenes);
    if (
      again.scene !== info.scene ||
      again.create.length !== info.create.length
    )
      return warn("Состояние сцены изменилось. Откройте расстановку ещё раз.");
  }
  const { scene, create, crossed } = prepareGroup(
    plan,
    room,
    target,
    game.scenes
  );
  if (!create.length)
    return ui.notifications.info(
      "Группа уже расставлена или в этой комнате нет постоянных обитателей."
    );
  if (create.some(t => !game.actors.has(t.actorId)))
    return warn(
      "В мире отсутствуют актёры из плана. Проверьте импорт приключения."
    );
  const created = await scene.createEmbeddedDocuments("Token", create);
  if (crossed.length)
    warn(
      "Поперёк стены поставлены: " +
        crossed.map(n => foundry.utils.escapeHTML(String(n))).join(", ") +
        ". Поправьте положение вручную."
    );
  ui.notifications.info(
    `«${scene.name}» • добавлено ${created.length}, скрыто ${created.filter(t => t.hidden).length}.`
  );
}

// Программный вызов deploy(room,target) и кнопки журнала работают без диалога.
// Без аргументов (макрос) — выбор группы и предпросмотр.
export async function deploy(room, target) {
  if (!isBattleGM()) return;
  if (busy) return;
  busy = true;
  try {
    plan ??= await foundry.utils.fetchJsonWithTimeout(
      "modules/" + MODULE_ID + "/scripts/deployment.json"
    );
    const interactive = room == null;
    if (room == null) {
      const current = canvas.scene;
      const selected =
        current?.flags?.[MODULE_ID]?.battle?.room ??
        (current?.id === plan.upper ? 0 : 1);
      const options = Object.entries(plan.rooms)
        .filter(([, row]) => row.tokens.length)
        .map(
          ([k, row]) =>
            `<option value="${k}" ${+k === selected ? "selected" : ""}>${foundry.utils.escapeHTML(row.name)} (${row.tokens.length})</option>`
        )
        .join("");
      const pick = await foundry.applications.api.DialogV2.wait({
        window: { title: "Быстрая расстановка" },
        classes: ["bsk-pick-dialog"],
        content: `<label class="bsk-pick">Группа <select name="room">${options}</select></label>
     <label class="bsk-pick-check"><input name="deck" type="checkbox" ${current?.id === plan.lower ? "checked" : ""}> На общей палубе вместо боевой карты</label><p class="bsk-fine">Патруль появится только на верхней палубе. Перед записью будет показана сводка.</p>`,
        buttons: [
          {
            action: "ok",
            label: "Далее",
            icon: "fa-solid fa-arrow-right",
            default: true,
            callback: (_, b) => ({
              room: Number(b.form.elements.room.value),
              deck: b.form.elements.deck.checked
            })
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
      if (!pick) return;
      room = pick.room;
      target = !room || pick.deck ? "deck" : "battle";
    }
    if (!isBattleGM()) return;
    room = Number(room);
    if (!Number.isInteger(room) || room < 0) return warn("Нет такой группы.");
    target ??= room ? "battle" : "deck";
    await place(room, target, interactive);
  } catch (e) {
    console.error(MODULE_ID, e);
    warn(e.message);
  } finally {
    busy = false;
  }
}

// Панель управления: та же расстановка, но с предпросмотром для заданной группы.
export async function deployWithPreview(room, target) {
  if (!isBattleGM()) return;
  if (busy) return;
  // Номер из макроса может прийти строкой. Без назначения комната идёт на свою боевую карту.
  room = Number(room);
  if (!Number.isInteger(room) || room < 0) return warn("Нет такой группы.");
  target ??= room ? "battle" : "deck";
  busy = true;
  try {
    plan ??= await foundry.utils.fetchJsonWithTimeout(
      "modules/" + MODULE_ID + "/scripts/deployment.json"
    );
    if (!plan.rooms?.[room]?.tokens?.length)
      return ui.notifications.info("В этой комнате нет постоянных обитателей.");
    await place(room, target, true);
  } catch (e) {
    console.error(MODULE_ID, e);
    warn(e.message);
  } finally {
    busy = false;
  }
}

export function initDeployment() {
  // Журнал может повторно сериализовать обогащённый HTML, поэтому слушаем
  // нажатие на уровне документа. Игрокам не устанавливаем обработчик.
  const enrichers = CONFIG.TextEditor?.enrichers;
  if (!enrichers) return;
  enrichers.push({
    pattern: /@BskPlace\[(\d{1,2}),(deck|battle)\]/g,
    enricher: ([, room, target]) => {
      if (!game.user.isGM) return document.createElement("span");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "bsk-deploy";
      button.dataset.room = room;
      button.dataset.target = target;
      button.textContent = +room
        ? target === "deck"
          ? "На палубе"
          : "В комнате"
        : "Расставить патруль";
      if (+room)
        button.setAttribute(
          "aria-label",
          button.textContent + " • группа №" + room
        );
      return button;
    }
  });
  Hooks.once("ready", () => {
    if (!game.user.isGM) return;
    document.addEventListener("click", event => {
      const button = event.target.closest?.("button.bsk-deploy");
      if (!button) return;
      event.preventDefault();
      void deploy(Number(button.dataset.room), button.dataset.target);
    });
  });
}
