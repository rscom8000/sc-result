import qrcodegen from './vendor/qrcodegen.js';

// 公開しているURL。QRポスターと「閲覧用URLをコピー」に使う。変えるときは、index.html の og:url などと README.md も直す
export const PUBLIC_BASE_URL = 'https://cup.refre-sc.workers.dev/';

// Canvas pixel dimensions stay under iOS Safari's 16.7MP (4096x4096) limit while keeping print-grade DPI.
export const POSTER_SIZES = {
  a4: { id: 'a4', label: 'A4 縦', spec: '210 × 297 mm', width: 2480, height: 3508, mmWidth: 210, mmHeight: 297, pageSize: 'A4 portrait' },
  a3: { id: 'a3', label: 'A3 縦', spec: '297 × 420 mm', width: 2806, height: 3968, mmWidth: 297, mmHeight: 420, pageSize: 'A3 portrait' },
};

export function getPosterSize(sizeId) {
  return POSTER_SIZES[sizeId] || POSTER_SIZES.a4;
}

export function cupPublicUrl(tid, baseUrl = PUBLIC_BASE_URL) {
  const base = String(baseUrl || PUBLIC_BASE_URL).replace(/#.*$/, '');
  const normalized = base.endsWith('/') ? base : `${base}/`;
  // QRコードは閲覧モード（公開用・編集できない画面）のURLにする
  return `${normalized}#v/${encodeURIComponent(String(tid || '').trim())}/games`;
}

function parseYmd(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '').trim());
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return { y, mo, d, dow: '日月火水木金土'[dt.getDay()] };
}

export function formatPosterDate(start, end) {
  const s = parseYmd(start);
  const e = parseYmd(end);
  if (!s && !e) return '';
  if (!s) return `${e.y}年${e.mo}月${e.d}日（${e.dow}）`;
  const startText = `${s.y}年${s.mo}月${s.d}日（${s.dow}）`;
  if (!e || (e.y === s.y && e.mo === s.mo && e.d === s.d)) return startText;
  const endText = e.y === s.y
    ? `${e.mo}月${e.d}日（${e.dow}）`
    : `${e.y}年${e.mo}月${e.d}日（${e.dow}）`;
  return `${startText} 〜 ${endText}`;
}

export function posterMeta(cup) {
  const c = cup || {};
  return {
    name: String(c.name || '').trim() || 'カップ戦',
    category: String(c.category || '').trim(),
    dateText: formatPosterDate(c.start, c.end),
    venue: String(c.venue || '').trim(),
  };
}

