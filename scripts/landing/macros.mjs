// Макросы стартовой сцены: создаются после импорта, дубли удаляются.
import { MODULE_ID, loadIds } from "../shared.mjs";

const MACROS = [
  {
    key: "edit-landing",
    name: "Оформить стартовую сцену",
    img: "icons/svg/book.svg",
    cmd: "editLanding",
    level: 0
  },
  {
    key: "place-heroes",
    name: "Расставить героев по досье",
    img: "icons/svg/book.svg",
    cmd: "placeHeroes",
    level: 0
  },
  {
    key: "roll-stats",
    name: "Бросить характеристики",
    img: "icons/svg/d20-grey.svg",
    cmd: "rollStats",
    level: 2
  },
  {
    key: "set-players",
    name: "Изменить число мест",
    img: "icons/svg/hanging-sign.svg",
    cmd: "setPlayersDialog",
    level: 0
  },
  {
    key: "reset-rolls",
    name: "Сбросить броски характеристик",
    img: "icons/svg/cancel.svg",
    cmd: "resetRolls",
    level: 0
  }
];

// Макросы создаются в мире, если их нет (импорт из компендиума не нужен); игрокам макрос броска кладётся на панель.
let macrosBusy = null;
export function ensureMacros() {
  macrosBusy ??= ensureMacrosOnce().finally(() => {
    macrosBusy = null;
  });
  return macrosBusy;
}

async function ensureMacrosOnce() {
  const ids = await loadIds();
  if (!game.scenes.get(ids.sceneLanding)) return;
  if (game.user.isGM) {
    if (!game.users.activeGM?.isSelf) return;
    const seen = new Set();
    const dupes = [...game.macros]
      .sort((a, b) => Number(!!b.folder) - Number(!!a.folder))
      .filter(x => {
        const k = x.getFlag(MODULE_ID, "key");
        if (!MACROS.some(d => d.key === k)) return false;
        if (seen.has(k)) return true;
        seen.add(k);
        return false;
      })
      .map(x => x.id);
    if (dupes.length) await Macro.deleteDocuments(dupes);
    for (const d of MACROS) {
      const have = game.macros.find(x => x.getFlag(MODULE_ID, "key") === d.key);
      if (have) continue;
      await Macro.create({
        name: d.name,
        type: "script",
        img: d.img,
        scope: "global",
        command: `game.modules.get("${MODULE_ID}")?.api?.${d.cmd}?.();`,
        ownership: { default: d.level },
        flags: { [MODULE_ID]: { key: d.key } }
      });
    }
  } else {
    const macro = game.macros.find(
      x => x.getFlag(MODULE_ID, "key") === "roll-stats"
    );
    if (!macro || game.user.getFlag(MODULE_ID, "rollMacroGiven")) return;
    if (Object.values(game.user.hotbar ?? {}).includes(macro.id))
      return game.user.setFlag(MODULE_ID, "rollMacroGiven", true);
    const slot = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].find(
      n => !game.user.hotbar?.[n]
    );
    if (slot) {
      await game.user.assignHotbarMacro(macro, slot);
      await game.user.setFlag(MODULE_ID, "rollMacroGiven", true);
    }
  }
}
