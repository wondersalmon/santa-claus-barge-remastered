// Архив, манифест, описание релиза и контрольные суммы: node release/package.mjs <версия>
// Результат: work/release/stage/dist
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ROOT, STAGE, config, loadToolkit, run } from "./lib.mjs";
import { stage } from "./stage.mjs";

run(async () => {
  const { manifest, files } = await stage(process.argv[2]);
  const tools = await loadToolkit(manifest, ["contract", "package"]);
  if (config.publicUrls)
    Object.assign(
      manifest,
      tools.releaseAssetUrls(config.repository, manifest.version)
    );
  else {
    delete manifest.manifest;
    delete manifest.download;
  }
  const notes = tools.releaseNotes(
    await readFile(path.join(ROOT, "CHANGELOG.md"), "utf8"),
    manifest.version
  );
  const input = { root: STAGE, files, manifest, notes };
  await tools.buildPackage(input);
  console.log(
    `Архив проверен, файлов: ${await tools.verifyPackage(input)}. Результат: ${path.relative(ROOT, path.join(STAGE, "dist"))}`
  );
});