export function posterFilename(cup, sizeId = 'a4') {
  const sz = getPosterSize(sizeId);
  const raw = String(cup?.name || 'cup').trim();
  const safe = raw
    .replace(/[\\/:*?"<>|\s]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'cup';
  return `poster-${safe}-${sz.id.toUpperCase()}.png`;
}

export function createQrMatrix(url) {
  const qr = qrcodegen.QrCode.encodeText(String(url), qrcodegen.QrCode.Ecc.QUARTILE);
  const size = qr.size;
  const modules = Array.from({ length: size }, (_, y) =>
    Array.from({ length: size }, (_, x) => qr.getModule(x, y))
  );
  return { size, modules };
}

export function printPageCss(sizeId = 'a4') {
  const sz = getPosterSize(sizeId);
  // 用紙サイズだけを指定する。印刷シートは style.css で印刷ページ全体（幅・高さ100%）に広げるので、
  // 0.5mm の切り詰めによる下端の白い帯は出ない。
  return `@page { size: ${sz.pageSize}; margin: 0; }`;
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

// ============================================================
// Poster drawing
// All layout values are in a 2480-unit-wide space; the canvas is scaled to fit A4 / A3.
// ============================================================

const PAGE_W = 2480;
const SAFE = 150; // about 12.7mm on A4: everything important stays inside this
const LEFT = SAFE;
const RIGHT = PAGE_W - SAFE;
const CONTENT_W = RIGHT - LEFT;

const SANS = '"Zen Kaku Gothic New", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Noto Sans CJK JP", "Yu Gothic", "Meiryo", sans-serif';
const COND = '"Barlow Condensed", "Arial Narrow", sans-serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

const COLOR = {
  night: '#051129',
  nightRgb: '5, 17, 41',
  ink: '#07142e',
  white: '#ffffff',
  sky: '#7fc1f7',
  skyRgb: '127, 193, 247',
  pale: '#c6dbf3',
  gold: '#d8cd86',
  goldDeep: '#b29f5c',
};

const COPY = {
  team: 'TEAM リフレSC',
  slogan: 'RISE TO THE CHALLENGE',
  app: 'リフレSC戦績表',
  ctaLead: 'この大会の',
  cta1: '日程・結果',
  cta2: '順位表を',
  cta3: 'スマホでチェック',
  how: 'カメラをQRコードに向けてください',
  open: 'ログイン不要・どなたでもご覧いただけます',
};

// ---------- Loading helpers ----------

// Resolves to undefined after `ms`, so a stalled download never blocks the poster.
function withTimeout(promise, ms) {
  let timer;
  const limit = new Promise(resolve => { timer = setTimeout(resolve, ms); });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

// cover.jpg is looked up next to the page first, then next to / above this module.
function coverCandidates() {
  const list = ['cover.jpg'];
  for (const rel of ['./cover.jpg', '../cover.jpg']) {
    try { list.push(new URL(rel, import.meta.url).href); } catch { /* skip */ }
  }
  return list;
}

let coverCache = null;

async function loadCover() {
  if (coverCache) return coverCache;
  for (const src of coverCandidates()) {
    try {
      const img = await withTimeout(loadImage(src), 8000);
      if (img && img.naturalWidth) {
        coverCache = img;
        return img;
      }
    } catch { /* try the next location */ }
  }
  return null;
}

// Waits for the exact glyphs we draw, so no character falls back to another weight.
// Only uses fonts the page already declares; nothing new is requested from here.
async function prepareFonts(text) {
  if (!document.fonts?.load) return;
  const jobs = [
    document.fonts.load(`900 100px ${SANS}`, text),
    document.fonts.load(`700 100px ${SANS}`, text),
    document.fonts.load(`700 100px ${COND}`, COPY.slogan),
  ];
  try {
    await withTimeout(Promise.allSettled(jobs), 6000);
    await withTimeout(document.fonts.ready, 3000);
  } catch { /* fallback fonts still work */ }
}

// ---------- Text helpers ----------

function setFont(ctx, weight, size, family = SANS) {
  ctx.font = `${weight} ${size}px ${family}`;
}

// Draws one line whose em box starts at `top`.
function put(ctx, str, x, top, size, opts = {}) {
  const { weight = 900, color = COLOR.white, family = SANS, align = 'left', maxWidth } = opts;
  setFont(ctx, weight, size, family);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  const baseline = top + size * 0.87;
  if (maxWidth) ctx.fillText(str, x, baseline, maxWidth);
  else ctx.fillText(str, x, baseline);
}

function putSpaced(ctx, str, x, top, size, spacing, opts = {}) {
  const { weight = 700, color = COLOR.gold, family = COND } = opts;
  setFont(ctx, weight, size, family);
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  let cx = x;
  for (const ch of str) {
    ctx.fillText(ch, cx, top + size * 0.87);
    cx += ctx.measureText(ch).width + spacing;
  }
}

// Largest size up to `size` at which `str` fits in maxWidth.
function fitSize(ctx, str, weight, size, maxWidth) {
  setFont(ctx, weight, size);
  const w = ctx.measureText(str).width;
  return w > maxWidth ? size * (maxWidth / w) : size;
}

function cleanText(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

// Character-level wrap with an ellipsis: the last resort for extremely long text.
function wrapLines(ctx, text, maxWidth, maxLines) {
  const lines = [];
  let cur = '';
  for (const ch of String(text || '')) {
    const next = cur + ch;
    if (cur && ctx.measureText(next).width > maxWidth) {
      lines.push(cur);
      cur = ch;
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = [...kept[maxLines - 1]];
  while (last.length > 1 && ctx.measureText(`${last.join('')}…`).width > maxWidth) {
    last = last.slice(0, -1);
  }
  kept[maxLines - 1] = `${last.join('')}…`;
  return kept;
}

const NO_LINE_START = /^[、。，．・…ー〜～！？!?）)」』】〕》〉\]}ぁぃぅぇぉっゃゅょァィゥェォッャュョ々％%]/u;
const NO_LINE_END = /[（(「『【〔《〈[{]$/u;
const LATIN_START = /^[A-Za-z0-9０-９.,'’&+/:#-]/u;
const LATIN_END = /[A-Za-z0-9０-９.,'’&+/:#-]$/u;
const HIRAGANA_START = /^[ぁ-ゟ]/u;

function segmentWords(text) {
  let pieces;
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    pieces = Array.from(
      new Intl.Segmenter('ja', { granularity: 'word' }).segment(text),
      s => s.segment
    );
  } else {
    pieces = text.match(/[ァ-ヺー]+|[A-Za-z0-9０-９]+|[一-鿿々]+|[ぁ-ゟ]+|\s+|./gu) || [];
  }
  // Very long runs may be split anywhere.
  return pieces.flatMap(p => ([...p].length > 10 ? [...p] : [p]));
}

// Splits text into unbreakable pieces, each with a penalty for starting a new line there.
function tokenize(text) {
  const items = [];
  let space = false;
  for (const p of segmentWords(text)) {
    if (!p.trim()) {
      space = items.length > 0;
      continue;
    }
    const prev = items[items.length - 1];
    const glued = prev && !space && (
      NO_LINE_START.test(p) || NO_LINE_END.test(prev.t) ||
      (LATIN_END.test(prev.t) && LATIN_START.test(p))
    );
    if (glued) {
      prev.t += p;
      continue;
    }
    let penalty = 0.1;
    if (space) penalty = 0;
    else if (prev && /[・、。]$/u.test(prev.t)) penalty = 0.04;
    else if (HIRAGANA_START.test(p)) penalty = 0.3;
    else if (LATIN_START.test(p) || (prev && LATIN_END.test(prev.t))) penalty = 0.2;
    items.push({ t: p, space, penalty });
    space = false;
  }
  return items;
}

// Splits items into exactly n (1-3) lines, keeping them even and breaking at natural places.
function breakInto(ctx, items, n) {
  const count = items.length;
  const spaceW = ctx.measureText(' ').width;
  const sum = [0];
  const spaces = [0];
  items.forEach((it, i) => {
    sum.push(sum[i] + ctx.measureText(it.t).width);
    spaces.push(spaces[i] + (it.space ? 1 : 0));
  });
  const width = (i, j) => sum[j] - sum[i] + spaceW * (spaces[j] - spaces[i + 1]);
  const join = (i, j) => items.slice(i, j)
    .map((it, k) => (k && it.space ? ' ' : '') + it.t).join('');

  let best = null;
  const consider = cuts => {
    const edges = [0, ...cuts, count];
    let maxW = 0;
    for (let k = 0; k < edges.length - 1; k++) maxW = Math.max(maxW, width(edges[k], edges[k + 1]));
    const cost = maxW * (1 + cuts.reduce((s, c) => s + items[c].penalty, 0));
    if (!best || cost < best.cost) best = { cost, maxW, edges };
  };
  if (n === 1) {
    consider([]);
  } else if (n === 2) {
    for (let a = 1; a < count; a++) consider([a]);
  } else {
    for (let a = 1; a < count - 1; a++) {
      for (let b = a + 1; b < count; b++) consider([a, b]);
    }
  }
  const lines = [];
  for (let k = 0; k < best.edges.length - 1; k++) lines.push(join(best.edges[k], best.edges[k + 1]));
  return { lines, maxW: best.maxW };
}

/**
 * Fits text into a box using as few lines as possible.
 * sizes[n-1]: largest font size with n lines / good[n-1]: size at which n lines is good enough.
 */
function fitLines(ctx, text, { weight = 900, maxWidth, maxHeight = Infinity, sizes, good, minSize, leading }) {
  const full = cleanText(text);
  const items = tokenize([...full].slice(0, 240).join(''));
  const usable = maxWidth * 0.985;
  let best = null;

  setFont(ctx, weight, 100);
  for (let n = 1; n <= sizes.length && n <= items.length; n++) {
    const res = breakInto(ctx, items, n);
    const size = Math.floor(Math.min(
      sizes[n - 1],
      (usable / Math.max(1, res.maxW)) * 100,
      maxHeight / (n * leading)
    ));
    if (!best || size > best.size) best = { lines: res.lines, size };
    if (size >= good[n - 1]) break;
  }

  if (!best || best.size < minSize) {
    const maxLines = Math.max(1, Math.min(sizes.length, Math.floor(maxHeight / (minSize * leading))));
    setFont(ctx, weight, minSize);
    best = { lines: wrapLines(ctx, full, usable, maxLines), size: minSize };
  }
  const lineH = best.size * leading;
  return { ...best, lineH, height: lineH * best.lines.length };
}

function putLines(ctx, fit, x, top, opts) {
  const inset = (fit.lineH - fit.size) / 2;
  fit.lines.forEach((line, i) => {
    put(ctx, line, x, top + i * fit.lineH + inset, fit.size, opts);
  });
}

// "第15回 ○○カップ" -> the edition number becomes a gold lead-in above the title.
function splitEdition(name) {
  const text = cleanText(name);
  const m = /^(第\s*[0-9０-９〇一二三四五六七八九十百]+\s*回)\s*(\S.*)$/u.exec(text);
  if (!m || [...m[2]].length < 3) return { edition: '', title: text };
  return { edition: m[1].replace(/\s+/g, ''), title: m[2] };
}

// ---------- Shape helpers ----------

function fillPolygon(ctx, points, fill) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function goldGradient(ctx, x0, x1) {
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, COLOR.goldDeep);
  g.addColorStop(0.5, '#e6dfa2');
  g.addColorStop(1, COLOR.goldDeep);
  return g;
}

// ---------- Poster sections ----------

const HERO_BOTTOM = 1890; // cover.jpg has fully faded into the night colour here

// Used only when cover.jpg cannot be loaded: floodlights drawn with gradients.
function drawFallbackStadium(ctx) {
  const sky = ctx.createLinearGradient(0, 0, PAGE_W, HERO_BOTTOM);
  sky.addColorStop(0, COLOR.night);
  sky.addColorStop(0.55, '#0b2552');
  sky.addColorStop(1, '#14529a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, PAGE_W, HERO_BOTTOM);
  for (const [x, y, r] of [[2090, 260, 980], [1380, 520, 640]]) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, 'rgba(235, 247, 255, 0.95)');
    glow.addColorStop(0.07, 'rgba(170, 217, 255, 0.6)');
    glow.addColorStop(0.35, 'rgba(62, 138, 220, 0.25)');
    glow.addColorStop(1, 'rgba(62, 138, 220, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, PAGE_W, HERO_BOTTOM);
  }
  fillPolygon(ctx, [[900, 1700], [PAGE_W, 788], [PAGE_W, 1108], [900, 2020]], `rgba(${COLOR.skyRgb}, 0.2)`);
  fillPolygon(ctx, [[900, 1560], [PAGE_W, 648], [PAGE_W, 688], [900, 1600]], 'rgba(255, 255, 255, 0.22)');
}

function drawHero(ctx, cover, titleTop) {
  if (cover) {
    // Right-aligned crop: ball and floodlights on the right, dark stand behind the emblem.
    const ratio = cover.naturalWidth / cover.naturalHeight;
    const w = Math.max(PAGE_W, 2205 * ratio);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(cover, PAGE_W - w, -290, w, w / ratio);
  } else {
    drawFallbackStadium(ctx);
  }

  // Quiet the left side for the emblem and text.
  const side = ctx.createLinearGradient(0, 0, 1050, 0);
  side.addColorStop(0, `rgba(${COLOR.nightRgb}, 0.8)`);
  side.addColorStop(0.55, `rgba(${COLOR.nightRgb}, 0.45)`);
  side.addColorStop(1, `rgba(${COLOR.nightRgb}, 0)`);
  ctx.fillStyle = side;
  ctx.fillRect(0, 0, 1050, HERO_BOTTOM);

  // Fade into the night colour, following the height of the title.
  const from = Math.min(titleTop - 260, HERO_BOTTOM - 360);
  const span = HERO_BOTTOM - from;
  const fade = ctx.createLinearGradient(0, from, 0, HERO_BOTTOM);
  fade.addColorStop(0, `rgba(${COLOR.nightRgb}, 0)`);
  fade.addColorStop(Math.min(0.8, 280 / span), `rgba(${COLOR.nightRgb}, 0.66)`);
  fade.addColorStop(1, `rgba(${COLOR.nightRgb}, 1)`);
  ctx.fillStyle = fade;
  ctx.fillRect(0, from, PAGE_W, span);

  // Solid from here down, hiding whatever remains of the photo.
  ctx.fillStyle = COLOR.night;
  ctx.fillRect(0, HERO_BOTTOM - 2, PAGE_W, 700);
}

function drawLowerPanel(ctx, top, pageH) {
  const h = pageH - top;
  const bg = ctx.createLinearGradient(0, top, PAGE_W, pageH);
  bg.addColorStop(0, '#0a2150');
  bg.addColorStop(0.6, '#0d2d68');
  bg.addColorStop(1, '#08193c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, top, PAGE_W, h);

  // Diagonal sash taken from the club emblem (30 degrees, rising to the right).
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, top, PAGE_W, h);
  ctx.clip();
  const rise = PAGE_W * Math.tan(Math.PI / 6);
  const sash = (y, thick, alpha) => fillPolygon(
    ctx,
    [[0, y], [PAGE_W, y - rise], [PAGE_W, y - rise + thick], [0, y + thick]],
    `rgba(${COLOR.skyRgb}, ${alpha})`
  );
  sash(pageH - 60, 420, 0.08);
  sash(pageH - 130, 24, 0.12);
  sash(top + 330, 180, 0.05);
  ctx.restore();

  ctx.fillStyle = goldGradient(ctx, 0, PAGE_W);
  ctx.fillRect(0, top, PAGE_W, 12);
}

function drawEmblem(ctx, logoImg, u) {
  put(ctx, COPY.team, LEFT, SAFE, 66, { weight: 700 });
  const top = 270;
  const h = 720;
  if (logoImg && logoImg.naturalHeight) {
    const w = h * (logoImg.naturalWidth / logoImg.naturalHeight);
    ctx.save();
    // Shadows ignore the canvas scale, so they are scaled by hand.
    ctx.shadowColor = `rgba(${COLOR.skyRgb}, 0.6)`;
    ctx.shadowBlur = 80 * u;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(logoImg, LEFT, top, w, h);
    ctx.restore();
  } else {
    put(ctx, 'リフレSC', LEFT, top + 40, 210);
  }
}

function drawLeadRow(ctx, edition, category, top, rowH) {
  let x = LEFT;
  if (edition) {
    const size = fitSize(ctx, edition, 900, 132, 900);
    put(ctx, edition, x, top + (rowH - size) / 2, size, { color: COLOR.gold });
    x += ctx.measureText(edition).width + 52;
  }
  if (category) {
    const skew = 30;
    const padX = 62;
    const maxText = RIGHT - x - padX * 2;
    const size = Math.max(46, fitSize(ctx, category, 900, 86, maxText));
    setFont(ctx, 900, size);
    const label = wrapLines(ctx, category, maxText + 1, 1)[0];
    const w = ctx.measureText(label).width + padX * 2;
    fillPolygon(ctx, [[x + skew, top], [x + w, top], [x + w - skew, top + rowH], [x, top + rowH]], COLOR.sky);
    put(ctx, label, x + w / 2, top + (rowH - size) / 2, size, { color: COLOR.ink, align: 'center' });
  }
}

function drawMeta(ctx, rows, top, rowGap) {
  ctx.fillStyle = `rgba(${COLOR.skyRgb}, 0.45)`;
  ctx.fillRect(LEFT, top - 32, CONTENT_W, 3);
  let y = top;
  rows.forEach((row, i) => {
    if (i) {
      ctx.fillStyle = `rgba(${COLOR.skyRgb}, 0.22)`;
      ctx.fillRect(LEFT, y - rowGap / 2, CONTENT_W, 3);
    }
    const { fit } = row;
    const labelSize = 54;
    // Same baseline as the first line of the value.
    const labelTop = y + (fit.lineH - fit.size) / 2 + (fit.size - labelSize) * 0.87;
    put(ctx, row.label, LEFT, labelTop, labelSize, { weight: 700, color: COLOR.gold });
    putLines(ctx, fit, row.valueX, y, { weight: 700, maxWidth: RIGHT - row.valueX });
    y += fit.height + rowGap;
  });
}

function drawCallToAction(ctx, top) {
  const maxW = 1050;
  put(ctx, COPY.ctaLead, LEFT, top + 4, 64, { weight: 700, color: COLOR.gold });

  const big = fitSize(ctx, COPY.cta1, 900, 206, maxW);
  put(ctx, COPY.cta1, LEFT, top + 98, big);
  put(ctx, COPY.cta2, LEFT, top + 326, big);
  const cta2W = ctx.measureText(COPY.cta2).width;

  // Chevrons in the space after the second line lead the eye to the QR code.
  const chevX = LEFT + cta2W + 40;
  const chevY = top + 326 + big / 2;
  if (chevX + 170 <= LEFT + maxW + 20) {
    ctx.save();
    ctx.lineWidth = 20;
    ctx.lineJoin = 'miter';
    [0.4, 0.7, 1].forEach((alpha, i) => {
      const x = chevX + i * 56;
      ctx.strokeStyle = `rgba(${COLOR.skyRgb}, ${alpha})`;
      ctx.beginPath();
      ctx.moveTo(x, chevY - 58);
      ctx.lineTo(x + 46, chevY);
      ctx.lineTo(x, chevY + 58);
      ctx.stroke();
    });
    ctx.restore();
  }

  const mid = fitSize(ctx, COPY.cta3, 900, 128, maxW);
  put(ctx, COPY.cta3, LEFT, top + 566, mid);

  ctx.fillStyle = goldGradient(ctx, LEFT, LEFT + maxW);
  ctx.fillRect(LEFT, top + 768, maxW - 30, 6);

  const how = fitSize(ctx, COPY.how, 700, 52, maxW - 20);
  put(ctx, COPY.how, LEFT, top + 830, how, { weight: 700 });
  const open = fitSize(ctx, COPY.open, 700, 48, maxW - 20);
  put(ctx, COPY.open, LEFT, top + 918, open, { weight: 700, color: COLOR.pale });
}

// White plate and QR modules are drawn on whole device pixels so every edge prints sharp.
function drawQr(ctx, qr, x, y, size, u) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const px = Math.round(x * u);
  const py = Math.round(y * u);
  const ps = Math.round(size * u);
  roundRectPath(ctx, px, py, ps, ps, 14 * u);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  const quiet = 4; // the QR standard asks for at least 4 white modules on every side
  const total = qr.size + quiet * 2;
  const cell = Math.max(1, Math.floor((ps - 24 * u) / total));
  const ox = px + Math.floor((ps - cell * total) / 2) + quiet * cell;
  const oy = py + Math.floor((ps - cell * total) / 2) + quiet * cell;
  ctx.fillStyle = '#000000';
  for (let my = 0; my < qr.size; my++) {
    for (let mx = 0; mx < qr.size; mx++) {
      if (qr.modules[my][mx]) ctx.fillRect(ox + mx * cell, oy + my * cell, cell, cell);
    }
  }
  ctx.restore();
}

// Viewfinder corners around the QR plate.
function drawViewfinder(ctx, x, y, size, offset) {
  const x0 = x - offset, y0 = y - offset;
  const x1 = x + size + offset, y1 = y + size + offset;
  const len = 170;
  ctx.save();
  ctx.lineWidth = 12;
  ctx.lineJoin = 'miter';
  ctx.strokeStyle = COLOR.gold;
  for (const [cx, cy, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x1, y1, -1, -1], [x0, y1, 1, -1]]) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * len, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + dy * len);
    ctx.stroke();
  }
  ctx.restore();
}

export async function renderPosterCanvas(cup, tid, sizeId = 'a4', logoImg = null) {
  const info = posterMeta(cup);
  const url = cupPublicUrl(tid);
  const qr = createQrMatrix(url);
  const { edition, title } = splitEdition(info.name);
  const category = cleanText(info.category);

  const allText = Object.values(COPY).join('')
    + info.name + info.category + info.dateText + info.venue + '日程会場…';
  const [cover] = await Promise.all([loadCover(), prepareFonts(allText)]);

  const sz = getPosterSize(sizeId);
  const canvas = document.createElement('canvas');
  canvas.width = sz.width;
  canvas.height = sz.height;
  const ctx = canvas.getContext('2d');
  const u = sz.width / PAGE_W;
  const pageH = sz.height / u;
  ctx.scale(u, u);

  // ---------- Layout, from the bottom up ----------
  const bracket = 28;
  const qrSize = 1020;
  const qrX = RIGHT - bracket - qrSize;
  const qrY = pageH - SAFE - 90 - qrSize;
  const panelTop = qrY - 104;

  // Date / venue rows; empty ones are skipped and the space is given back.
  const valueX = LEFT + 172;
  const rowGap = 38;
  const rows = [['日程', info.dateText], ['会場', info.venue]]
    .filter(([, value]) => cleanText(value))
    .map(([label, value]) => ({
      label,
      valueX,
      fit: fitLines(ctx, value, {
        weight: 700, maxWidth: RIGHT - valueX, sizes: [88, 72], good: [62, 0], minSize: 48, leading: 1.22,
      }),
    }));
  const metaH = rows.reduce((s, r) => s + r.fit.height, 0) + Math.max(0, rows.length - 1) * rowGap;
  const metaTop = panelTop - 56 - metaH;
  const titleBottom = rows.length ? metaTop - 66 : panelTop - 90;

  // Slogan, lead row (edition + category) and title share the space below the emblem.
  const blockLimit = 1050;
  const sloganH = 66;
  const sloganGap = 34;
  const leadH = edition || category ? 128 : 0;
  const leadGap = leadH ? 28 : 0;
  const titleFit = fitLines(ctx, title, {
    maxWidth: CONTENT_W,
    maxHeight: titleBottom - blockLimit - sloganH - sloganGap - leadH - leadGap,
    sizes: [280, 212, 150],
    good: [164, 118, 0],
    minSize: 84,
    leading: 1.16,
  });
  const titleTop = titleBottom - titleFit.height;
  const leadTop = titleTop - leadGap - leadH;
  const sloganTop = leadTop - sloganGap - sloganH;

  // ---------- Background ----------
  ctx.fillStyle = COLOR.night;
  ctx.fillRect(0, 0, PAGE_W, pageH);
  drawHero(ctx, cover, titleTop);
  drawLowerPanel(ctx, panelTop, pageH);

  // ---------- Emblem and title ----------
  drawEmblem(ctx, logoImg, u);

  ctx.save();
  ctx.shadowColor = 'rgba(2, 8, 22, 0.8)';
  ctx.shadowBlur = 34 * u;
  ctx.shadowOffsetY = 8 * u;
  putSpaced(ctx, COPY.slogan, LEFT, sloganTop, sloganH, 9);
  putLines(ctx, titleFit, LEFT, titleTop, { maxWidth: CONTENT_W });
  ctx.restore();
  if (leadH) drawLeadRow(ctx, edition, category, leadTop, leadH);
  if (rows.length) drawMeta(ctx, rows, metaTop, rowGap);

  // ---------- Call to action and QR ----------
  drawCallToAction(ctx, qrY);
  drawQr(ctx, qr, qrX, qrY, qrSize, u);
  drawViewfinder(ctx, qrX, qrY, qrSize, bracket);

  // ---------- Bottom line ----------
  put(ctx, COPY.app, LEFT, pageH - SAFE - 46, 46, { color: COLOR.white });
  put(ctx, url, qrX + qrSize / 2, pageH - SAFE - 36, 32, {
    weight: 600, family: MONO, align: 'center', color: COLOR.pale, maxWidth: qrSize + bracket * 2,
  });

  return canvas;
}

// ---------- 余白なしPDF ----------
// iPhone / iPad の印刷は @page の margin: 0 を反映しないため、用紙ぴったりの1ページPDFを自前で作る。
const PT_PER_MM = 72 / 25.4;

export function isAppleTouchDevice(nav = globalThis.navigator) {
  if (!nav) return false;
  const ua = String(nav.userAgent || '');
  // iPadOS の Safari は Mac として名乗ることがある
  return /iP(hone|ad|od)/.test(ua) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
}

// jpeg: JPEG画像のバイト列（Uint8Array）。用紙サイズちょうどの1ページに画像を全面配置する。
export function buildPosterPdf(jpeg, pxWidth, pxHeight, sizeId = 'a4') {
  const sz = getPosterSize(sizeId);
  const w = (sz.mmWidth * PT_PER_MM).toFixed(2);
  const h = (sz.mmHeight * PT_PER_MM).toFixed(2);
  const enc = new TextEncoder();
  const chunks = [];
  const offsets = [];
  let length = 0;
  const push = part => {
    const bytes = typeof part === 'string' ? enc.encode(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };
  const obj = (n, body, stream) => {
    offsets[n] = length;
    push(`${n} 0 obj\n${body}\n`);
    if (stream) { push('stream\n'); push(stream); push('\nendstream\n'); }
    push('endobj\n');
  };
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  obj(4, `<< /Type /XObject /Subtype /Image /Width ${pxWidth} /Height ${pxHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
  const content = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
  obj(5, `<< /Length ${content.length} >>`, enc.encode(content));
  const xref = length;
  let table = 'xref\n0 6\n0000000000 65535 f \n';
  for (let n = 1; n <= 5; n++) table += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
  push(table);
  push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(length);
  let at = 0;
  for (const ch of chunks) { out.set(ch, at); at += ch.length; }
  return out;
}

export function posterPdfFilename(cup, sizeId = 'a4') {
  return posterFilename(cup, sizeId).replace(/\.png$/, '.pdf');
}
