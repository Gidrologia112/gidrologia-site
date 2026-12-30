// Раздел «Видео»: текст из кабинета (подпись, под ней ролики) раскладываем в сетку небольших карточек.
import { md } from './md';

const MEDIA = String.raw`<video\b[\s\S]*?<\/video>|<div class="video-box">[\s\S]*?<\/div>|<iframe\b[\s\S]*?<\/iframe>`;
const strip = (h: string) => h.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();

function media(h: string): string {
  // YouTube в России почти не открывается: вместо пустого чёрного окна — ссылка на ролик
  const yt = h.match(/youtube(?:-nocookie)?\.com\/embed\/([\w-]{11})/);
  if (yt) {
    return `<a class="v-yt" href="https://www.youtube.com/watch?v=${yt[1]}" target="_blank" rel="noopener"><span class="v-play" aria-hidden="true"></span><span>Смотреть на YouTube ↗</span></a>`;
  }
  if (h.startsWith('<iframe')) return `<div class="video-box">${h}</div>`;
  return h.replace(/<video\b(?![^>]*\bpreload=)/, '<video preload="metadata"').replace(/<video\b(?![^>]*\bplaysinline)/, '<video playsinline');
}

export function videoGrid(src: string): string {
  // Ролик, вложенный в абзац (<p><strong><video>…</strong></p>), достаём наружу
  const html = md(src).replace(/<p\b[^>]*>(?:(?!<\/p>)[\s\S])*?<\/p>/g, (p) => {
    const m = p.match(new RegExp(MEDIA, 'g'));
    return m ? (strip(p.replace(new RegExp(MEDIA, 'g'), '')) ? p.replace(new RegExp(MEDIA, 'g'), '') : '') + m.join('') : p;
  });
  const parts = html.match(new RegExp(String.raw`<table\b[\s\S]*?<\/table>|${MEDIA}|<(p|h[1-6]|ul|ol|blockquote|div)\b[\s\S]*?<\/\1>|[^<]+|<[^>]*>`, 'g')) || [];
  const isMedia = new RegExp(`^(?:${MEDIA})$`);
  let out = '', cap = '', grid = '';
  const closeGrid = () => { if (grid) out += `<div class="v-grid">${grid}</div>`; grid = ''; };
  const text = (h: string) => { closeGrid(); out += h; };
  let used = false; // подпись cap уже стоит хотя бы под одним роликом
  const dropCap = () => { if (cap && !used) text(cap); cap = ''; used = false; };
  for (const p of parts) {
    if (isMedia.test(p)) {
      const c = cap.replace(/^<(\w+)[^>]*>|<\/\w+>$/g, '').replace(/<\/?strong>/g, '');
      grid += `<figure class="v-card">${media(p)}${c ? `<figcaption>${c}</figcaption>` : ''}</figure>`;
      used = true;
    } else if (/^<table/.test(p)) {
      dropCap(); text(p.replace(new RegExp(MEDIA, 'g'), media));
    } else if (!strip(p) && !/<img/.test(p)) {
      continue; // пустые строки и пробелы
    } else if (/^<p\b/.test(p) && !/<img/.test(p) && strip(p).length <= 220) {
      dropCap(); cap = p; // короткий абзац — подпись к роликам под ним
    } else {
      dropCap(); text(p);
    }
  }
  dropCap(); closeGrid();
  return out;
}
