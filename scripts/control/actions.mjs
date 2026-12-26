// Команды окна ведущего, причины недоступности и подтверждение действий.
import { isBattleGM, startBattle, returnFromBattle } from "../battle.mjs";
import { deployWithPreview } from "../deployment.mjs";
import { MODULE_ID, esc, loadIds } from "../shared.mjs";
import { api, context, journalLinks } from "./common.mjs";

export const gmWhy = c =>
  c.isActive
    ? ""
    : c.gm
      ? `Выполняет активный ведущий: ${c.gm.name}.`
      : "Нет активного ведущего в сети.";
const needImport = c => (c.imported ? "" : "Сначала загрузите приключение.");
const bossWhy = c =>
  c.selected.length === 1 && c.selected[0].actor?.getFlag(MODULE_ID, "boss")
    ? ""
    : "Выделите один токен Распределителя.";
export const first = (...reasons) => reasons.find(Boolean) ?? "";

// Команды по ситуации. Существующие макросы и API остаются прямым способом запуска.
export const ACTIONS = [
  {
    group: "Приключение",
    id: "import",
    icon: "fa-download",
    label: c => (c.imported ? "Повторный импорт…" : "Загрузить приключение…"),
    why: gmWhy,
    run: () => api().openWelcome?.()
  },
  {
    group: "Приключение",
    id: "intro",
    icon: "fa-book-open",
    label: () => "Журнал ведущего",
    safe: true,
    why: c =>
      game.journal.get(c.ids.journalIntro)
        ? ""
        : "Журнал приключения не загружен.",
    run: c =>
      game.journal
        .get(c.ids.journalIntro)
        ?.sheet?.render({ force: true, pageId: c.ids.journalIntroPage })
  },
  {
    group: "Приключение",
    id: "view-lower",
    icon: "fa-eye",
    label: () => "Нижняя палуба",
    safe: true,
    why: c => (game.scenes.get(c.ids.sceneLower) ? "" : "Сцена не загружена."),
    run: c => game.scenes.get(c.ids.sceneLower)?.view()
  },
  {
    group: "Приключение",
    id: "view-upper",
    icon: "fa-eye",
    label: () => "Верхняя палуба",
    safe: true,
    why: c => (game.scenes.get(c.ids.sceneUpper) ? "" : "Сцена не загружена."),
    run: c => game.scenes.get(c.ids.sceneUpper)?.view()
  },
  {
    group: "Бой",
    id: "start",
    icon: "fa-swords",
    label: () => "Бой в комнате…",
    why: c => first(needImport(c), gmWhy(c)),
    run: () => startBattle()
  },
  {
    group: "Бой",
    id: "end",
    icon: "fa-door-open",
    label: () => "Вернуться на палубу",
    why: c =>
      first(gmWhy(c), c.unfinished.length ? "" : "Нет незавершённых боёв."),
    run: () => api().endBattle?.()
  },
  {
    group: "Бой",
    id: "deploy",
    icon: "fa-people-group",
    label: () => "Расставить группу…",
    why: c => first(needImport(c), gmWhy(c)),
    run: () => api().deploy?.()
  },
  {
    group: "Бой",
    id: "encounter",
    icon: "fa-list-ol",
    label: () => "Столкновение",
    why: c => first(gmWhy(c), c.scene ? "" : "Откройте сцену."),
    run: () => api().encounter?.()
  },
  {
    group: "Боссы",
    id: "distributor",
    icon: "fa-gears",
    label: () => "Распределитель",
    why: c =>
      first(
        gmWhy(c),
        c.scene?.regions.some(r => r.getFlag(MODULE_ID, "zone"))
          ? ""
          : bossWhy(c)
      ),
    run: () => api().distributor?.("menu")
  },
  {
    group: "Боссы",
    id: "repair",
    icon: "fa-screwdriver-wrench",
    label: () => "В мастерскую",
    why: c => first(gmWhy(c), bossWhy(c)),
    run: () => api().distributor?.("repair")
  },
  {
    group: "Боссы",
    id: "phase",
    icon: "fa-forward",
    label: () => "Фаза Санты",
    why: c => {
      const p = c.selected[0]?.actor?.getFlag(MODULE_ID, "phase");
      return first(
        gmWhy(c),
        c.selected.length === 1 && (p === 1 || p === 2)
          ? ""
          : "Выделите Санту первой или второй формы."
      );
    },
    run: () => api().nextPhase?.()
  },
  {
    group: "Сцена",
    id: "light",
    icon: "fa-lightbulb",
    label: () => "Свет и зрение",
    why: c => first(gmWhy(c), c.scene ? "" : "Откройте сцену."),
    run: () => api().setLighting?.()
  },
  {
    group: "Сцена",
    id: "light-reset",
    icon: "fa-lightbulb-slash",
    label: () => "Сбросить свет",
    why: c =>
      first(
        gmWhy(c),
        !c.scene
          ? "Откройте сцену."
          : c.scene.getFlag(MODULE_ID, "lighting")
            ? ""
            : "Освещение этой сцены не менялось."
      ),
    run: () => api().resetLighting?.()
  },
  {
    group: "Стол игроков",
    id: "seats",
    icon: "fa-chair",
    label: () => "Число мест",
    why: c => first(gmWhy(c), c.landing ? "" : "Стартовая сцена не загружена."),
    run: () => api().setPlayersDialog?.()
  },
  {
    group: "Стол игроков",
    id: "welcome-text",
    icon: "fa-pen-fancy",
    label: () => "Текст приветствия",
    why: c => (c.landing ? "" : "Стартовая сцена не загружена."),
    run: () => api().editLanding?.()
  }
];

