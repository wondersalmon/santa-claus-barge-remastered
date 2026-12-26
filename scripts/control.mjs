// Окно ведущего «Управление приключением»: состояние, незавершённые бои, поиск комнат и быстрые команды.
// Просмотр и журнал не активируют сцену и не создают документы. main.mjs отсюда не импортируется:
// команды других модулей берутся из game.modules.get(ID).api в момент нажатия.
import { ACTIONS, perform } from "./control/actions.mjs";
import { context } from "./control/common.mjs";
import { fill, fillRooms, renderRooms, renderTop } from "./control/render.mjs";
import { MODULE_ID, esc, loadIds } from "./shared.mjs";

export { matchRooms } from "./control/common.mjs";

let app = null;
let opening = false;
let running = null;
let query = "";
let hooks = [];
let refreshSoon = null;

async function refresh() {
  if (!app) return;
  if (!app.rendered) return cleanup();
  fill(app.element, context(await loadIds()), query);
}

function cleanup() {
  for (const [name, id] of hooks) Hooks.off(name, id);
  hooks = [];
  app = null;
  query = "";
}

const SAFE = new Set(["view", "journal"]);
async function onClick(event) {
  const btn = event.target.closest?.("[data-bsk]");
  if (!btn || !app?.element?.contains(btn)) return;
  event.preventDefault();
  if (btn.getAttribute("aria-disabled") === "true")
    return ui.notifications.info(
      btn.dataset.reason || "Команда сейчас недоступна."
    );
  const safe =
    SAFE.has(btn.dataset.bsk) ||
    ACTIONS.find(a => a.id === btn.dataset.id)?.safe;
  if (!safe) {
    // одна изменяющая команда за раз: повторные клики игнорируются до завершения
    if (running)
      return ui.notifications.info("Дождитесь окончания предыдущей команды.");
    running = btn.dataset.focus;
    btn.setAttribute("aria-busy", "true");
  }
  try {
    await perform(btn);
  } catch (error) {
    console.error(MODULE_ID, error);
    ui.notifications.error(`Управление приключением: ${error.message}`);
  } finally {
    if (!safe) {
      running = null;
      btn.removeAttribute("aria-busy");
    }
    refreshSoon?.();
  }
}

function moveFocus(root, from, dRow, dCol, edge) {
  const rows = [...root.querySelectorAll("[data-part=rooms] > li")];
  const row = from.closest("li");
  const r = rows.indexOf(row);
  if (r < 0) return false;
  const cells = [...row.querySelectorAll("button")];
  const col = cells.indexOf(from);
  let target;
  if (edge)
    target = (edge === "home" ? rows[0] : rows.at(-1))?.querySelectorAll(
      "button"
    )[col];
  else if (dCol) target = cells[col + dCol];
  else target = rows[r + dRow]?.querySelectorAll("button")[col];
  if (!target && dRow < 0 && !edge)
    target = root.querySelector("[data-focus=search]");
  target?.focus();
  return !!target;
}

function onKey(event) {
  const root = app?.element;
  if (!root) return;
  const el = event.target;
  if (el.matches?.("input[type=search]")) {
    if (event.key === "Enter" || event.key === "ArrowDown") {
      // Enter в поле не отправляет форму диалога и не закрывает окно
      event.preventDefault();
      event.stopPropagation();
      root.querySelector("[data-part=rooms] button")?.focus();
    } else if (event.key === "Escape" && el.value) {
      event.preventDefault();
      event.stopPropagation();
      el.value = query = "";
      loadIds().then(ids => fillRooms(root, context(ids), query));
    }
    return;
  }
  if (!el.closest?.("[data-part=rooms]") || el.tagName !== "BUTTON") return;
  const keys = {
    ArrowDown: [1, 0],
    ArrowUp: [-1, 0],
    ArrowRight: [0, 1],
    ArrowLeft: [0, -1],
    Home: [0, 0, "home"],
    End: [0, 0, "end"]
  };
  const k = keys[event.key];
  if (k && moveFocus(root, el, ...k)) event.preventDefault();
}

