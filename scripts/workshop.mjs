// Мастерская №7. Обновляется только экземпляр приключения, которому принадлежит токен.
import { pickSpot, isBattleGM, dropRegionEffects } from "./battle.mjs";
import { MODULE_ID, esc, loadIds } from "./shared.mjs";
const flag = (t, k) => t?.getFlag(MODULE_ID, k);
export function repairAmount(start, now, hp, max) {
  return Math.max(0, Math.min(max - hp, Math.floor((now - start) / 60)));
}
const repairThreshold = 80;
function canRetreat(t) {
  const hp = t.actor.system.attributes.hp;
  return hp.max - hp.value >= repairThreshold;
}
// Состояние ремонта по текущему времени мира на момент открытия окна.
function repairState(t) {
  const hp = t.actor?.system.attributes.hp,
    r = flag(t, "repair"),
    now = game.time.worldTime;
  if (!hp) return { stop: "Нет шкалы хитов." };
  const base = {
    hp: hp.value,
    max: hp.max,
    lost: Math.max(0, hp.max - hp.value)
  };
  if (flag(t, "lastStand"))
    return {
      ...base,
      stop: "Ремонт прерван уроном. Распределитель сражается до конца, восстановление остановлено."
    };
  if (!r) return { ...base, stop: "Ремонт не идёт." };
  if (hp.value >= hp.max)
    return { ...base, stop: "Хиты полные, ремонт завершается." };
  if (hp.value < r.hp)
    return {
      ...base,
      stop: "Хиты ниже записанных при ремонте. Ремонт прервётся."
    };
  const due = repairAmount(r.start, now, hp.value, hp.max);
  const wait = now < r.start ? r.start - now + 60 : 60 - ((now - r.start) % 60);
  return {
    ...base,
    due,
    wait,
    stop: game.users.activeGM
      ? ""
      : "Нет активного ведущего, восстановление не начисляется."
  };
}
let statusOpen = false;
async function repairStatus(t) {
  if (!game.user.isGM) return;
  if (statusOpen) return ui.notifications.warn("Окно ремонта уже открыто.");
  statusOpen = true;
  try {
    const s = repairState(t);
    const rows = [
      ["Порог отступления", repairThreshold + " недостающих хитов"]
    ];
    if (s.max !== undefined)
      rows.push(["Хиты", s.hp + " из " + s.max + " • недостаёт " + s.lost]);
    if (s.wait !== undefined)
      rows.push([
        "Следующее восстановление",
        s.due
          ? "начислено " + s.due + ", запишется при следующем изменении времени"
          : "через " + s.wait + " с мирового времени, 1 хит в минуту"
      ]);
    if (s.stop) rows.push(["Причина остановки", s.stop]);
    const content = `<dl class="bsk-repair">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl><p>Любой урон во время ремонта прерывает его. Повторное отступление невозможно.</p>`;
    await foundry.applications.api.DialogV2.prompt({
      window: { title: "Ремонт • " + (t.name ?? "Распределитель") },
      content,
      ok: { label: "Закрыть" },
      rejectClose: false
    });
  } finally {
    statusOpen = false;
  }
}
export async function retreat(t) {
  const hp = t.actor.system.attributes.hp;
  if (flag(t, "repair") || flag(t, "lastStand")) return repairStatus(t);
  if (!canRetreat(t))
    return ui.notifications.warn(
      "Для ремонта должно недоставать хотя бы " +
        repairThreshold +
        " хитов. Сейчас недостаёт " +
        Math.max(0, hp.max - hp.value) +
        "."
    );
  const ids = await loadIds();
  const deck = game.scenes.get(ids.sceneLower);
  const shop = game.scenes.find(
    s =>
      flag(s, "battle")?.room === 7 &&
      s.levels?.contents?.[0]?.background?.src?.includes(MODULE_ID + "/")
  );
  if (!deck || !shop || !flag(t, "mob") || flag(t, "room") !== 44)
    return ui.notifications.warn(
      "Нужен штатный токен из комнаты 44 и импортированная мастерская."
    );
  const origin = game.scenes.find(
    s =>
      flag(s, "battle")?.room === 44 &&
      s.tokens.some(q => flag(q, "mob") === flag(t, "mob"))
  );
  const twins = [deck, origin]
    .map(s =>
      s?.tokens.find(
        q => flag(q, "mob") === flag(t, "mob") && !q.actor?.hasPlayerOwner
      )
    )
    .filter(Boolean);
  if (!twins.includes(t) || twins.some(q => flag(q, "away")))
    return ui.notifications.warn("Проверьте исходный токен босса.");
  const { spots, ox, oy } = flag(shop, "battle"),
    g = shop.grid.size;
  const taken = [
    ...shop.tokens.contents,
    ...deck.tokens.map(q => ({
      x: q.x - ox,
      y: q.y - oy,
      width: q.width,
      height: q.height
    }))
  ].map(q => ({ ...q, x: q.x, y: q.y, w: g * q.width, h: g * q.height }));
  const spot = pickSpot(spots, t.width * g, t.height * g, taken, g, shop.walls);
  if (!spot || spot.crossed)
    return ui.notifications.warn(
      "В мастерской не хватает места. Освободите площадку 4 × 4."
    );
  const pos = { x: spot.x, y: spot.y };
  const ok = await foundry.applications.api.DialogV2.confirm({
    window: { title: "Ремонт в мастерской" },
    content: `<dl class="bsk-repair"><dt>Хиты</dt><dd>${hp.value} из ${hp.max} • недостаёт ${hp.max - hp.value}, порог ${repairThreshold}</dd><dt>Восстановление</dt><dd>1 хит за каждые 60 секунд мирового времени. Любой урон прерывает ремонт.</dd></dl><p>Скрыть Распределителя в комнате 44 и отправить на ремонт в комнату 7? Его подготовленные зоны будут сняты.</p>`,
    rejectClose: false
  });
  if (!ok || !isBattleGM()) return;
  if (
    !canRetreat(t) ||
    twins.some(q => flag(q, "away")) ||
    flag(t, "lastStand") ||
    flag(t, "repair")
  )
    return ui.notifications.warn(
      "Состояние Распределителя изменилось. Проверьте возможность ремонта."
    );
  const data = dropRegionEffects(t.toObject(), t.parent);
  delete data._id;
  if (data.delta) delete data.delta._id;
  const key = flag(t, "mob") + "-repair";
  data.flags[MODULE_ID] = {
    mob: key,
    room: 7,
    repair: {
      start: game.time.worldTime,
      hp: t.actor.system.attributes.hp.value
    }
  };
  data.hidden = false;
  const created = [];
  const originals = twins.map(token => ({
    token,
    hidden: token.hidden,
    away: flag(token, "away")
  }));
  const changed = ({ token, hidden, away }) =>
    token.hidden !== hidden || flag(token, "away") !== away;
  try {
    for (const [s, p] of [
      [shop, pos],
      [deck, { x: pos.x + ox, y: pos.y + oy }]
    ]) {
      if (s.tokens.some(q => flag(q, "mob") === key)) continue;
      const [copy] = await s.createEmbeddedDocuments("Token", [
        { ...structuredClone(data), ...p, level: s.levels.contents[0].id }
      ]);
      if (!copy) throw new Error("Создание копии отменено");
      created.push([s, copy.id]);
    }
    if (!isBattleGM() || !canRetreat(t))
      throw new Error("Изменились условия ремонта");
    for (const q of twins) {
      await q.update({ hidden: true, ["flags." + MODULE_ID + ".away"]: true });
      if (!q.hidden || !flag(q, "away"))
        throw new Error("Скрытие исходника отменено");
    }
  } catch (error) {
    console.error(MODULE_ID, error);
    const rollback = await Promise.allSettled([
      ...originals.filter(changed).map(async ({ token, hidden, away }) => {
        const path =
          "flags." + MODULE_ID + "." + (away === undefined ? "-=away" : "away");
        await token.update({ hidden, [path]: away ?? null });
      }),
      ...created.map(async ([s, id]) =>
        s.deleteEmbeddedDocuments("Token", [id])
      )
    ]);
    const failed =
      rollback.some(r => r.status === "rejected") ||
      originals.some(changed) ||
      created.some(([s, id]) => s.tokens.has(id));
    ui.notifications.warn(
      failed
        ? "Проверьте незавершённую расстановку в мастерской и на палубе."
        : "Перенос в мастерскую отменён. Распределитель остался на месте."
    );
    return false;
  }

  for (const s of [deck, origin].filter(Boolean)) {
    const z = s.regions.filter(r =>
      twins.some(q => q.parent === s && flag(r, "zone")?.owner === q.id)
    );
    if (z.length)
      await s.deleteEmbeddedDocuments(
        "Region",
        z.map(r => r.id)
      );
  }
  ui.notifications.info(
    "Распределитель в мастерской №7. Ремонт идёт по мировому времени."
  );
  return true;
}
// Индекс наполняется один раз и обновляется при изменениях документов.
const repairs = new Set();
function track(t) {
  // Ремонтируется только босс: отметку на своём токене может поставить и игрок.
  if (flag(t, "repair") && !flag(t, "lastStand") && flag(t.actor, "boss"))
    repairs.add(t);
  else repairs.delete(t);
}
export function initWorkshop() {
  Hooks.on("ready", () => {
    for (const s of game.scenes) for (const t of s.tokens) track(t);
  });
  Hooks.on("createToken", track);
  Hooks.on("updateToken", (t, changes) => {
    if (changes.flags?.[MODULE_ID] || repairs.has(t)) track(t);
  });
  Hooks.on("deleteToken", t => {
    repairs.delete(t);
  });
  Hooks.on("deleteScene", s => {
    for (const t of repairs) if (t.parent === s) repairs.delete(t);
  });

  Hooks.on("updateActor", async (actor, changes) => {
    if (
      !game.users.activeGM?.isSelf ||
      !actor.isToken ||
      !flag(actor, "boss") ||
      changes.system?.attributes?.hp?.value === undefined
    )
      return;
    const t = actor.token,
      hp = actor.system.attributes.hp,
      repair = flag(t, "repair");
    if (repair && hp.value < repair.hp) {
      for (const q of [...repairs].filter(
        q => flag(q, "mob") === flag(t, "mob")
      )) {
        await q.update({
          ["flags." + MODULE_ID + ".lastStand"]: true,
          ["flags." + MODULE_ID + ".-=repair"]: null
        });
      }
      return ui.notifications.warn(
        "Ремонт прерван. Распределитель сражается до конца."
      );
    }
    if (
      !repair &&
      !flag(t, "lastStand") &&
      !flag(t, "away") &&
      flag(t, "room") === 44 &&
      hp.max - hp.value >= repairThreshold
    )
      ui.notifications.warn(
        "Потеряно 80 хитов. Используйте «В мастерскую» в управлении Распределителем."
      );
  });
  // События времени обрабатываются по очереди, иначе два быстрых сдвига вылечат дважды.
  let queue = Promise.resolve();
  Hooks.on(
    "updateWorldTime",
    now =>
      (queue = queue
        .then(() => heal(now))
        .catch(e => console.error(MODULE_ID, e)))
  );
}
async function heal(now) {
  if (!game.users.activeGM?.isSelf) return;
  for (const t of repairs) {
    if (game.scenes.get(t.parent.id)?.tokens.get(t.id) !== t) {
      repairs.delete(t);
      continue;
    }
    const r = flag(t, "repair");
    if (!r || !t.actor || flag(t, "lastStand")) continue;
    const hp = t.actor.system.attributes.hp;
    const done = { ["flags." + MODULE_ID + ".-=repair"]: null };
    if (hp.value >= hp.max) {
      await t.update(done);
      continue;
    }
    if (hp.value < r.hp) continue;
    const n = repairAmount(r.start, now, hp.value, hp.max);
    if (!n) continue;
    // Хиты и отметка времени одним запросом: обрыв между двумя записями начислил бы то же время повторно.
    // Через актёра, а не delta токена, иначе открытый лист не обновится.
    const value = hp.value + n;
    await foundry.documents.modifyBatch([
      {
        action: "update",
        documentName: "Actor",
        parent: t,
        updates: [{ _id: t.actor.id, "system.attributes.hp.value": value }]
      },
      {
        action: "update",
        documentName: "Token",
        parent: t.parent,
        updates: [
          {
            _id: t.id,
            ...(value >= hp.max
              ? done
              : {
                  ["flags." + MODULE_ID + ".repair"]: {
                    hp: value,
                    start: r.start + n * 60
                  }
                })
          }
        ]
      }
    ]);
    // Модуль мог отменить только запись хитов: без возврата отметки ремонт выглядел бы прерванным.
    if (t.actor.system.attributes.hp.value < value && !flag(t, "lastStand"))
      await t.setFlag(MODULE_ID, "repair", r);
  }
}
