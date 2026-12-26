// Проверка состава собранного модуля: node release/stage.mjs [версия]
// Копирует в work/release/stage только разрешённые файлы. Инструментарий релизов для этого не нужен.
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile
} from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { ClassicLevel } from "classic-level";
import { BUILT, STAGE, config, run } from "./lib.mjs";
import { parseVersion, selectFiles, unusedAssets } from "./files.mjs";

async function packText(stage, name) {
  // Открытие базы меняет её файлы, поэтому читаем копию
  const copy = await mkdtemp(path.join(path.dirname(stage), "pack-"));
  try {
    await cp(path.join(stage, "packs", name), copy, { recursive: true });
    const db = new ClassicLevel(copy, {
      keyEncoding: "utf8",
      valueEncoding: "utf8",
      createIfMissing: false
    });
    await db.open();
    try {
      const values = await db.values().all();
      if (!values.length) throw new Error(`Пакет ${name} пуст`);
      return values.join("\n");
    } finally {
      await db.close();
    }
  } finally {
    await rm(copy, { recursive: true, force: true });
  }
}

export async function stage(version) {
  if (!existsSync(path.join(BUILT, "module.json")))
    throw new Error("Модуль не собран: сначала npm run build");
  const manifest = JSON.parse(
    await readFile(path.join(BUILT, "module.json"), "utf8")
  );
  const target = parseVersion(version || manifest.version);
  if (manifest.id !== config.moduleId)
    throw new Error(
      `Ожидался модуль ${config.moduleId}, собран ${manifest.id}`
    );
  // build/target.mjs принимает только 1.2.3, суффикс -beta.N добавляется здесь
  if (manifest.version !== target.core)
    throw new Error(
      `Собрана версия ${manifest.version}, а нужна ${target.core}: задайте BARGE_VERSION=${target.core}`
    );
  manifest.version = target.version;

  const entries = await readdir(BUILT, {
    recursive: true,
    withFileTypes: true
  });
  const files = selectFiles(
    entries
      .filter(entry => !entry.isDirectory())
      .map(entry =>
        path
          .relative(BUILT, path.join(entry.parentPath, entry.name))
          .split(path.sep)
          .join("/")
      )
  );

  await rm(STAGE, { recursive: true, force: true });
  for (const name of files) {
    await mkdir(path.dirname(path.join(STAGE, name)), { recursive: true });
    await cp(path.join(BUILT, name), path.join(STAGE, name));
  }
  await writeFile(
    path.join(STAGE, "module.json"),
    JSON.stringify(manifest, null, 2) + "\n"
  );

  const texts = await Promise.all(
    files
      .filter(name => /\.(mjs|json|css)$/.test(name))
      .map(name => readFile(path.join(STAGE, name), "utf8"))
  );
  for (const pack of manifest.packs)
    texts.push(await packText(STAGE, path.basename(pack.path)));
  const unused = unusedAssets(files, texts.join("\n"));
  if (unused.length)
    throw new Error(
      `Файлы ни на что не нужны (${unused.length}):\n${unused.join("\n")}`
    );
  console.log(
    `Состав проверен: ${config.moduleId} ${manifest.version}, файлов: ${files.length}`
  );
  return { manifest, files };
}

if (import.meta.main ?? process.argv[1] === import.meta.filename)
  run(() => stage(process.argv[2]));
