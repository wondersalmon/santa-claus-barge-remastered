// Публикация готовых файлов из work/release/stage/dist. Запускает только GitHub Actions: RELEASE_TAG, GH_TOKEN.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { STAGE, config, loadToolkit, run } from "./lib.mjs";
import { parseVersion } from "./files.mjs";

run(async () => {
  const tag = process.env.RELEASE_TAG ?? "";
  const { version } = parseVersion(tag.replace(/^v/, ""));
  const dist = path.join(STAGE, "dist");
  const manifest = JSON.parse(
    await readFile(path.join(dist, "module.json"), "utf8")
  );
  if (
    tag !== `v${version}` ||
    manifest.version !== version ||
    manifest.id !== config.moduleId
  )
    throw new Error(
      `Собран ${manifest.id} ${manifest.version}, тег ${tag}: публикация остановлена`
    );
  const tools = await loadToolkit(manifest, ["package", "github"]);
  const sums = await Promise.all(
    tools.assetNames
      .slice(0, -1)
      .map(
        async name =>
          `${tools.sha256(await readFile(path.join(dist, name)))}  ${name}`
      )
  );
  if (
    (await readFile(path.join(dist, "SHA256SUMS.txt"), "utf8")) !==
    `${sums.join("\n")}\n`
  )
    throw new Error("Контрольные суммы не совпали: публикация остановлена");
  await tools.publishGithubRelease({ root: STAGE, tag });
});
