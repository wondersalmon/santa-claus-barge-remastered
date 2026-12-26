import assert from "node:assert/strict";
import test from "node:test";
import { REQUIRED, parseVersion, selectFiles, unusedAssets } from "./files.mjs";

test("служебные файлы LevelDB не попадают в архив", () => {
  assert.deepEqual(
    selectFiles([
      ...REQUIRED,
      "packs/adventure/LOCK",
      "packs/landing/LOG",
      "packs/landing/LOG.old"
    ]),
    [...REQUIRED].sort()
  );
});

test("части крупных скриптов попадают в архив", () => {
  const parts = ["battle", "landing", "distributor", "control"].map(
    dir => `scripts/${dir}/part.mjs`
  );
  assert.deepEqual(
    selectFiles([...REQUIRED, ...parts]),
    [...REQUIRED, ...parts].sort()
  );
});

test("лишний файл останавливает упаковку", () => {
  for (const name of [
    "AGENTS.md",
    "docs/README.md",
    "CHANGELOG.md",
    "files/music/01.ogg",
    "scripts/main.mjs.map",
    "scripts/old/main.mjs",
    "scripts/battle/deep/start.mjs",
    "scripts/battle/notes.json",
    "assets/maps/deck.psd",
    "assets/music/01-calm.ogg.part",
    "assets/Thumbs.db",
    ".env",
    "tests/content.test.mjs",
    "packs/adventure/LOST",
    "assets/npc/elves/Копия.webp",
    "assets/fonts/other.ttf"
  ])
    assert.throws(
      () => selectFiles([...REQUIRED, name]),
      new RegExp(name.replace(/[.\\]/g, "\\$&")),
      name
    );
});

test("пропажа обязательного файла, включая лицензии, останавливает упаковку", () => {
  for (const name of REQUIRED)
    assert.throws(
      () => selectFiles(REQUIRED.filter(other => other !== name)),
      /не хватает/,
      name
    );
});

test("картинки и музыка без ссылок находятся", () => {
  const text = "modules/x/assets/maps/a.webp assets/npc/elves/e.webp";
  assert.deepEqual(
    unusedAssets(
      [
        "module.json",
        "assets/maps/a.webp",
        "assets/npc/elves/e.webp",
        "assets/tokens/elves/e.webp",
        "assets/tokens/elves/old.webp",
        "assets/music/b.ogg"
      ],
      text
    ),
    ["assets/tokens/elves/old.webp", "assets/music/b.ogg"]
  );
});

test("версии", () => {
  assert.deepEqual(parseVersion("1.0.0"), {
    version: "1.0.0",
    core: "1.0.0",
    beta: false
  });
  assert.deepEqual(parseVersion("1.0.0-beta.2"), {
    version: "1.0.0-beta.2",
    core: "1.0.0",
    beta: true
  });
  for (const bad of [
    "",
    undefined,
    "v1.0.0",
    "1.0",
    "01.0.0",
    "1.0.0-rc.1",
    "1.0.0-beta.0",
    "1.0.0; rm"
  ])
    assert.throws(() => parseVersion(bad), /Версия/);
});
