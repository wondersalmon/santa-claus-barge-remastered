// Рукописные надписи на досье и кнопка броска.
import { drawLandingText } from "../editor.mjs";
import { IDS, MODULE_ID, loadIds } from "../shared.mjs";
import {
  getSlots,
  heroActor,
  place,
  playerOf,
  sealedTokens
} from "./common.mjs";
import { removeHint, renderHint } from "./hints.mjs";
import { isHeroOwner, rollStats } from "./stats.mjs";

// Надписи на досье рисуются на каждом клиенте поверх сцены из данных токена (имя, класс, характеристики) без документов Drawing.
const INK = 0x1d2a5a;
let overlay = null;
let overlayBusy = false;

function classLine(actor) {
  const cls = actor?.itemTypes?.class?.[0];
  if (!cls) return "";
  const sub = actor.itemTypes.subclass?.[0];
  const lvl = cls.system?.levels ?? actor.system?.details?.level;
  return `${cls.name}${sub ? ` (${sub.name})` : ""}${lvl ? ` ${lvl}` : ""}`;
}

// Рукописный шрифт: файл assets/fonts/hand.ttf из модуля, а если его нет, ближайший системный.
const HAND_STACK =
  "BskHand, 'Segoe Script', 'Bradley Hand', 'Ink Free', 'Comic Sans MS', cursive";
let handLoading = null;
function loadHand() {
  handLoading ??= (async () => {
    if (!(await loadIds()).handFont) return;
    try {
      const face = new FontFace(
        "BskHand",
        `url("modules/${MODULE_ID}/assets/fonts/hand.ttf")`
      );
      await face.load();
      document.fonts.add(face);
    } catch {
      // файла шрифта нет: остаётся запасной список
    }
  })();
  return handLoading;
}

function inkText(text, size, opts = {}) {
  const t = new PIXI.Text(String(text), {
    fontFamily: HAND_STACK,
    fontSize: size,
    fill: opts.fill ?? INK,
    fontWeight: opts.bold ? "bold" : "normal"
  });
  if (opts.fit && t.width > opts.fit) t.scale.set(opts.fit / t.width);
  return t;
}

async function redrawOverlay() {
  if (overlayBusy) return;
  overlayBusy = true;
  try {
    const ids = await loadIds();
    if (canvas.scene?.id !== ids.sceneLanding) return removeHint();
    await loadHand();
    overlay?.destroy({ children: true });
    overlay = null;
    const scene = canvas.scene;
    // сцена закрывается: canvas.scene ещё прежняя, а canvas.ready уже снят. Новая сцена вызовет canvasReady
    if (!canvas.ready || scene?.id !== ids.sceneLanding || !canvas.interface)
      return removeHint();
    const slots = getSlots(scene);
    const grid = scene.grid.size;
    overlay = new PIXI.Container();
    overlay.eventMode = "passive";
    canvas.interface.addChild(overlay);
    drawLandingText(overlay);
    try {
      renderHint(scene, redrawSoon);
    } catch (err) {
      console.error(`${MODULE_ID} | не удалось показать подсказку`, err);
    }
    for (const token of sealedTokens(scene)) {
      if (token.hidden && !game.user.isGM) continue;
      const at = place(token);
      const cx = at.x + (at.width * grid) / 2,
        cy = at.y + (at.height * grid) / 2;
      const s = slots.find(
        p => Math.abs(cx - p.x) <= 110 && Math.abs(cy - p.y) <= 110
      );
      if (!s) continue;
      const tx = s.ticketX + 278;
      const name = inkText(heroActor(token)?.name || token.name, 28, {
        fit: 250
      });
      name.anchor.set(0, 1);
      name.position.set(tx, s.ticketY + 110);
      overlay.addChild(name);
      const cls = inkText(classLine(heroActor(token)), 19, { fit: 250 });
      cls.anchor.set(0, 1);
      cls.position.set(tx, s.ticketY + 166);
      overlay.addChild(cls);
      const player = playerOf(heroActor(token));
      if (player) {
        const sig = inkText(player, 22, { fit: 160 });
        sig.anchor.set(0, 1);
        sig.position.set(tx + 88, s.ticketY + 236);
        overlay.addChild(sig);
      }
      const st = token.getFlag(MODULE_ID, "stats");
      if (Array.isArray(st) && st.length === 6) {
        st.forEach((v, k) => {
          const t = inkText(String(v), 22, { bold: true });
          t.anchor.set(0.5, 0.5);
          t.position.set(s.ticketX + 30 + k * 84 + 39, s.ticketY + 305);
          overlay.addChild(t);
        });
      } else if (isHeroOwner(token)) {
        const btn = new PIXI.Container();
        const bg = new PIXI.Graphics();
        if (bg.drawRoundedRect) {
          bg.lineStyle(2, 0x6b1f19)
            .beginFill(0xf3ecdc)
            .drawRoundedRect(0, 0, 180, 24, 6)
            .endFill();
        } else {
          bg.roundRect(0, 0, 180, 24, 6)
            .fill({ color: 0xf3ecdc })
            .stroke({ width: 2, color: 0x6b1f19 });
        }
        const label = new PIXI.Text("БРОСИТЬ ХАРАКТЕРИСТИКИ", {
          fontFamily: "Georgia, serif",
          fontSize: 10,
          fontWeight: "bold",
          fill: 0x6b1f19,
          letterSpacing: 0.5
        });
        label.anchor.set(0.5);
        label.position.set(90, 12);
        btn.addChild(bg, label);
        btn.position.set(s.ticketX + 278, s.ticketY + 188);
        btn.eventMode = "static";
        btn.cursor = "pointer";
        btn.on("pointerdown", ev => {
          ev.stopPropagation();
          btn.eventMode = "none";
          btn.cursor = "default";
          btn.alpha = 0.5;
          rollStats(token).catch(e => console.error(MODULE_ID, e));
        });
        overlay.addChild(btn);
      }
    }
  } catch (err) {
    console.error(`${MODULE_ID} | не удалось нарисовать надписи`, err);
  } finally {
    overlayBusy = false;
  }
}

let overlayTimer = null;
export function redrawSoon() {
  if (IDS && canvas.scene?.id !== IDS.sceneLanding) return;
  clearTimeout(overlayTimer);
  overlayTimer = setTimeout(redrawOverlay, 100);
}

// Сцена закрывается: надписи и подсказка убираются вместе с ней.
export function clearOverlay() {
  clearTimeout(overlayTimer);
  if (overlay && !overlay.destroyed) overlay.destroy({ children: true });
  overlay = null;
  removeHint();
}
