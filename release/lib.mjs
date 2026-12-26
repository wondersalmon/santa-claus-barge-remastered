// Общие пути и подключение foundry-release-tools на закреплённой ревизии.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const ROOT = path.resolve(import.meta.dirname, "..");
export const config = JSON.parse(
  await readFile(path.join(import.meta.dirname, "config.json"), "utf8")
);
export const BUILT = path.join(ROOT, "dist", config.moduleId);
// work/ не хранится в Git
export const STAGE = path.join(ROOT, "work", "release", "stage");
export const TOOLKIT = path.join(ROOT, "work", "release", "tools");

/** Подключает модули инструментария. Он читает package.json и module.json из корня проекта, поэтому корнем служит STAGE. */
export async function loadToolkit(manifest, names) {
  await mkdir(STAGE, { recursive: true });
  await writeFile(
    path.join(STAGE, "package.json"),
    JSON.stringify(
      {
        name: config.moduleId,
        version: manifest.version,
        repository: { url: config.repository },
        foundryRelease: {
          revision: config.toolkitRevision,
          defaultReleaseBuild: config.publicUrls
        }
      },
      null,
      "\t"
    ) + "\n"
  );
  await writeFile(
    path.join(STAGE, "module.json"),
    JSON.stringify(manifest, null, 2) + "\n"
  );
  process.env.FOUNDRY_RELEASE_PROJECT = STAGE;
  const modules = await Promise.all(
    names.map(name =>
      import(pathToFileURL(path.join(TOOLKIT, "src", `${name}.mjs`))).catch(
        error => {
          if (error.code !== "ERR_MODULE_NOT_FOUND") throw error;
          throw new Error(
            `Нет foundry-release-tools (${error.message}). Его ставит .github/actions/release-tools`
          );
        }
      )
    )
  );
  return Object.assign({}, ...modules);
}

export function run(main) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
