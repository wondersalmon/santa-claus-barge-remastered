// Отрисовка состояния, боёв, команд и результатов поиска в окне ведущего.
import { MODULE_ID, esc } from "../shared.mjs";
import { ACTIONS, first, gmWhy } from "./actions.mjs";
import { ROOMS, api, matchRooms } from "./common.mjs";

function button({
  act,
  label,
  icon,
  reason = "",
  cls = "",
  focus,
  data = "",
  describe = true
}) {
  const why =
    reason && describe ? ` aria-describedby="bsk-why-${esc(focus)}"` : "";
  const off = reason
    ? ` aria-disabled="true" data-reason="${esc(reason)}" data-tooltip="${esc(reason)}"${why}`
    : "";
  return `<button type="button" class="bsk-ctl-btn ${cls}" data-bsk="${esc(act)}" data-focus="${esc(focus)}" ${data}${off}><i class="fa-solid ${icon}" aria-hidden="true"></i><span>${esc(label)}</span></button>`;
}

function renderStatus(c) {
  const scene = c.scene
    ? `${esc(c.scene.name)} <span class="bsk-ctl-badge ${c.scene.active ? "is-live" : ""}">${c.scene.active ? "у игроков" : "только у вас"}</span>`
    : "нет открытой сцены";
  const live = game.scenes.active;
  const gm = c.gm
    ? `${esc(c.gm.name)}${c.isActive ? " (вы)" : ""}`
    : `<span class="bsk-ctl-warn"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> нет в сети</span>`;
  const party =
    game.users
      .filter(u => !u.isGM)
      .map(u => {
        const a = u.character;
        const copies = a
          ? c.unfinished.flatMap(b => b.heroes.filter(t => t.actorId === a.id))
          : [];
        const tokens = copies.length
          ? copies
          : (live?.tokens.filter(t => t.actorId === a?.id) ?? []);
        const who = !a
          ? "нет персонажа"
          : !tokens.length
            ? esc(a.name)
            : tokens
                .map(t => {
                  const hp = t.actor?.system?.attributes?.hp;
                  return (
                    esc(t.name) +
                    (hp ? " · " + hp.value + "/" + hp.max + " HP" : "")
                  );
                })
                .join(" · ");
        return `<li><span class="bsk-ctl-dot ${u.active ? "is-on" : ""}" aria-hidden="true"></span><span>${esc(u.name)} <small>(${u.active ? "в сети" : "не в сети"})</small> — ${who}</span></li>`;
      })
      .join("") || "<li>Игроков в мире нет.</li>";
  const combat = game.combat;
  const turn = combat?.started
    ? `Раунд ${combat.round} · ход: ${esc(combat.combatant?.name ?? "—")}${combat.scene ? ` · «${esc(combat.scene.name)}»` : ""}`
    : "в трекере бой не идёт";
  const missing = Array.from({ length: ROOMS }, (_, i) => i + 1).filter(
    n => !c.links.has(n)
  );
  const links = c.imported
    ? `${c.links.size} из ${ROOMS}${missing.length && missing.length < ROOMS ? ` · нет: ${missing.join(", ")}` : ""}`
    : "—";
  let anim = "";
  try {
    anim = api().animationStatus?.() ?? "";
  } catch (e) {
    console.warn(MODULE_ID, e);
  }
  return `<dl class="bsk-ctl-status">
		<dt>Открыта</dt><dd>${scene}</dd>
		<dt>У игроков</dt><dd>${live ? esc(live.name) : "нет активной сцены"}</dd>
		<dt>Активный ГМ</dt><dd>${gm}</dd>
		<dt>Ход</dt><dd>${turn}</dd>
		<dt>Журнал комнат</dt><dd>${links}</dd>
		${anim ? `<dt>Анимации</dt><dd>${esc(anim)}</dd>` : ""}
		<dt>Группа</dt><dd><ul class="bsk-ctl-party">${party}</ul></dd>
	</dl>`;
}

function renderBattles(c) {
  if (!c.unfinished.length) return "";
  const rows = c.unfinished
    .map(b => {
      const id = b.scene.id;
      const origin = b.originId
        ? b.origin
          ? `с палубы «${esc(b.origin.name)}»`
          : "исходная палуба не найдена"
        : "исходная палуба не записана";
      const state = b.heroes.length
        ? `героев на карте: ${b.heroes.length}`
        : "героев на карте нет, возврат не завершён";
      const fight = b.combat
        ? ` · трекер: ${b.combat.started ? `раунд ${b.combat.round}` : "не начат"}`
        : "";
      const contWhy = first(
        gmWhy(c),
        b.originId && !b.origin ? "Исходная палуба не найдена." : ""
      );
      return `<li class="bsk-ctl-fight">
			<div class="bsk-ctl-fight-text"><strong>№${b.room} · ${esc(b.scene.name)}</strong><small>${origin} · ${state}${fight}</small></div>
			<div class="bsk-ctl-btns">
				${button({ act: "view", label: "Смотреть", icon: "fa-eye", cls: "is-safe", focus: `fight-${id}-view`, data: `data-scene="${esc(id)}"` })}
				${button({ act: "continue", label: "Продолжить", icon: "fa-play", cls: "is-live", reason: contWhy, focus: `fight-${id}-cont`, data: `data-scene="${esc(id)}"`, describe: false })}
				${button({ act: "return", label: "Вернуть героев", icon: "fa-door-open", cls: "is-live", reason: gmWhy(c), focus: `fight-${id}-ret`, data: `data-scene="${esc(id)}"`, describe: false })}
			</div>
		</li>`;
    })
    .join("");
  const several =
    c.unfinished.length > 1 ? " Комнат несколько: выберите нужную." : "";
  return `<section class="bsk-ctl-section bsk-ctl-alert" aria-labelledby="bsk-ctl-fights-h">
		<h3 id="bsk-ctl-fights-h"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> Незавершённые бои</h3>
		<p class="bsk-fine">Бой сам не продолжается. «Смотреть» не меняет карту игроков.${several}</p>
		<ul class="bsk-ctl-list">${rows}</ul>
	</section>`;
}