// Подтверждение для команд, меняющих карту игроков.
async function confirm(title, text, label) {
  return foundry.applications.api.DialogV2.wait({
    window: { title },
    classes: ["bsk-pick-dialog"],
    content: `<p>${text}</p>`,
    buttons: [
      {
        action: "ok",
        label,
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

async function openRoomJournal(room) {
  const link = journalLinks(await loadIds()).get(room);
  const entry = link && game.journal.get(link.entryId);
  if (!entry)
    return ui.notifications.warn(
      `Страница журнала комнаты №${room} не найдена.`
    );
  entry.sheet.render({
    force: true,
    ...(link.pageId ? { pageId: link.pageId } : {})
  });
}

export async function perform(btn) {
  const act = btn.dataset.bsk;
  const scene = btn.dataset.scene ? game.scenes.get(btn.dataset.scene) : null;
  const room = Number(btn.dataset.room) || 0;
  const ids = await loadIds();
  // Просмотр и журнал: только у этого ведущего, без записи документов.
  if (act === "view")
    return scene ? scene.view() : ui.notifications.warn("Сцена не найдена.");
  if (act === "journal") return openRoomJournal(room);
  if (act === "action") {
    const def = ACTIONS.find(a => a.id === btn.dataset.id);
    const c = context(ids);
    const reason = def?.why(c);
    if (!def || reason) return reason && ui.notifications.warn(reason);
    return def.run(c);
  }
  if (!scene) return ui.notifications.warn("Сцена не найдена.");
  const name = esc(scene.name);
  if (act === "deploy-room") return deployWithPreview(room, "battle");
  if (act === "battle" || act === "continue") {
    const ongoing = !!scene.getFlag(MODULE_ID, "origin");
    const text = ongoing
      ? `Продолжить бой в «${name}»? Карта станет активной у игроков, недостающие герои будут добавлены, состояние оставшихся не изменится.`
      : `Начать бой в «${name}»? Герои с текущей палубы перейдут на карту, и она станет активной у игроков.`;
    if (
      !(await confirm(
        ongoing ? "Продолжить бой" : "Бой в комнате",
        text,
        ongoing ? "Продолжить" : "Начать бой"
      ))
    )
      return;
    if (!isBattleGM()) return;
    return startBattle(scene.id);
  }
  if (act === "return") {
    if (
      !(await confirm(
        "Вернуться на палубу",
        `Вернуть героев из «${name}» на исходную палубу? Хиты и эффекты сохраняются, палуба станет активной у игроков.`,
        "Вернуть героев"
      ))
    )
      return;
    if (!isBattleGM()) return;
    return returnFromBattle(scene.id);
  }
}
