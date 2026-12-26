import { MODULE_ID } from "./shared.mjs";
const ANIMATIONS = {
  enabled: true,
  line: {
    warn: "#ff3b30",
    warnFile: "jb2a.template_line.lava-spout.001.001.loop.orangeyellow.30ft",
    strike: "jb2a.gust_of_wind.veryfast",
    onTarget: "jb2a.impact.ground_crack.orange.01"
  },
  cone: {
    warn: "#ff9500",
    warnFile: "jb2a.template_cone_5e.lightning.01.loop.bluepurple.30ft",
    strike: "jb2a.breath_weapons.fire.cone.orange.01",
    onTarget: "jb2a.explosion.01.orange"
  },
  circle: {
    warn: "#5e5ce6",
    warnFile: "jb2a.template_circle.radar.loop.001.800px.greenpurple",
    strike: "jb2a.antilife_shell.blue_with_circle",
    strikeDuration: 6000,
    onTarget: null
  },
  rectangle: {
    warn: "#32ade6",
    warnFile: "jb2a.magic_signs.circle.02.divination.loop.blue",
    strike: "jb2a.magic_signs.circle.02.divination.complete.blue",
    onTarget: "jb2a.dizzy_stars.200px.blueorange"
  }
};

// Эффекты из серверного макроса. Отказ базы или Sequencer не прерывает ход.
export function missingAnimationModules() {
  const missing = [];
  if (!globalThis.Sequence || !globalThis.Sequencer?.Database)
    missing.push("Sequencer");
  if (!["JB2A_DnD5e", "jb2a_patreon"].some(id => game.modules.get(id)?.active))
    missing.push("JB2A");
  return missing;
}
// null — ключ настройки не зарегистрирован.
function settingOn() {
  try {
    return !!game.settings.get(MODULE_ID, "animations");
  } catch {
    return null;
  }
}
const animationFiles = () =>
  Object.values(ANIMATIONS)
    .filter(s => typeof s === "object")
    .flatMap(s => [s.warnFile, s.strike, s.onTarget])
    .filter(Boolean);
function missingFiles() {
  const db = globalThis.Sequencer?.Database;
  if (!db?.entryExists) return null;
  return animationFiles().filter(file => {
    try {
      return !db.entryExists(file);
    } catch {
      return true;
    }
  });
}

// Строка для окна ведущего: настройка, модули и ресурсы различаются отдельно.
export function animationStatus() {
  const setting = settingOn();
  const missing = missingAnimationModules();
  const modules =
    "Sequencer " +
    (missing.includes("Sequencer") ? "не активен" : "активен") +
    ", JB2A " +
    (missing.includes("JB2A") ? "не активен" : "активен");
  if (setting === null)
    return (
      "Настройка анимаций не найдена. " +
      modules +
      ". Бой идёт без визуализации."
    );
  if (!setting) return "Анимации выключены в настройках. " + modules + ".";
  if (missing.length)
    return (
      "Анимации включены, но не активен модуль: " +
      missing.join(", ") +
      ". Бой идёт без визуализации."
    );
  const files = missingFiles();
  if (!files) return "Анимации включены, но база Sequencer ещё не готова.";
  const total = animationFiles().length;
  if (files.length === total)
    return (
      "Анимации включены, но ресурсы JB2A недоступны (0 из " +
      total +
      "). Бой идёт без визуализации."
    );
  if (files.length)
    return (
      "Анимации работают частично: недоступно ресурсов JB2A " +
      files.length +
      " из " +
      total +
      "."
    );
  return "Анимации работают: Sequencer и JB2A доступны.";
}

// Одно предупреждение ведущему за сессию на причину, а не на каждую цель или зону.
const warned = new Set();
function warnOnce(reason) {
  if (warned.has(reason) || !game.user?.isGM) return;
  warned.add(reason);
  ui.notifications?.warn(
    "Анимации Баржи: " + reason + " Зарядка и удар работают без визуализации."
  );
}
const animOn = () => {
  if (!settingOn()) return false;
  const missing = missingAnimationModules();
  if (missing.length) {
    warnOnce("не активен модуль " + missing.join(", ") + ".");
    return false;
  }
  return true;
};
function fileOk(file) {
  if (Sequencer.Database.entryExists(file)) return true;
  warnOnce("ресурсы JB2A недоступны, часть эффектов пропущена.");
  return false;
}

function playPhase(token) {
  if (!animOn() || !token) return;
  const file = ANIMATIONS.rectangle.strike;
  if (!fileOk(file)) return;
  return new Sequence()
    .effect()
    .file(file)
    .atLocation(token)
    .scaleToObject(1.5)
    .aboveLighting()
    .play();
}
const warningPrefix = "bsk-telegraph-";
const warnName = region => warningPrefix + region.id;

// Sequencer может восстановить постоянный эффект после удаления его области.
export async function clearStaleWarnings(scene) {
  const manager = globalThis.Sequencer?.EffectManager;
  if (!manager?.getEffects || !scene || !game.users.activeGM?.isSelf) return;
  const expired = new Set();
  for (const effect of manager.getEffects({ sceneId: scene.id })) {
    const name = effect.data?.name;
    if (!name?.startsWith(warningPrefix)) continue;
    const region = scene.regions.get(name.slice(warningPrefix.length));
    const zone = region?.getFlag(MODULE_ID, "zone");
    if (!zone || zone.active) expired.add(name);
  }
  for (const name of expired)
    await manager.endEffects({ name, sceneId: scene.id });
}