function renderActions(c) {
  const groups = new Map();
  for (const a of ACTIONS) {
    const reason = a.why(c);
    const item = `<li>${button({ act: "action", label: a.label(c), icon: a.icon, reason, cls: a.safe ? "is-safe" : "", focus: a.id, data: `data-id="${a.id}"` })}${reason ? `<small class="bsk-ctl-why" id="bsk-why-${a.id}">${esc(reason)}</small>` : ""}</li>`;
    if (!groups.has(a.group)) groups.set(a.group, []);
    groups.get(a.group).push(item);
  }
  return `<section class="bsk-ctl-section" aria-label="Команды">
		${[...groups].map(([name, items]) => `<div class="bsk-ctl-group" role="group" aria-label="${esc(name)}"><h4>${esc(name)}</h4><ul class="bsk-ctl-actions">${items.join("")}</ul></div>`).join("")}
	</section>`;
}

export function renderTop(c) {
  return renderStatus(c) + renderBattles(c) + renderActions(c);
}

export function renderRooms(c, query) {
  if (!c.rooms.length)
    return {
      html: "",
      count: "Комнаты не загружены: сначала загрузите приключение."
    };
  const found = matchRooms(c.rooms, query);
  if (!found.length)
    return {
      html: "",
      count: `Ничего не найдено по запросу «${query.trim()}». Введите номер 1–${ROOMS} или часть названия.`
    };
  const open = new Set(c.unfinished.map(b => b.scene.id));
  const html = found
    .map(r => {
      const id = r.scene.id;
      const link = c.links.get(r.room);
      const badges = [
        open.has(id)
          ? `<span class="bsk-ctl-badge is-alert">бой не завершён</span>`
          : "",
        r.scene.active
          ? `<span class="bsk-ctl-badge is-live">у игроков</span>`
          : "",
        c.scene?.id === id ? `<span class="bsk-ctl-badge">открыта</span>` : ""
      ].join("");
      const data = `data-scene="${esc(id)}" data-room="${r.room}"`;
      return `<li class="bsk-ctl-room">
			<span class="bsk-ctl-num" aria-hidden="true">№${r.room}</span>
			<span class="bsk-ctl-name" title="${esc(r.name)}"><span class="visually-hidden">Комната ${r.room}: </span>${esc(r.name)}${badges}</span>
			<span class="bsk-ctl-btns" role="group" aria-label="Комната ${r.room}">
				<span class="bsk-ctl-pair is-safe-pair">
					${button({ act: "journal", label: "Журнал", icon: "fa-book", cls: "is-safe", reason: link ? "" : `Нет заметки «${r.room}» на нижней палубе.`, focus: `room-${r.room}-journal`, data, describe: false })}
					${button({ act: "view", label: "Смотреть", icon: "fa-eye", cls: "is-safe", focus: `room-${r.room}-view`, data })}
				</span>
				<span class="bsk-ctl-pair is-live-pair">
					${button({ act: "deploy-room", label: "Жители", icon: "fa-people-group", cls: "is-live", reason: gmWhy(c), focus: `room-${r.room}-deploy`, data, describe: false })}
					${button({ act: "battle", label: open.has(id) ? "Продолжить" : "Бой", icon: "fa-swords", cls: "is-live is-strong", reason: gmWhy(c), focus: `room-${r.room}-battle`, data, describe: false })}
				</span>
			</span>
		</li>`;
    })
    .join("");
  const total = query.trim()
    ? `Найдено: ${found.length}.`
    : `Всего комнат: ${found.length}.`;
  return { html, count: total };
}

export function fill(root, c, query) {
  const focusKey = root.contains(document.activeElement)
    ? document.activeElement.dataset?.focus
    : null;
  const top = root.querySelector("[data-part=top]");
  if (top) top.innerHTML = renderTop(c);
  fillRooms(root, c, query);
  if (
    focusKey &&
    focusKey !== "search" &&
    !root.contains(document.activeElement)
  ) {
    root.querySelector(`[data-focus="${CSS.escape(focusKey)}"]`)?.focus();
  }
}

export function fillRooms(root, c, query) {
  const { html, count } = renderRooms(c, query);
  const list = root.querySelector("[data-part=rooms]");
  if (list) list.innerHTML = html;
  const status = root.querySelector("[data-part=count]");
  if (status) status.textContent = count;
}
