// Свет, зрение и двери: смена и возврат снимка.
import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { resetLighting, setLighting } from "../scripts/lighting.mjs";
import { ID, collection, doc, installFoundry } from "./fixtures/foundry.mjs";
import { near, world } from "./fixtures/world.mjs";

let errors, warnings, prompt, hero, light;
beforeEach(() => {
  ({ errors, warnings } = installFoundry());
  foundry.applications.api.DialogV2.prompt = async () => prompt;
  prompt = "dark";
  hero = doc({
    id: "h",
    actor: { type: "character", hasPlayerOwner: true },
    sight: { enabled: false }
  });
  light = doc({
    tokens: collection([hero]),
    walls: collection([{ id: "door", door: 1, ds: 0 }]),
    environment: { darknessLevel: 0.2, globalLight: { enabled: true } },
    tokenVision: false,
    update(o) {
      Object.assign(this, o);
    },
    updateEmbeddedDocuments(type, rows) {
      for (const row of rows)
        Object.assign(type === "Token" ? hero : this.walls[0], row);
    }
  });
  canvas.scene = light;
});
afterEach(() => {
  assert.equal(errors.length, 0, errors.join(";"));
});

test("lighting is changed and restored", async () => {
  await setLighting();
  assert(hero.sight.enabled);
  light.walls[0].ds = 1;
  await resetLighting();
  assert(!hero.sight.enabled);
  assert.equal(light.walls[0].ds, 0);
  assert.equal(light.environment.darknessLevel, 0.2);
});

// Замок темноты: ядро отбрасывает darknessLevel, ведущий должен узнать об этом и при смене света, и при сбросе.
test("darkness lock is reported", async () => {
  const update = light.update;
  const said = [];
  ui.notifications.warn = m => said.push("warn " + m);
  ui.notifications.info = m => said.push("info " + m);
  light.update = async (data, ...rest) => {
    // как в ядре: поля сливаются, темнота под замком отбрасывается
    const { darknessLevel, ...other } = data.environment ?? {},
      locked = light.environment.darknessLock;
    return update.call(
      light,
      {
        ...data,
        environment: {
          ...light.environment,
          ...other,
          ...(locked ? {} : { darknessLevel })
        }
      },
      ...rest
    );
  };
  await setLighting();
  assert.match(said.pop(), /^info/);
  light.environment.darknessLock = true;
  await resetLighting();
  assert.match(said.pop(), /^warn.*замок темноты/);
  assert(light.getFlag(ID, "lighting"), "снимок остаётся до снятия замка");
  prompt = "bright";
  await setLighting();
  assert.match(
    said.pop(),
    /^warn.*Темнота не изменилась \(0\.9 вместо 0\).*замок темноты/
  );
  light.environment.darknessLock = false;
  await resetLighting();
  assert.match(said.pop(), /^info/);
  assert.equal(light.environment.darknessLevel, 0.2);
  assert.equal(light.getFlag(ID, "lighting"), undefined);
});

// Снимок света живёт, пока значения не сверены.
test("lighting snapshot survives a cancelled reset", async () => {
  const { lower } = world([near("a", 1100, { sight: { enabled: true } })]);
  Object.assign(lower, {
    tokenVision: true,
    environment: { darknessLevel: 0.9, globalLight: { enabled: false } },
    walls: collection([])
  });
  const old = {
    tokenVision: false,
    darkness: 0.2,
    global: true,
    doors: [],
    sight: [
      { _id: "a", sight: { enabled: false } },
      { _id: "gone", sight: { enabled: false } }
    ]
  };
  await lower.setFlag(ID, "lighting", old);
  lower.update = async () => {};
  await resetLighting();
  assert.deepEqual(lower.getFlag(ID, "lighting"), old);
  assert.match(warnings.pop(), /свет сцены/);
  lower.update = async u => {
    Object.assign(lower, u);
  };
  const write = lower.updateEmbeddedDocuments;
  lower.updateEmbeddedDocuments = async () => {};
  lower.tokens.get("a")._source.sight = { enabled: true };
  await resetLighting();
  assert.match(warnings.pop(), /зрение героев: 1/);
  assert(lower.getFlag(ID, "lighting"));
  lower.updateEmbeddedDocuments = write;
  // Имя сцены попадает в окно только экранированным
  const dialogs = foundry.applications.api.DialogV2,
    ask = dialogs.confirm,
    name = lower.name;
  let shown = "";
  dialogs.confirm = async options => {
    shown = options.content;
    return ask(options);
  };
  lower.name = "<b>Трюм</b>";
  await resetLighting();
  dialogs.confirm = ask;
  lower.name = name;
  assert(shown.includes("&#60;b&#62;Трюм") && !shown.includes("<b>"));
  assert.equal(lower.getFlag(ID, "lighting"), undefined);
});
