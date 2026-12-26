// «Баржа Санта-Клаусина: сбор заговорщиков»: загрузка стартовой сцены, расстановка героев по досье, штампы.
// Здесь импорт сцены и подписка на хуки, остальной код в landing/. Другие скрипты подключают этот файл.
import { isActiveGM } from "./landing/common.mjs";
import { ensureMacros } from "./landing/macros.mjs";
import { clearOverlay, redrawSoon } from "./landing/overlay.mjs";
import {
  onLandingToken,
  setPlayerCount,
  syncSealsSoon
} from "./landing/seats.mjs";
import { IDS, MODULE_ID, loadIds } from "./shared.mjs";

export { place } from "./landing/common.mjs";
export { placeHeroes, setPlayersDialog } from "./landing/seats.mjs";
export { resetRolls, rollStats } from "./landing/stats.mjs";
export { ensureMacros, redrawSoon, setPlayerCount };

// Загрузка посадочной сцены из пака landing основного модуля (вызывается окном установки). players: число игроков 1–6.
export async function importLanding({ players } = {}) {
  if (!isActiveGM("Загрузить стартовую сцену может только ведущий.")) return;
  const ids = await loadIds();
  const pack = game.packs.get(`${MODULE_ID}.landing`);
  if (!pack) throw new Error("Компендиум стартовой сцены не найден");
  const adventure = await pack.getDocument(ids.landingAdventureId);
  if (!adventure) throw new Error("Стартовая сцена не найдена в компендиуме");
  const result = await adventure.import({ dialog: true });
  if (
    foundry.utils.isEmpty(result.created) &&
    foundry.utils.isEmpty(result.updated)
  )
    return;
  await ensureMacros();
  if (players) await setPlayerCount(players);
  await game.scenes.get(ids.sceneLanding)?.activate?.();
}

// При первом показе штатной сцены заголовок и досье должны помещаться на экране.
let fitted = false;
async function fitLanding() {
  const ids = await loadIds();
  const scene = canvas.scene;
  if (fitted || !scene || scene.id !== ids.sceneLanding) return;
  fitted = true;
  const { width, height, initial } = scene;
  if (
    width !== 1920 ||
    height !== 1080 ||
    initial.scale !== 1 ||
    initial.x !== 960 ||
    initial.y !== 540 ||
    canvas.stage.scale.x !== 1
  )
    return;
  const hotbar = document.getElementById("hotbar")?.getBoundingClientRect();
  const bottom = hotbar?.height
    ? Math.min(window.innerHeight / 3, window.innerHeight - hotbar.top + 8)
    : 48;
  const scale = Math.min(
    1,
    (window.innerWidth - 96) / width,
    (window.innerHeight - 48 - bottom) / height
  );
  if (scale > 0 && scale < 1)
    canvas.pan({ x: 960, y: 540 + (bottom - 48) / (2 * scale), scale });
}

export function initLanding() {
  ensureMacros().catch(e => console.error(MODULE_ID, e));
  Hooks.on("createMacro", () => ensureMacros().catch(() => {}));
  // сцену могли импортировать из компендиума вручную: макросы нужны без перезагрузки
  Hooks.on("createScene", async scene => {
    const ids = await loadIds();
    if (scene.id === ids.sceneLanding)
      setTimeout(
        () => ensureMacros().catch(e => console.error(MODULE_ID, e)),
        6000
      );
  });
  Hooks.on("createToken", token => {
    onLandingToken(token);
    redrawSoon();
  });
  const onCanvasReady = () => {
    redrawSoon();
    void fitLanding().catch(error => console.error(MODULE_ID, error));
  };
  Hooks.on("canvasReady", onCanvasReady);
  if (canvas.ready) onCanvasReady();
  Hooks.on("canvasTearDown", clearOverlay);
  Hooks.on("updateActor", () => redrawSoon());
  Hooks.on("updateUser", () => redrawSoon());
  Hooks.on("userConnected", () => redrawSoon());
  Hooks.on("createItem", () => redrawSoon());
  Hooks.on("deleteItem", () => redrawSoon());
  Hooks.on("updateItem", () => redrawSoon());
  Hooks.on("refreshToken", obj => {
    if (
      game.users.activeGM?.isSelf &&
      obj.document.parent?.id === IDS?.sceneLanding &&
      !obj.document.getFlag(MODULE_ID, "seal") &&
      !obj.animationContexts?.size
    )
      syncSealsSoon();
  });
  Hooks.on("updateToken", (token, change) => {
    if ("x" in change || "y" in change || "name" in change || "flags" in change)
      onLandingToken(token);
    redrawSoon();
  });
  Hooks.on("deleteToken", token => {
    onLandingToken(token);
    redrawSoon();
  });
  redrawSoon();
}
