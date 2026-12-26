// Быстрая проверка до сборки: версия верна, в CHANGELOG.md есть готовый раздел. node release/notes.mjs <версия>
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ROOT, config, loadToolkit, run } from "./lib.mjs";
import { parseVersion } from "./files.mjs";

run(async () => {
  const { version } = parseVersion(process.argv[2]);
  const { releaseNotes } = await loadToolkit({ id: config.moduleId, version }, [
    "contract"
  ]);
  console.log(
    releaseNotes(
      await readFile(path.join(ROOT, "CHANGELOG.md"), "utf8"),
      version
    )
  );
});
