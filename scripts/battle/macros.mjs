// Макросы ведущего: создаются после импорта, дубли удаляются.
import { MODULE_ID, loadIds } from "../shared.mjs";

const MACROS = [
  {
    key: "deploy",
    name: "Быстрая расстановка",
    img: "icons/svg/book.svg",
    cmd: "deploy"
  },
  {
    key: "battle-start",
    name: "Бой в комнате",
    img: "icons/svg/sword.svg",
    cmd: "startBattle"
  },
  {
    key: "battle-end",
    name: "Вернуться на палубу",
    img: "icons/svg/door-exit.svg",
    cmd: "endBattle"
  },
  {
    key: "lighting-set",
    name: "Свет и зрение",
    img: "icons/svg/light.svg",
    cmd: "setLighting"
  },
  {
    key: "lighting-reset",
    name: "Сбросить свет",
    img: "icons/svg/light-off.svg",
    cmd: "resetLighting"
  },
  {
    key: "control",
    name: "Управление приключением",
    img: "icons/svg/castle.svg",
    cmd: "openControl"
  }
];

// Один выполняющийся проход: createScene приходит по разу на каждую сцену импорта.
let macrosBusy = null;
export function ensureBattleMacros() {
  macrosBusy ??= ensureBattleMacrosOnce().finally(() => {
    macrosBusy = null;
  });
  return macrosBusy;
}

async function ensureBattleMacrosOnce() {
  if (!game.users.activeGM?.isSelf) return;
  const ids = await loadIds();
  if (!game.scenes.get(ids.sceneLower)) return;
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
    if (game.macros.find(x => x.getFlag(MODULE_ID, "key") === d.key)) continue;
    await Macro.create({
      name: d.name,
      type: "script",
      img: d.img,
      scope: "global",
      command: `game.modules.get("${MODULE_ID}")?.api?.${d.cmd}?.();`,
      ownership: { default: 0 },
      flags: { [MODULE_ID]: { key: d.key } }
    });
  }
}
