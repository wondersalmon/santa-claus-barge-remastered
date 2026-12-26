// Общее для сборки: детерминированные ID, служебные поля документов и предупреждения.
import { createHash } from "node:crypto";
import { MODULE_ID } from "./target.mjs";

const warnings = [];
export const warn = m => warnings.push(m);
// Детерминированные 16-символьные ID (как в Foundry).
const ALPHABET =
  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
export function mkId(key) {
  const h = createHash("sha1").update(`${MODULE_ID}:${key}`).digest();
  let id = "";
  for (let i = 0; i < 16; i++) id += ALPHABET[h[i] % ALPHABET.length];
  return id;
}
export const stats = () => ({
  coreVersion: "14.370",
  systemId: "dnd5e",
  systemVersion: "6.1.1",
  createdTime: 0,
  modifiedTime: 0,
  lastModifiedBy: null
});

export function printWarnings() {
  if (warnings.length) {
    console.log(`предупреждений: ${warnings.length}`);
    for (const w of warnings) console.log(" - " + w);
  }
}
