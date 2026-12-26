// Меню Распределителя, список зон сцены и выполнение выбранной команды.
import { MODULE_ID, isBattleGM } from "../shared.mjs";
import { retreat } from "../workshop.mjs";
import { budget, charge, legendary } from "./charge.mjs";
import {
  alive,
  battle,
  dialog,
  escape,
  guard,
  names,
  own,
  remove,
  tryRemove,
  waiting,
  warn,
  zone
} from "./common.mjs";
import { cost } from "./shapes.mjs";
import { ready, resolve } from "./strike.mjs";

const menus = new Set();
const legendaryCost = { extra: 1, summon: 2, absorb: 3 };
const charges = n =>
  n + " " + (n === 1 ? "заряд" : n > 1 && n < 5 ? "заряда" : "зарядов");
// Срок зоны в бою и вне боя. Совпадает с правилами снятия в combatTurnChange (distributor.mjs).
function term(z, combat, owner) {
  if (z.struck) return "урон уже применён • снимите вручную";
  if (z.active) {
    if (!z.combat) return "антимагия • до снятия вручную или конца боя";
    if (combat && combat.id !== z.combat)
      return "антимагия • другой бой, снимите вручную";
    return (
      "антимагия • до начала хода владельца в раунде " + (Number(z.round) + 1)
    );
  }
  if (!combat)
    return z.combat
      ? "бой завершён • удар по команде «Удар» или снимите вручную"
      : "удар по команде «Удар»";
  if (z.combat && combat.id !== z.combat) return "другой бой • снимите вручную";
  if (!owner) return "владелец не найден • снимите вручную";
  return ready(z, combat, owner)
    ? "готова • удар по команде «Удар»"
    : "удар автоматически в начале следующего хода владельца";
}
const shapeLabel = (r, z) => names[z.shape] ?? r.name ?? "Зона";
export async function menu(t) {
  if (menus.has(t.uuid)) return warn("Меню этого Распределителя уже открыто.");
  menus.add(t.uuid);
  let pick;
  try {
    // Расчёт по состоянию на момент открытия. Команда перепроверит его при выполнении.
    const combat = battle(t),
      b = budget(t, combat);
    const spent = Number(t.actor?.system?.resources?.legact?.spent ?? 0),
      legLeft = Math.max(0, 3 - spent);
    const pending = own(t).filter(waiting);
    const readyCount = pending.filter(r => ready(zone(r), combat, t)).length;
    const hp = t.actor?.system?.attributes?.hp;
    const lost = hp ? Math.max(0, hp.max - hp.value) : 0;
    const repairing =
      t.getFlag(MODULE_ID, "repair") || t.getFlag(MODULE_ID, "lastStand");
    const options = [
      ...Object.entries(names).map(([shape, label]) => [
        shape,
        label + " • " + charges(cost(shape)),
        cost(shape) > b.left ? "не хватает бюджета" : ""
      ]),
      [
        "hit",
        "Удар",
        readyCount
          ? ""
          : pending.length
            ? "зоны ещё не готовы"
            : "нет заряженных зон"
      ],
      ...[
        ["extra", "Легендарная линия"],
        ["summon", "Помощник"],
        ["absorb", "Поглощение"]
      ].map(([k, label]) => [
        k,
        label + " • " + legendaryCost[k] + " л. д.",
        spent + legendaryCost[k] > 3 ? "не хватает легендарных действий" : ""
      ]),
      [
        "repair",
        repairing
          ? "Состояние ремонта"
          : "В мастерскую • недостаёт " + lost + " из 80 хитов",
        ""
      ],
      ["zones", "Зоны сцены • снять одну", ""],
      ["clear", "Снять все зоны этого Распределителя", ""]
    ];
    const first = options.find(o => !o[2])?.[0];
    const html = options
      .map(
        ([value, label, reason]) =>
          `<option value="${value}"${reason ? " disabled" : ""}${value === first ? " selected" : ""}>${escape(label + (reason ? " — " + reason : ""))}</option>`
      )
      .join("");
    const rows = pending
      .map(r => {
        const z = zone(r);
        return `<li>${escape(shapeLabel(r, z) + " • " + (z.extra ? "легендарная, вне бюджета" : charges(cost(z.shape))) + " • " + term(z, combat, t))}</li>`;
      })
      .join("");
    const content = `<div class="bsk-distributor">
<dl class="bsk-budget">
<dt>Бюджет мультиатаки</dt><dd>свободно ${b.left} из ${b.limit}, занято ${b.used}${b.extra ? " • +2 за поглощение в этом раунде" : ""}</dd>
<dt>Цена фигур</dt><dd>линия 1, конус, круг и квадрат по 2</dd>
<dt>Легендарные действия</dt><dd>осталось ${legLeft} из 3 • линия 1, помощник 2, поглощение 3</dd>
<dt>Момент удара</dt><dd>${combat ? "автоматически в начале следующего хода Распределителя" : "вне боя • по команде «Удар»"}</dd>
</dl>
<p>Ожидающие зоны • ${pending.length}</p>${rows ? `<ul class="bsk-pending">${rows}</ul>` : ""}
<label class="bsk-action">Действие <select name="move" autofocus>${html}</select></label>
</div>`;
    pick = await dialog().prompt({
      window: { title: "Распределитель" },
      content,
      ok: {
        label: "Выполнить",
        callback: (_, button) => button.form.elements.move.value
      },
      rejectClose: false
    });
  } finally {
    menus.delete(t.uuid);
  }
  if (!pick || !isBattleGM()) return;
  if (!alive(t) || t.parent.id !== canvas.scene?.id)
    return warn("Распределитель недоступен. Откройте меню заново.");
  if (pick === "zones") return manageZones(t.parent);
  // Окно состояния ремонта только информирует и не держит блокировку хода.
  if (
    pick === "repair" &&
    (t.getFlag(MODULE_ID, "repair") || t.getFlag(MODULE_ID, "lastStand"))
  )
    return retreat(t);
  return guard(t, () =>
    commandFor(t, names[pick] ? "charge" : pick, names[pick] ? pick : null)
  );
}
// Снятие одной зоны на сцене. Общее снятие осталось отдельной командой.
let zonesOpen = false;
export async function manageZones(scene) {
  if (!isBattleGM()) return;
  if (zonesOpen) return warn("Список зон уже открыт.");
  const list = scene.regions.filter(r => zone(r));
  if (!list.length)
    return ui.notifications.info("На сцене нет зон Распределителя.");
  zonesOpen = true;
  try {
    const label = r => {
      const z = zone(r),
        owner = scene.tokens.get(z.owner);
      const p = r.shapes?.[0];
      const point = p
        ? " · (" + Math.round(p.x) + ", " + Math.round(p.y) + ")"
        : "";
      return (
        "№" +
        (list.indexOf(r) + 1) +
        " · " +
        shapeLabel(r, z) +
        point +
        " • " +
        (owner?.name ?? "владелец удалён") +
        " • " +
        term(z, owner ? battle(owner) : null, owner)
      );
    };
    const items = list
      .map(
        (r, i) =>
          `<li><label><input type="radio" name="zone" value="${escape(r.id)}"${i ? "" : " checked"}> ${escape(label(r))}</label></li>`
      )
      .join("");
    const id = await dialog().prompt({
      window: { title: "Зоны Распределителя" },
      content: `<fieldset class="bsk-zones"><legend>Сцена «${escape(scene.name ?? "")}» • зон ${list.length}</legend><ul>${items}</ul></fieldset>`,
      ok: {
        label: "Снять выбранную…",
        callback: (_, button) => button.form.elements.zone.value
      },
      rejectClose: false
    });
    if (!id) return;
    const chosen = scene.regions.get(id);
    if (!chosen || !zone(chosen)) return warn("Зона уже снята.");
    const ok = await dialog().confirm({
      window: { title: "Снять зону?" },
      content: `<p>Снять «${escape(label(chosen))}»? Исчезнут её подсветка и антимагия. Остальные зоны не изменятся.</p>`,
      rejectClose: false
    });
    if (!ok || !isBattleGM()) return;
    if (scene.regions.get(id) !== chosen || !zone(chosen))
      return warn("Зона уже снята.");
    if (await tryRemove(scene, [chosen])) ui.notifications.info("Зона снята.");
  } finally {
    zonesOpen = false;
  }
}
export async function commandFor(t, command, shape) {
  if (command === "menu") return menu(t);
  if (command === "repair") return retreat(t);
  if (command === "clear") return remove(t, own(t));
  if (command === "charge") return charge(t, shape);
  if (command === "hit") return resolve(t, shape);
  return legendary(t, command);
}
