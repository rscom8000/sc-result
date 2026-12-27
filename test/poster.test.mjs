import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PUBLIC_BASE_URL,
  POSTER_SIZES,
  getPosterSize,
  cupPublicUrl,
  formatPosterDate,
  posterMeta,
  posterFilename,
  createQrMatrix,
  printPageCss,
  buildPosterPdf,
  posterPdfFilename,
  isAppleTouchDevice,
} from '../js/poster.js';

test('cupPublicUrlは閲覧モードのハッシュルーティングURLを返す', () => {
  assert.equal(
    cupPublicUrl('c123abc'),
    'https://rscom8000.github.io/sc-result/#v/c123abc/games'
  );
  assert.equal(
    cupPublicUrl('c123abc', 'https://rscom8000.github.io/sc-result'),
    'https://rscom8000.github.io/sc-result/#v/c123abc/games'
  );
  assert.equal(PUBLIC_BASE_URL, 'https://rscom8000.github.io/sc-result/');
});

test('POSTER_SIZESはA4縦・A3縦の印刷比率とiOS Safari安全サイズを満たす', () => {
  const iosMaxPixels = 4096 * 4096;
  for (const id of ['a4', 'a3']) {
    const s = getPosterSize(id);
    assert.equal(s.id, id);
    assert.ok(s.width <= 4096 && s.height <= 4096, `${id} dimensions fit 4096`);
    assert.ok(s.width * s.height < iosMaxPixels, `${id} area fits iOS Safari limit`);
    const mmRatio = s.mmWidth / s.mmHeight;
    const pxRatio = s.width / s.height;
    assert.ok(Math.abs(mmRatio - pxRatio) < 0.002, `${id} aspect ratio matches ISO 216`);
  }
  assert.equal(getPosterSize('unknown').id, 'a4');
});

test('formatPosterDateは単日・同月/同年・年跨ぎ・空値を整形する', () => {
  assert.equal(formatPosterDate('2026-05-03', '2026-05-03'), '2026年5月3日（日）');
  assert.equal(formatPosterDate('2026-05-03', ''), '2026年5月3日（日）');
  assert.equal(formatPosterDate('2026-05-03', '2026-05-04'), '2026年5月3日（日） 〜 5月4日（月）');
  assert.equal(formatPosterDate('2026-12-30', '2027-01-02'), '2026年12月30日（水） 〜 2027年1月2日（土）');
  assert.equal(formatPosterDate('', ''), '');
});

test('posterMetaは存在する項目だけを整形して返す', () => {
  assert.deepEqual(
    posterMeta({ name: ' 春季リフレカップ ', start: '2026-05-03', end: '2026-05-04', venue: '鬼怒川運動公園', category: 'U-11' }),
    { name: '春季リフレカップ', category: 'U-11', dateText: '2026年5月3日（日） 〜 5月4日（月）', venue: '鬼怒川運動公園' }
  );
  assert.deepEqual(
    posterMeta({ name: '練習試合カップ' }),
    { name: '練習試合カップ', category: '', dateText: '', venue: '' }
  );
});

test('posterFilenameはファイル名に使えない文字を除去しサイズを付与する', () => {
  assert.equal(posterFilename({ name: '春季カップ / U-11' }, 'a4'), 'poster-春季カップ_U-11-A4.png');
  assert.equal(posterFilename({ name: 'リフレカップ' }, 'a3'), 'poster-リフレカップ-A3.png');
  assert.equal(posterFilename({ name: '' }, 'a4'), 'poster-cup-A4.png');
});

test('createQrMatrixはローカルで正方QRマトリクスを生成する', () => {
  const url = cupPublicUrl('c2026spring');
  const qr = createQrMatrix(url);
  assert.ok(qr.size >= 21 && (qr.size - 21) % 4 === 0);
  assert.equal(qr.modules.length, qr.size);
  assert.equal(qr.modules[0].length, qr.size);
  // Top-left finder pattern corner must be dark
  assert.equal(qr.modules[0][0], true);
  assert.equal(qr.modules[6][6], true);
  assert.equal(qr.modules[1][1], false);
});

test('printPageCssはA4縦・A3縦の@page指定を出力する', () => {
  const a4 = printPageCss('a4');
  assert.match(a4, /@page\s*\{\s*size:\s*A4 portrait;\s*margin:\s*0;\s*\}/);
  assert.match(a4, /margin:\s*0/);
  assert.doesNotMatch(a4, /296\.5mm/);
  const a3 = printPageCss('a3');
  assert.match(a3, /@page\s*\{\s*size:\s*A3 portrait;\s*margin:\s*0;\s*\}/);
  assert.match(a3, /margin:\s*0/);
  assert.doesNotMatch(a3, /419\.5mm/);
});

test('buildPosterPdfは用紙サイズちょうどの1ページPDFにポスター画像を全面配置する', async () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  for (const [id, w, h] of [['a4', 595.28, 841.89], ['a3', 841.89, 1190.55]]) {
    const pdf = buildPosterPdf(jpeg, 2480, 3508, id);
    const text = new TextDecoder('latin1').decode(pdf);
    assert.ok(text.startsWith('%PDF-1.4'));
    assert.match(text, /\/Count 1/);
    const box = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(text);
    assert.ok(Math.abs(+box[1] - w) < 0.05 && Math.abs(+box[2] - h) < 0.05, `${id} page size`);
    assert.ok(text.includes(`q ${box[1]} 0 0 ${box[2]} 0 0 cm /Im0 Do Q`), `${id} image fills page`);
    const start = Number(/startxref\n(\d+)/.exec(text)[1]);
    assert.equal(text.slice(start, start + 4), 'xref');
    const entries = [...text.slice(start).matchAll(/^(\d{10}) 00000 n $/gm)].map(m => +m[1]);
    assert.equal(entries.length, 5);
    entries.forEach((off, i) => assert.ok(text.startsWith(`${i + 1} 0 obj`, off), `xref ${i + 1}`));
  }
  assert.equal(posterPdfFilename({ name: 'リフレカップ' }, 'a3'), 'poster-リフレカップ-A3.pdf');
});

test('isAppleTouchDeviceはiPhone・iPadを判定する', () => {
  assert.equal(isAppleTouchDevice({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', platform: 'iPhone', maxTouchPoints: 5 }), true);
  assert.equal(isAppleTouchDevice({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)', platform: 'MacIntel', maxTouchPoints: 5 }), true);
  assert.equal(isAppleTouchDevice({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', platform: 'Win32', maxTouchPoints: 0 }), false);
});
