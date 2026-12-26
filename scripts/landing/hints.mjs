// Подсказка игроку: что сделать дальше на стартовой сцене.
import { MODULE_ID, isHeroActor } from "../shared.mjs";
import { heroActor, sealedTokens } from "./common.mjs";
import { isRolling, rollStats } from "./stats.mjs";

// Подсказка игроку о следующем шаге: только собственные герои (право владельца) и видимые токены, без данных ведущего.
// Строится из текущего состояния сцены, поэтому сама восстанавливается после входа и перезагрузки.
let hintEl = null;
let hintKey = "";
let hintDismissed = "";

export function removeHint() {
  hintEl?.remove();
  hintEl = null;
  hintKey = "";
}

function hintRows(scene) {
  const sealed = new Set(sealedTokens(scene).map(t => t.id));
  const tokens = scene.tokens.filter(
    t =>
      !t.getFlag(MODULE_ID, "seal") &&
      !t.hidden &&
      isHeroActor(t.actor) &&
      t.actor.isOwner
  );
  const rows = tokens.map(t => {
    const stats = t.getFlag(MODULE_ID, "stats");
    const done = Array.isArray(stats) && stats.length === 6;
    const state = done
      ? "done"
      : !sealed.has(t.id)
        ? "seat"
        : isRolling(t.id)
          ? "rolling"
          : "roll";
    return {
      id: t.id,
      token: t,
      actor: heroActor(t),
      name: heroActor(t)?.name || t.name,
      stats: done ? stats.map(Number) : null,
      state
    };
  });
  const placed = new Set(rows.map(r => r.actor?.id));
  for (const actor of game.actors.filter(
    a => isHeroActor(a) && a.isOwner && !placed.has(a.id)
  ))
    rows.push({
      id: actor.id,
      actor,
      name: actor.name,
      stats: null,
      state: "wait"
    });
  const mine = game.user.character?.id;
  rows.sort(
    (a, b) => Number(b.actor?.id === mine) - Number(a.actor?.id === mine)
  );
  return rows;
}

const HINT_STEP = {
  wait: "Шаг 1 из 3 · место на досье",
  seat: "Шаг 1 из 3 · место на досье",
  roll: "Шаг 2 из 3 · бросок характеристик",
  rolling: "Шаг 2 из 3 · бросок характеристик",
  done: "Шаг 3 из 3 · распределение"
};

function hintText(row, gmOnline) {
  const noGm = gmOnline ? "" : " Сейчас ведущего нет в игре.";
  switch (row.state) {
    case "wait":
      return `Герой ещё не стоит на досье. Ведущий расставит героев.${noGm}`;
    case "seat":
      return `Герой на сцене, но штампа «Принят» ещё нет. Штамп появится, когда токен встанет на свободное досье.${noGm}`;
    case "roll":
      return "Досье принято. Бросьте характеристики: 6 × 4d6, меньший кубик отбрасывается. Бросок делается один раз.";
    case "rolling":
      return "Бросок выполняется…";
    default:
      return `Набор: ${row.stats.join(", ")}. Распределите значения по характеристикам в листе персонажа.`;
  }
}

function hintButton(label, icon, action, rowId) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "bsk-hint-btn";
  btn.dataset.hintAction = action;
  btn.dataset.hintRow = rowId;
  const i = document.createElement("i");
  i.className = icon;
  i.setAttribute("aria-hidden", "true");
  btn.append(i, ` ${label}`);
  return btn;
}

// redrawSoon приходит параметром: надписи сами вызывают подсказку, и обратный импорт замкнул бы файлы друг на друга.
export function renderHint(scene, redrawSoon) {
  if (game.user.isGM || !scene) return removeHint();
  const rows = hintRows(scene);
  const gmOnline = !!game.users.activeGM;
  const key = JSON.stringify([
    gmOnline,
    rows.map(r => [r.id, r.state, r.name, r.stats])
  ]);
  if (key === hintKey && (hintEl?.isConnected || key === hintDismissed)) return;
  hintKey = key;
  if (key === hintDismissed) {
    hintEl?.remove();
    hintEl = null;
    return;
  }
  // фокус клавиатуры остаётся на той же кнопке после перерисовки
  const active = hintEl?.contains(document.activeElement)
    ? document.activeElement.dataset
    : null;
  const host = document.getElementById("interface") ?? document.body;
  const el = document.createElement("section");
  el.className = "bsk-hint bsk-hint--floating";
  el.setAttribute("aria-labelledby", "bsk-hint-title");
  const head = document.createElement("div");
  head.className = "bsk-hint-head";
  const title = document.createElement("h2");
  title.id = "bsk-hint-title";
  title.textContent = "Что дальше";
  const close = hintButton("Скрыть", "fa-solid fa-xmark", "close", "");
  close.classList.add("bsk-hint-close");
  close.title = "Скрыть подсказку до следующего шага";
  close.setAttribute("aria-label", "Скрыть подсказку до следующего шага");
  close.addEventListener("click", () => {
    hintDismissed = hintKey;
    hintEl?.remove();
    hintEl = null;
  });
  head.append(title, close);
  const list = document.createElement("ul");
  list.className = "bsk-hint-list";
  list.setAttribute("aria-live", "polite");
  if (!rows.length) {
    const li = document.createElement("li");
    li.className = "bsk-hint-row";
    li.dataset.state = "none";
    li.textContent =
      "У вас пока нет своего героя. Попросите ведущего выдать вам персонажа.";
    list.append(li);
  }
  for (const row of rows) {
    const li = document.createElement("li");
    li.className = "bsk-hint-row";
    li.dataset.state = row.state;
    const step = document.createElement("span");
    step.className = "bsk-hint-step";
    step.textContent = HINT_STEP[row.state];
    const name = document.createElement("strong");
    name.className = "bsk-hint-name";
    name.textContent = row.name;
    const text = document.createElement("p");
    text.textContent = hintText(row, gmOnline);
    li.append(step, name, text);
    if (row.state === "roll" || row.state === "rolling") {
      const btn = hintButton(
        row.state === "rolling" ? "Бросаем…" : "Бросить характеристики",
        "fa-solid fa-dice-d20",
        "roll",
        row.id
      );
      btn.disabled = row.state === "rolling";
      btn.addEventListener("click", () => {
        if (btn.disabled) return;
        btn.disabled = true;
        btn.setAttribute("aria-busy", "true");
        btn.lastChild.textContent = " Бросаем…";
        rollStats(row.token)
          .catch(e => console.error(MODULE_ID, e))
          .finally(() => {
            hintKey = "";
            redrawSoon();
          });
      });
      li.append(btn);
    } else if (row.state === "done") {
      // лист исходного персонажа: у несвязанного токена свой актёр, его правки не попали бы в мир
      const sheetActor = row.actor;
      if (sheetActor?.isOwner && sheetActor.sheet) {
        const btn = hintButton(
          "Открыть лист персонажа",
          "fa-solid fa-id-card",
          "sheet",
          row.id
        );
        btn.addEventListener("click", () => sheetActor.sheet.render(true));
        li.append(btn);
      }
    }
    list.append(li);
  }
  el.append(head, list);
  if (hintEl?.isConnected) hintEl.replaceWith(el);
  else host.append(el);
  hintEl = el;
  if (active?.hintAction)
    el.querySelector(
      `[data-hint-action="${active.hintAction}"][data-hint-row="${CSS.escape(active.hintRow ?? "")}"]:not(:disabled)`
    )?.focus();
}
