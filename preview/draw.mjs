import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as fontkit from 'fontkit';

const fontURL = new URL(
  '../test/data/NotoSansCJK/NotoSansCJKjp-Regular-subset.otf',
  import.meta.url,
);
const font = fontkit.openSync(fontURL);

// U+4FAE U+FE00 U+3001 U+FE00 U+4FAE.
// The two variation selectors are combining input, not preview cells.
const text = '\u{4FAE}\u{FE00}\u{3001}\u{FE00}\u{4FAE}';
const expectedIds = [3, 1, 2];
const expectedAdvances = [1000, 1000, 1000];
const expectedTotalAdvance = 3000;

// Keep both supported mapping paths honest. `glyphsForString` merges the
// selector into its preceding codepoint; `layout` is what the preview draws.
const mappedGlyphs = font.glyphsForString(text);
assert.deepEqual(
  mappedGlyphs.map((glyph) => glyph.id),
  expectedIds,
);
assert.deepEqual(
  mappedGlyphs.map((glyph) => glyph.advanceWidth),
  expectedAdvances,
);

const run = font.layout(text);
assert.equal(run.glyphs.length, 3);
assert.deepEqual(
  run.glyphs.map((glyph) => glyph.id),
  expectedIds,
);
assert.deepEqual(
  run.positions.map((position) => position.xAdvance),
  expectedAdvances,
);
assert.equal(run.advanceWidth, expectedTotalAdvance);

const cells = run.glyphs.map((glyph, index) => {
  const position = run.positions[index];
  const x = run.positions
    .slice(0, index)
    .reduce((sum, p) => sum + p.xAdvance, 0);

  let pathData = null;
  try {
    pathData = glyph.path.toSVG();
  } catch {
    // The cell count and glyph id are the contract for this preview.
    // Outline rendering is optional for fixtures whose CFF data is not
    // needed by the mapping/metrics test.
  }

  return {
    index,
    glyphId: glyph.id,
    codePoints: [...glyph.codePoints],
    x,
    xOffset: position.xOffset,
    yOffset: position.yOffset,
    advance: position.xAdvance,
    pathData,
  };
});

const report = {
  text,
  codePoints: [...text].map((character) => character.codePointAt(0)),
  glyphCount: cells.length,
  glyphIds: cells.map((cell) => cell.glyphId),
  advances: cells.map((cell) => cell.advance),
  xPositions: cells.map((cell) => cell.x),
  totalAdvance: run.advanceWidth,
  cells: cells.map(({ pathData, ...cell }) => ({
    ...cell,
    hasOutline: pathData != null,
  })),
};

const baseline = 900;
const labelTop = 70;
const cellTop = 150;
const cellHeight = 980;
const viewWidth = expectedTotalAdvance + 160;
const viewHeight = 1260;
const viewBox = `-80 -20 ${viewWidth} ${viewHeight}`;

function escapeXML(value) {
  return String(value).replace(
    /[<>&"']/g,
    (character) =>
      ({
        '<': '&lt;',
        '>': '&gt;',
        '&': '&amp;',
        '"': '&quot;',
        "'": '&apos;',
      })[character],
  );
}

const cellSVG = cells
  .map((cell) => {
    const center = cell.x + cell.advance / 2;
    const outline = cell.pathData
      ? `<g transform="translate(${cell.x + (cell.xOffset || 0)} ${baseline + (cell.yOffset || 0)}) scale(1 -1)"><path d="${escapeXML(cell.pathData)}" fill="#20242a"/></g>`
      : '';

    return `
    <g class="glyph-cell" data-glyph-index="${cell.index}" data-glyph-id="${cell.glyphId}" data-advance="${cell.advance}" transform="translate(0 0)">
      <rect x="${cell.x + 2}" y="${cellTop}" width="${cell.advance - 4}" height="${cellHeight}" rx="18" fill="${cell.index === 0 ? '#e7f0ff' : cell.index === 1 ? '#edf7ed' : '#fff2df'}" stroke="#9aa7b4" stroke-width="3"/>
      <text x="${center}" y="${labelTop}" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="64" font-weight="700" fill="#17202a">gid ${cell.glyphId}</text>
      <text x="${center}" y="${cellTop + 58}" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="38" fill="#5c6773">advance ${cell.advance}</text>
      ${outline}
    </g>`;
  })
  .join('');

const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="900" height="367" data-glyph-count="${report.glyphCount}" data-glyph-ids="${report.glyphIds.join(' ')}" data-advances="${report.advances.join(' ')}" data-total-advance="${report.totalAdvance}">
  <title>Variation-selector run: glyphs 3, 1, 2</title>
  <script type="application/json" id="preview-data"><![CDATA[${JSON.stringify(report, null, 2)}]]></script>
  <rect x="-80" y="-20" width="${viewWidth}" height="${viewHeight}" fill="#f7f4ec"/>
  <line x1="0" y1="${baseline}" x2="${expectedTotalAdvance}" y2="${baseline}" stroke="#c8d0d8" stroke-width="4" stroke-dasharray="16 14"/>
  ${cellSVG}
  <line x1="${expectedTotalAdvance}" y1="${cellTop - 20}" x2="${expectedTotalAdvance}" y2="${cellTop + cellHeight + 20}" stroke="#c0392b" stroke-width="6"/>
  <text x="${expectedTotalAdvance / 2}" y="1190" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="48" font-weight="700" fill="#c0392b">total advance ${expectedTotalAdvance}</text>
</svg>
`;

fs.writeFileSync(new URL('./out.svg', import.meta.url), svg);
fs.writeFileSync(
  new URL('./out.json', import.meta.url),
  `${JSON.stringify(report, null, 2)}\n`,
);
console.log(
  'wrote preview/out.svg and preview/out.json',
  JSON.stringify({
    glyphCount: report.glyphCount,
    glyphIds: report.glyphIds,
    advances: report.advances,
    totalAdvance: report.totalAdvance,
  }),
);
