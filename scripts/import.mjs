// Импорт приключения, проверка потерь и подтверждение ведущего.
import { unfinishedBattles } from "./battle.mjs";
import { importLanding } from "./landing.mjs";
import { MODULE_ID, esc, loadIds } from "./shared.mjs";

const { DialogV2 } = foundry.applications.api;

// Документы приключения, которые уже есть в мире (по ID из компендиума).
const DOC_TYPES = [
  ["scenes", "сцены"],
  ["actors", "актёры"],
  ["journal", "журналы"],
  ["items", "предметы"],
  ["macros", "макросы"],
  ["playlists", "плейлисты"],
  ["tables", "таблицы"],
  ["cards", "колоды"],
  ["folders", "папки"]
];
function existingDocuments(adventures) {
  const rows = [];
  for (const [field, label] of DOC_TYPES) {
    let found = 0,
      total = 0;
    for (const adventure of adventures) {
      for (const doc of adventure?.[field] ?? []) {
        total++;
        if (game[field]?.has?.(doc._id ?? doc.id)) found++;
      }
    }
    if (total) rows.push({ label, found, total });
  }
  return rows;
}

// Импорт заменяет сцены целиком, поэтому токены на них пропадают вместе с состоянием несвязанных героев.
export function importLosses(adventures) {
  const scenes = adventures
    .flatMap(a => Array.from(a?.scenes ?? []))
    .map(s => game.scenes.get(s._id ?? s.id))
    .filter(Boolean);
  const tokens = scenes
    .flatMap(s => Array.from(s.tokens))
    .filter(t => !t.getFlag(MODULE_ID, "seal"));
  const heroes = tokens.filter(
    t => t.actor?.type === "character" && t.actor.hasPlayerOwner
  );
  return {
    tokens: tokens.length,
    heroes: heroes.length,
    unlinked: heroes.filter(t => !t.actorLink).length
  };
}
function lossText({ tokens, heroes, unlinked }) {
  if (!tokens) return "";
  return `Импорт удалит все токены на сценах приключения: ${tokens}, из них героев ${heroes}.${unlinked ? ` Хиты, эффекты и предметы несвязанных героев (${unlinked}) пропадут безвозвратно.` : ""}`;
}

// Бои, на потерю которых ведущий согласился в нашем окне. null — импорт запущен в обход окна, прямо из компендиума.
let agreedFights = null;
export function guardImport(adventure, _options, _toCreate, toUpdate) {
  if (adventure.pack !== `${MODULE_ID}.adventure`) return;
  // в окне Foundry можно выбрать только журналы или актёров: тогда сцены и токены не меняются
  if (toUpdate && !toUpdate.Scene?.length) return;
  const fights = unfinishedBattles().filter(
    b => !agreedFights?.has(b.scene.id)
  );
  if (fights.length) {
    ui.notifications.error(
      `Импорт остановлен: незавершённые бои в комнатах ${fights.map(b => "№" + b.room).join(", ")}. Верните героев на палубу или запустите «Управление приключением» → «Повторный импорт…».`
    );
    return false;
  }
  const text = agreedFights ? "" : lossText(importLosses([adventure]));
  if (text)
    ui.notifications.warn(
      text + " Чтобы сохранить их, откажитесь в окне подтверждения Foundry.",
      { permanent: true }
    );
}

