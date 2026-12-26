// ID, название и версия модуля. Версию выпуска задаёт BARGE_VERSION (CI берёт её из тега).
export const MODULE_ID = "santa-claus-barge-remastered";
export const TITLE = "Баржа Санта-Клаусина Remastered";
export const VERSION = process.env.BARGE_VERSION || "1.0.0";
if (!/^\d+\.\d+\.\d+$/.test(VERSION))
  throw new Error(
    `BARGE_VERSION должна быть вида 1.2.3, получено «${VERSION}»`
  );