function styleFor(region) {
  const type = region.shapes?.[0]?.type;
  if (type === "line") return ANIMATIONS.line;
  if (type === "cone") return ANIMATIONS.cone;
  if (
    type === "circle" ||
    type === "ellipse" ||
    type === "emanation" ||
    type === "ring"
  )
    return ANIMATIONS.circle;
  return ANIMATIONS.rectangle;
}

// Предупреждение до «Удара»: анимация JB2A внутри зоны и тонкий пульсирующий контур по её точной форме.
async function playWarning(region) {
  if (!animOn()) return;
  // Повторный вызов для той же зоны не создаёт второй постоянный эффект.
  if (
    Sequencer.EffectManager?.getEffects?.({
      name: warnName(region),
      sceneId: region.parent?.id
    })?.length
  )
    return;
  const style = styleFor(region);
  const shape = region.shapes?.[0];
  const seq = new Sequence();

  if (style.warnFile && shape && fileOk(style.warnFile)) {
    const effect = seq
      .effect()
      .name(warnName(region))
      .file(style.warnFile)
      .aboveLighting()
      .persist();
    if (shape.type === "line") {
      const rad = Math.toRadians(shape.rotation ?? 0);
      const mid = {
        x: shape.x + (Math.cos(rad) * shape.length) / 2,
        y: shape.y + (Math.sin(rad) * shape.length) / 2
      };
      effect
        .atLocation(mid)
        .rotate(-(shape.rotation ?? 0))
        .size({ width: shape.length * 1.2, height: shape.width * 1.7 })
        .opacity(0.85);
    } else if (shape.type === "cone") {
      const rad = Math.toRadians(shape.rotation ?? 0);
      effect
        .atLocation({ x: shape.x, y: shape.y })
        .stretchTo({
          x: shape.x + Math.cos(rad) * shape.radius,
          y: shape.y + Math.sin(rad) * shape.radius
        })
        .opacity(0.6);
    } else {
      const b = region.bounds;
      effect
        .atLocation({ x: b.x + b.width / 2, y: b.y + b.height / 2 })
        .size(Math.max(b.width, b.height) * 1.05);
    }
  }

  if (style.warn) {
    for (const poly of region.polygons ?? []) {
      const points = [];
      for (let i = 0; i < poly.points.length; i += 2)
        points.push({ x: poly.points[i], y: poly.points[i + 1] });
      seq
        .effect()
        .name(warnName(region))
        .shape("polygon", {
          points,
          fillColor: style.warn,
          fillAlpha: 0.08,
          lineSize: 3,
          lineColor: style.warn
        })
        .atLocation({ x: 0, y: 0 })
        .aboveLighting()
        .persist()
        .loopProperty("alphaFilter", "alpha", {
          from: 0.4,
          to: 1,
          duration: 900,
          pingPong: true
        });
    }
  }
  await seq.play();
  const current = region.parent?.regions.get(region.id);
  if (!current || current.getFlag(MODULE_ID, "zone")?.active)
    await endWarning(region);
}

async function endWarning(region) {
  if (!globalThis.Sequencer?.EffectManager) return;
  await Sequencer.EffectManager.endEffects({
    name: warnName(region),
    sceneId: region.parent.id
  });
}

// Эффект срабатывания по зоне и по целям.
function playStrike(regions, targetIds) {
  if (!animOn()) return;
  const seq = new Sequence();
  for (const region of regions) {
    const style = styleFor(region);
    const shape = region.shapes?.[0];
    if (!style.strike || !shape || !fileOk(style.strike)) continue;
    const effect = seq.effect().file(style.strike).aboveLighting();
    if (shape.type === "line" || shape.type === "cone") {
      const reach = shape.type === "line" ? shape.length : shape.radius;
      const rad = Math.toRadians(shape.rotation ?? 0);
      effect.atLocation({ x: shape.x, y: shape.y }).stretchTo({
        x: shape.x + Math.cos(rad) * reach,
        y: shape.y + Math.sin(rad) * reach
      });
    } else {
      const b = region.bounds;
      effect
        .atLocation({ x: b.x + b.width / 2, y: b.y + b.height / 2 })
        .size(Math.max(b.width, b.height) * 1.1);
      if (style.strikeDuration)
        effect.duration(style.strikeDuration).fadeOut(800);
    }
  }
  const onTarget = regions.map(styleFor).find(s => s.onTarget)?.onTarget;
  if (onTarget && fileOk(onTarget)) {
    for (const id of targetIds) {
      const t = canvas.tokens.get(id);
      if (t)
        seq
          .effect()
          .file(onTarget)
          .atLocation(t)
          .scaleToObject(1.5)
          .delay(400)
          .aboveLighting();
    }
  }
  return seq.play();
}

export function animate(which, ...args) {
  Promise.resolve()
    .then(() =>
      ({
        warn: playWarning,
        end: endWarning,
        hit: playStrike,
        phase: playPhase
      })[which](...args)
    )
    .catch(e => console.warn("Баржа | Пропущен визуальный эффект", e));
}
