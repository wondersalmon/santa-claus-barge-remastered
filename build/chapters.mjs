// Чтение глав Markdown: front matter, затем страницы по заголовкам «##».
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

function parseFrontMatter(text, file) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!m) throw new Error(`${file}: нет front matter`);
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^(\w+):\s*(.*)$/);
    if (kv) meta[kv[1]] = kv[2].replace(/^["«]|["»]$/g, "").trim();
  }
  return { meta, body: m[2] };
}

function splitPages(body, file, warn) {
  const pages = [];
  const intro = [];
  let cur = null;
  for (const line of body.split(/\r?\n/)) {
    const h = line.match(/^##\s+(.+?)\s*$/);
    if (h) {
      cur = { rawTitle: h[1], lines: [] };
      pages.push(cur);
    } else if (cur) cur.lines.push(line);
    else if (line.trim()) intro.push(line);
  }
  if (intro.length)
    warn(`${file}: текст до первого «##» отброшен (${intro.length} строк)`);
  return pages;
}

/** Ключ страницы: явный {#ключ}, номер комнаты из заголовка или место в файле. */
export async function loadChapters(dir, warn) {
  const files = (await readdir(dir)).filter(f => f.endsWith(".md")).sort();
  const chapters = [];
  for (const file of files) {
    const { meta, body } = parseFrontMatter(
      await readFile(path.join(dir, file), "utf8"),
      file
    );
    const pages = splitPages(body, file, warn).map((p, i) => {
      const custom = p.rawTitle.match(/\s*\{#([\w-]+)\}\s*$/);
      const title = custom
        ? p.rawTitle.replace(custom[0], "").trim()
        : p.rawTitle;
      const room = title.match(/^(\d+(?:\.\d+)?)\.\s/)?.[1] ?? null;
      return {
        key: custom?.[1] ?? (room ? `room-${room}` : `${file}-p${i}`),
        title,
        room,
        md: p.lines.join("\n"),
        file
      };
    });
    chapters.push({
      file,
      key: file.replace(/\.md$/, ""),
      name: meta.title ?? file,
      order: Number(meta.order ?? chapters.length + 1),
      observer: meta.observer === "true",
      pages
    });
  }
  return chapters.sort((a, b) => a.order - b.order);
}
