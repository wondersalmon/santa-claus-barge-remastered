// Состав архива: что может попасть в релиз. Всё, чего нет в списке ALLOWED, останавливает упаковку.
const NAME = "[a-z0-9][a-z0-9._-]*";
const ALLOWED = [
  /^module\.json$/,
  // инструкция по установке, исходник src/INSTALL.md
  /^README\.md$/,
  /^styles\/bsk\.css$/,
  new RegExp(`^scripts/${NAME}\\.mjs$`),
  // части крупных скриптов, другие подпапки не допускаются
  new RegExp(`^scripts/(battle|landing|distributor|control)/${NAME}\\.mjs$`),
  /^scripts\/(ids|deployment)\.json$/,
  new RegExp(`^assets/(battle|landing|locations|maps)/${NAME}\\.webp$`),
  new RegExp(`^assets/(npc|tokens)/${NAME}/${NAME}\\.webp$`),
  new RegExp(`^assets/music/${NAME}\\.ogg$`),
  /^assets\/npc\/manifest\.json$/,
  // уведомления о лицензиях SRD 5.1 (CC BY 4.0) и шрифта должны оставаться в архиве
  /^assets\/BESTIARY\.md$/,
  /^assets\/fonts\/(hand\.ttf|LICENSE\.txt)$/,
  /^packs\/(adventure|landing)\/(CURRENT|MANIFEST-\d+|\d+\.(log|ldb))$/
];
export const REQUIRED = [
  "module.json",
  "README.md",
  "styles/bsk.css",
  "scripts/main.mjs",
  "scripts/ids.json",
  "scripts/deployment.json",
  "assets/npc/manifest.json",
  "assets/BESTIARY.md",
  "assets/fonts/hand.ttf",
  "assets/fonts/LICENSE.txt",
  "packs/adventure/CURRENT",
  "packs/landing/CURRENT"
];
// LevelDB создаёт их при каждом открытии базы, Foundry они не нужны
const SERVICE = /^packs\/[^/]+\/(LOCK|LOG|LOG\.old)$/;

export function selectFiles(names) {
  const files = names.filter(name => !SERVICE.test(name)).sort();
  const extra = files.filter(name => !ALLOWED.some(rule => rule.test(name)));
  if (extra.length)
    throw new Error(
      `В сборке лишние файлы (${extra.length}):\n${extra.join("\n")}`
    );
  const missing = REQUIRED.filter(name => !files.includes(name));
  if (missing.length)
    throw new Error(`В сборке не хватает файлов: ${missing.join(", ")}`);
  return files;
}

// Картинки и музыка, на которые ничего не ссылается. text — содержимое пакетов, скриптов, стилей и манифестов.
export function unusedAssets(files, text) {
  return files.filter(name => {
    if (!/^assets\/.+\.(webp|ogg)$/.test(name) || text.includes(name))
      return false;
    // макрос артов получает жетон из пути портрета и берёт жетоны категории маской assets/tokens/<категория>/*.webp
    return !(
      name.startsWith("assets/tokens/") &&
      text.includes(name.replace("assets/tokens/", "assets/npc/"))
    );
  });
}

export function parseVersion(version) {
  const match =
    /^((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))(-beta\.[1-9]\d*)?$/.exec(
      version ?? ""
    );
  if (!match)
    throw new Error(
      `Версия должна быть вида 1.2.3 или 1.2.3-beta.1, получено «${version}»`
    );
  return { version, core: match[1], beta: Boolean(match[2]) };
}
