// Вход модуля: настройки, хуки и api. Окно приветствия — в welcome.mjs, загрузка приключения — в import.mjs.
import { deploy, deployWithPreview, initDeployment } from "./deployment.mjs";
import { distributor, initDistributor } from "./distributor.mjs";
import { encounter, nextPhase } from "./encounter.mjs";
import {
  startBattle,
  endBattle,
  returnFromBattle,
  unfinishedBattles,
  ensureBattleMacros
} from "./battle.mjs";
import { openControl } from "./control.mjs";
import { setLighting, resetLighting } from "./lighting.mjs";
import { editLanding, registerLandingText } from "./editor.mjs";
import {
  redrawSoon,
  importLanding,
  initLanding,
  placeHeroes,
  rollStats,
  resetRolls,
  setPlayerCount,
  setPlayersDialog
} from "./landing.mjs";
import { guardImport, importAdventure } from "./import.mjs";
import { MODULE_ID, loadIds } from "./shared.mjs";
import {
  animationHint,
  animationLabel,
  animationText,
  openWelcome
} from "./welcome.mjs";

export { guardImport, importAdventure, importLosses } from "./import.mjs";

Hooks.once("init", () => {
  registerLandingText(redrawSoon);
  game.settings.register(MODULE_ID, "animations", {
    name: animationLabel,
    hint: animationHint,
    type: Boolean,
    default: false,
    scope: "world",
    config: true
  });
  initDeployment();
  initDistributor();
  // Горячая клавиша без назначения по умолчанию, только для ведущего
  game.keybindings?.register(MODULE_ID, "control", {
    name: "Открыть «Управление приключением»",
    hint: "Компактное окно ведущего: сцена, группа, незавершённые бои, поиск комнат и журнал.",
    editable: [],
    restricted: true,
    onDown: () => {
      openControl().catch(e => console.error(MODULE_ID, e));
      return true;
    }
  });
  // Кнопка в инструментах токенов — работает и в пустом мире, игрокам не показывается
  Hooks.on("getSceneControlButtons", controls => {
    const tokens = controls?.tokens;
    if (!game.user.isGM || !tokens?.tools || Array.isArray(controls)) return;
    tokens.tools.bskControl = {
      name: "bskControl",
      title: "Управление приключением",
      icon: "fa-solid fa-compass",
      order: Object.keys(tokens.tools).length + 1,
      button: true,
      visible: true,
      onChange: () => {
        openControl().catch(e => console.error(MODULE_ID, e));
      }
    };
  });
  game.settings.register(MODULE_ID, "showWelcome", {
    name: "Показывать окно загрузки приключения",
    hint: "Окно с настройками и кнопкой «Загрузить приключение» при входе в мир. Выключается после загрузки.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    requiresReload: false
  });
});

Hooks.once("ready", () => {
  game.modules.get(MODULE_ID).api = {
    editLanding,
    deploy,
    deployWithPreview,
    distributor,
    encounter,
    nextPhase,
    openWelcome,
    openControl,
    importAdventure,
    importLanding,
    placeHeroes,
    rollStats,
    resetRolls,
    setPlayerCount,
    setPlayersDialog,
    startBattle,
    endBattle,
    returnFromBattle,
    unfinishedBattles,
    setLighting,
    resetLighting,
    animationStatus: animationText
  };
  initLanding();
  // Фактическое состояние анимаций рядом с переключателем настройки
  Hooks.on("renderSettingsConfig", (_app, html) => {
    const root = html instanceof HTMLElement ? html : html?.[0];
    const group = root
      ?.querySelector(`[name="${MODULE_ID}.animations"]`)
      ?.closest(".form-group");
    if (!group) return;
    const line =
      group.querySelector(".bsk-anim-status") ??
      group.appendChild(
        Object.assign(document.createElement("p"), {
          className: "hint bsk-anim-status"
        })
      );
    line.setAttribute("role", "status");
    line.textContent = "Сейчас: " + animationText();
  });
  Hooks.on("preImportAdventure", guardImport);
  // импорт из компендиума вручную тоже выключает окно приветствия
  Hooks.on("importAdventure", async adventure => {
    const ids = await loadIds();
    if (game.users.activeGM?.isSelf && adventure.id === ids.adventureId) {
      await game.settings.set(MODULE_ID, "showWelcome", false);
      setTimeout(
        () => ensureBattleMacros().catch(e => console.error(MODULE_ID, e)),
        1000
      );
    }
  });
  ensureBattleMacros().catch(e => console.error(MODULE_ID, e));
  // после импорта приключения макросы нужны, когда появилась сцена нижней палубы (остальные сцены игнорируем)
  Hooks.on("createScene", async scene => {
    if (!game.users.activeGM?.isSelf) return;
    const ids = await loadIds();
    if (scene.id === ids.sceneLower)
      setTimeout(
        () => ensureBattleMacros().catch(e => console.error(MODULE_ID, e)),
        6000
      );
  });
  if (!game.users.activeGM?.isSelf) return;
  if (game.system.id !== "dnd5e") {
    ui.notifications.warn(
      "Баржа Санта-Клаусина Remastered рассчитана на систему D&D 5e."
    );
    return;
  }
  if (game.settings.get(MODULE_ID, "showWelcome"))
    openWelcome().catch(e => {
      console.error(MODULE_ID, e);
      ui.notifications.error(
        "Баржа Санта-Клаусина Remastered: не удалось открыть окно приветствия (см. консоль)."
      );
    });
});