/** Открывает окно управления (только ведущий, одно окно на клиента). */
export async function openControl() {
  if (!game.user.isGM)
    return ui.notifications.warn(
      "Окно «Управление приключением» доступно только ведущему."
    );
  if (app?.rendered) {
    app.bringToFront?.();
    app.element.querySelector("[data-focus=search]")?.focus();
    return app;
  }
  if (opening) return;
  opening = true;
  try {
    const ids = await loadIds();
    const c = context(ids);
    const rooms = renderRooms(c, query);
    const content = `<div class="bsk-control">
			<div data-part="top">${renderTop(c)}</div>
			<section class="bsk-ctl-section bsk-ctl-search" aria-labelledby="bsk-ctl-rooms-h">
				<h3 id="bsk-ctl-rooms-h"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i> Комнаты</h3>
				<label class="bsk-ctl-query"><span class="visually-hidden">Поиск комнаты по номеру или названию</span>
					<input type="search" name="bskRoomQuery" data-focus="search" autocomplete="off" spellcheck="false" placeholder="Номер или часть названия: 40, склад" value="${esc(query)}" aria-describedby="bsk-ctl-count bsk-ctl-legend" aria-controls="bsk-ctl-rooms">
				</label>
				<p id="bsk-ctl-legend" class="bsk-fine bsk-ctl-legend"><span class="bsk-ctl-key is-safe"><i class="fa-solid fa-eye" aria-hidden="true"></i> Журнал, Смотреть</span> — только у вас, игроки не видят. <span class="bsk-ctl-key is-live"><i class="fa-solid fa-swords" aria-hidden="true"></i> Жители, Бой</span> — с подтверждением, меняют сцену.</p>
				<p id="bsk-ctl-count" class="bsk-ctl-count" data-part="count" role="status" aria-live="polite">${esc(rooms.count)}</p>
				<ul id="bsk-ctl-rooms" class="bsk-ctl-rooms" data-part="rooms" aria-label="Результаты поиска">${rooms.html}</ul>
			</section>
		</div>`;
    app = new foundry.applications.api.DialogV2({
      window: {
        title: "Управление приключением",
        icon: "fa-solid fa-compass",
        resizable: true
      },
      classes: ["bsk-control-dialog"],
      position: { width: 640 },
      content,
      buttons: [
        { action: "close", label: "Закрыть", icon: "fa-solid fa-xmark" }
      ]
    });
    await app.render({ force: true });
    const dialog = app;
    const root = dialog.element;
    root.addEventListener("click", onClick);
    root.addEventListener("keydown", onKey);
    const input = root.querySelector("[data-focus=search]");
    input?.addEventListener("input", () => {
      query = input.value;
      fillRooms(root, context(ids), query);
    });
    // Отложенное обновление закрытого окна не трогает новое, которое ещё открывается.
    refreshSoon = foundry.utils.debounce(() => {
      if (app === dialog) refresh().catch(e => console.error(MODULE_ID, e));
    }, 250);
    for (const name of [
      "canvasReady",
      "updateScene",
      "createScene",
      "deleteScene",
      "createToken",
      "deleteToken",
      "updateToken",
      "controlToken",
      "updateActor",
      "createCombat",
      "updateCombat",
      "deleteCombat",
      "updateUser",
      "userConnected",
      "createNote",
      "updateNote",
      "deleteNote",
      "createJournalEntry",
      "deleteJournalEntry",
      "updateSetting"
    ]) {
      hooks.push([name, Hooks.on(name, () => refreshSoon())]);
    }
    hooks.push([
      "closeDialogV2",
      Hooks.on("closeDialogV2", closed => {
        if (closed === dialog && app === dialog) cleanup();
      })
    ]);
    input?.focus();
    return app;
  } finally {
    opening = false;
  }
}