// Сводка до загрузки. Отмена ничего не меняет. Возвращает ID боёв, которые разрешено потерять, или null.
async function confirmImport(adventure, { landing, players }) {
  let landingAdventure = null;
  if (landing) {
    try {
      landingAdventure = await game.packs
        .get(`${MODULE_ID}.landing`)
        ?.getDocument((await loadIds()).landingAdventureId);
    } catch (error) {
      console.warn(MODULE_ID, error);
    }
  }
  const rows = existingDocuments([adventure, landingAdventure]);
  const found = rows.reduce((n, r) => n + r.found, 0);
  const fights = unfinishedBattles();
  const losses = lossText(importLosses([adventure, landingAdventure]));
  const combats = game.combats?.filter(c => c.started) ?? [];
  const table = rows
    .map(
      r =>
        `<tr><th scope="row">${esc(r.label)}</th><td>${r.found} из ${r.total}</td></tr>`
    )
    .join("");
  const risky = found || fights.length || combats.length;
  const content = `<div class="bsk-import-summary">
		<h3>Будет загружено</h3>
		<ul>
			<li>Приключение: журнал, две палубы, 54 карты комнат, актёры, макросы, таблица и плейлист.</li>
			<li>Стартовая сцена: ${landing ? `да, мест за столом: ${Number(players) || defaultPlayers()}` : "нет"}.</li>
		</ul>
		<h3>Уже в мире</h3>
		${found ? `<table class="bsk-import-table"><tbody>${table}</tbody></table><p>Найдено документов приключения: ${found}. Foundry обновит их, ручные правки в них будут потеряны.</p>` : "<p>Документов приключения в мире нет.</p>"}
		${losses ? `<p class="bsk-ctl-alert" role="alert"><strong>Внимание:</strong> ${esc(losses)}</p>` : ""}
		${fights.length ? `<p class="bsk-ctl-alert" role="alert"><strong>Внимание:</strong> незавершённые бои в комнатах ${fights.map(b => "№" + b.room).join(", ")}. Сначала верните героев на палубу.</p><label class="bsk-pick-check"><input type="checkbox" name="lose"> Всё равно загрузить и потерять эти бои</label>` : ""}
		${combats.length ? `<p class="bsk-ctl-alert" role="alert"><strong>Внимание:</strong> в трекере идут столкновения: ${combats.length}.</p>` : ""}
		${risky ? `<p class="bsk-ctl-alert"><strong>Резервная копия:</strong> перед повторной загрузкой сделайте копию мира в окне настройки Foundry.</p>` : ""}
		<p class="bsk-fine">Дальше Foundry покажет штатное подтверждение импорта.</p>
	</div>`;
  const answer = await DialogV2.wait({
    window: {
      title: "Загрузка приключения • проверка",
      icon: "fa-solid fa-clipboard-check"
    },
    classes: ["bsk-pick-dialog"],
    position: { width: 520 },
    content,
    buttons: [
      {
        action: "ok",
        label: "Продолжить загрузку",
        icon: "fa-solid fa-download",
        default: !risky,
        callback: (_e, button) =>
          fights.length && !button.form.elements.lose.checked ? "refused" : "ok"
      },
      {
        action: "cancel",
        label: "Отмена",
        icon: "fa-solid fa-xmark",
        default: !!risky,
        callback: () => false
      }
    ],
    rejectClose: false
  });
  if (answer === "refused")
    ui.notifications.warn(
      "Загрузка отменена: есть незавершённые бои, а согласие потерять их не отмечено."
    );
  return answer === "ok" ? new Set(fights.map(b => b.scene.id)) : null;
}

let importing = false;
export async function importAdventure(options = {}) {
  if (!game.user.isGM)
    return ui.notifications.warn("Загрузить приключение может только ведущий.");
  if (!game.users.activeGM?.isSelf)
    return ui.notifications.warn("Импорт выполняет активный ведущий.");
  if (importing) return;
  importing = true;
  try {
    return await importAdventureOnce(options);
  } finally {
    importing = false;
  }
}

async function importAdventureOnce({
  landing = true,
  players,
  animations
} = {}) {
  const ids = await loadIds();
  // без явного числа мест сохраняется текущее число на стартовой сцене, иначе берётся число игроков: сводка и итог совпадают
  if (landing && !players)
    players =
      Number(
        game.scenes.get(ids.sceneLanding)?.getFlag(MODULE_ID, "players")
      ) || defaultPlayers();
  const pack = game.packs.get(`${MODULE_ID}.adventure`);
  if (!pack) throw new Error("Компендиум приключения не найден");
  const adventure = await pack.getDocument(ids.adventureId);
  if (!adventure) throw new Error("Приключение не найдено в компендиуме");
  const agreed = await confirmImport(adventure, { landing, players });
  if (!agreed) return;
  if (!game.users.activeGM?.isSelf)
    return ui.notifications.warn(
      "Активный ведущий изменился. Загрузка отменена."
    );
  // штатный импорт: Foundry сам спросит подтверждение, если что-то будет перезаписано
  let result;
  agreedFights = agreed;
  try {
    result = await adventure.import({ dialog: true });
  } finally {
    agreedFights = null;
  }
  if (
    foundry.utils.isEmpty(result.created) &&
    foundry.utils.isEmpty(result.updated)
  )
    return;
  await game.settings.set(MODULE_ID, "showWelcome", false);
  if (
    typeof animations === "boolean" &&
    animations !== game.settings.get(MODULE_ID, "animations")
  ) {
    try {
      await game.settings.set(MODULE_ID, "animations", animations);
    } catch (error) {
      console.error(MODULE_ID, error);
      ui.notifications.warn(
        "Не удалось сохранить выбор анимаций. Проверьте настройки модуля."
      );
    }
  }
  if (landing) {
    try {
      await importLanding({ players });
    } catch (err) {
      console.error(`${MODULE_ID} | стартовая сцена не загружена`, err);
      ui.notifications.warn(
        "Стартовая сцена не загрузилась. Её можно импортировать из компендиума «Баржа Санта-Клаусина Remastered: сбор заговорщиков»."
      );
    }
  }
  ui.notifications.info(
    "Баржа Санта-Клаусина Remastered: приключение загружено."
  );
  const intro = game.journal.get(ids.journalIntro);
  intro?.sheet?.render({ force: true, pageId: ids.journalIntroPage });
  if (!landing) await game.scenes.get(ids.sceneUpper)?.view?.();
}

/** Число игроков по умолчанию: пользователи мира без роли ГМ, в пределах 1–6 (если их нет, 4). */
export function defaultPlayers() {
  const n = game.users.filter(u => !u.isGM).length;
  return n ? Math.min(6, Math.max(1, n)) : 4;
}
