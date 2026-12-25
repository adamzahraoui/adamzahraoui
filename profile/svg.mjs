import { readFile } from 'node:fs/promises';
import * as hb from 'harfbuzzjs';
import subsetFont from 'subset-font';

export const escape = value => String(value).replace(/[&<>"']/g,
  char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const decimal = value => Number(value.toFixed(4));
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const lengths = text => Array.from(segmenter.segment(text)).length;
const fontFiles = {
  heading: '@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2',
  mono: '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2',
};
const fonts = Object.fromEntries(await Promise.all(Object.entries(fontFiles).map(async ([style, path]) => {
  const source = await readFile(new URL(`../node_modules/${path}`, import.meta.url));
  const options = style === 'heading' ? { variationAxes: { wght: 760 } } : {};
  const sfnt = await subsetFont(source, undefined, { ...options, keepAllGlyphs: true, targetFormat: 'sfnt' });
  const bytes = sfnt.buffer.slice(sfnt.byteOffset, sfnt.byteOffset + sfnt.byteLength);
  const face = new hb.Face(new hb.Blob(bytes));
  return [style, { source, options, upem: face.upem, font: new hb.Font(face) }];
})));

function glyphs(text, style) {
  const buffer = new hb.Buffer();
  buffer.addText(text);
  buffer.guessSegmentProperties();
  hb.shape(fonts[style].font, buffer);
  const positions = buffer.getGlyphPositions();
  return buffer.getGlyphInfos().map(({ codepoint }, index) =>
    ({ id: codepoint, ...positions[index] }));
}

export function textWidth(text, size, style = 'heading') {
  return glyphs(text, style).reduce((sum, glyph) => sum + glyph.xAdvance, 0)
    * size / fonts[style].upem;
}

const colors = {
  dark: {
    bg: '#050A14', edge: '#102541', tube: '#008CFF', accent: '#00D4FF',
    soft: '#70CFFF', core: '#DDF6FF', text: '#F0F7FF', muted: '#8DAAC8', faint: '#122B46',
  },
  light: {
    bg: '#F5FAFF', edge: '#D6E8FA', tube: '#0066CC', accent: '#0086B3',
    soft: 'var(--accent)', text: '#071B33', muted: '#486584', faint: '#DCEBFA',
  },
};

export function roundRect(x, y, width, height, radius) {
  return `M${x + radius} ${y}H${x + width - radius}Q${x + width} ${y} ${x + width} ${y + radius}V${y + height - radius}Q${x + width} ${y + height} ${x + width - radius} ${y + height}H${x + radius}Q${x} ${y + height} ${x} ${y + height - radius}V${y + radius}Q${x} ${y} ${x + radius} ${y}Z`;
}

export function circle(x, y, r) {
  return `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;
}

export class Card {
  constructor(title, width, height) {
    Object.assign(this, { title, width, height });
    this.tubes = [];
    this.background = [];
    this.foreground = [];
    this.definitions = [];
    this.animations = new Map();
    this.characters = { heading: new Set(), mono: new Set() };
  }

  animate(kind, start, end, steps = 1) {
    const key = [kind, start, end, steps].join('/');
    if (this.animations.has(key)) return this.animations.get(key).name;
    const name = `a${this.animations.size}`;
    this.animations.set(key, { name, kind, start, end, steps });
    return name;
  }

  animationStyles() {
    const holdSeconds = 10;
    const resetSeconds = 0.5;
    const pulseFadeSeconds = 0.27;
    const animations = [...this.animations.values()];
    const ready = Math.max(0, ...animations.map(({ kind, end }) => end + (kind === 'pulse' ? pulseFadeSeconds : 0)));
    const duration = decimal(ready + holdSeconds + resetSeconds);
    const percent = time => `${decimal(100 * time / duration)}%`;
    const off = percent(ready + holdSeconds);
    return animations.map(({ name, kind, start, end, steps }) => {
      const begin = percent(Math.max(0.002, start));
      const hidden = percent(Math.max(0, start - 0.001));
      const done = percent(end);
      const frames = {
        tube: `0%,${hidden}{opacity:0;stroke-dashoffset:1}${begin}{opacity:1;stroke-dashoffset:1}${done},${off}{opacity:1;stroke-dashoffset:0}100%{opacity:0;stroke-dashoffset:1}`,
        fade: `0%,${begin}{opacity:0}${done},${off}{opacity:1}100%{opacity:0}`,
        type: `0%,${begin}{transform:scaleX(0);animation-timing-function:steps(${steps},end)}${done},${off}{transform:scaleX(1)}100%{transform:scaleX(0);animation-timing-function:linear}`,
        pulse: `0%,${begin}{opacity:0}${done}{opacity:.85}${percent(end + pulseFadeSeconds)},100%{opacity:0}`,
      };
      return `.${name}{animation:${name} ${duration}s linear infinite}@keyframes ${name}{${frames[kind]}}`;
    }).join('\n');
  }

  shell() {
    this.background.push(`<rect x="3" y="3" width="${this.width - 6}" height="${this.height - 6}" rx="18" fill="var(--bg)" stroke="var(--edge)" stroke-width="2"/>`);
    this.tube(roundRect(5, 5, this.width - 10, this.height - 10, 16), 0.02, 0.79, { weight: 2.1 });
  }

  tube(path, start, end, { weight = 2, scale = 1, transform = '', fill = 'none', fadeEnd, opacity = 1 } = {}) {
    const animation = this.animate('tube', start, end);
    const geometry = `d="${path}"${transform ? ` transform="${transform}"` : ''}`;
    if (fill !== 'none') {
      const fade = this.animate('fade', end, fadeEnd ?? end + 0.22);
      this.tubes.push({ fill: `<g opacity="${opacity}"><path class="${fade}" ${geometry} fill="${fill}" stroke="none"/></g>` });
    }
    const markup = (width, tone) =>
      `<g opacity="${opacity}"><path class="tube ${animation}" ${geometry} pathLength="1" stroke="${tone}" stroke-width="${decimal(width / scale)}"/></g>`;
    this.tubes.push({
      line: markup(weight, 'var(--tube)'),
      core: markup(weight * 0.36, 'var(--core)'),
    });
  }

  write(value, x, y, { size = 23, style = 'mono', color = 'text', anchor = 'start', start, end, type = false, maxWidth = Infinity } = {}) {
    value = String(value);
    for (const character of value) this.characters[style].add(character);
    const width = textWidth(value, size, style);
    if (width > maxWidth) size *= maxWidth / width;
    let text = `<text class="${style}" x="${x}" y="${y}" fill="var(--${color})" text-anchor="${anchor}" font-size="${decimal(size)}">${escape(value)}</text>`;
    if (start !== undefined && value.length) {
      if (type) {
        const actual = textWidth(value, size, style);
        const left = x - (anchor === 'end' ? actual : anchor === 'middle' ? actual / 2 : 0);
        const animation = this.animate('type', start, end, lengths(value));
        const clip = `clip${this.definitions.length}`;
        this.definitions.push(`<clipPath id="${clip}"><rect class="${animation}" x="${decimal(left - 2)}" y="${decimal(y - size * 1.15)}" width="${decimal(actual + 4)}" height="${decimal(size * 1.5)}" style="transform-origin:${decimal(left - 2)}px 0"/></clipPath>`);
        text = `<g clip-path="url(#${clip})">${text}</g>`;
      } else {
        text = `<g class="${this.animate('fade', start, end)}">${text}</g>`;
      }
    }
    this.foreground.push(text);
  }

  letters(value, x, y, { size, gap = 0, maxWidth = Infinity, anchor = 'start', start, step, draw, weight = 2, fill = 'none' }) {
    const outlines = glyphs(value, 'heading');
    const font = fonts.heading;
    const advance = outlines.reduce((sum, glyph) => sum + glyph.xAdvance, 0);
    const span = advance * size / font.upem + Math.max(0, outlines.length - 1) * gap;
    if (span > maxWidth) {
      size *= maxWidth / span;
      gap *= maxWidth / span;
    }
    const scale = size / font.upem;
    const width = advance * scale + Math.max(0, outlines.length - 1) * gap;
    let cursor = x - (anchor === 'middle' ? width / 2 : anchor === 'end' ? width : 0);
    outlines.forEach((glyph, index) => {
      const path = font.font.glyphToPath(glyph.id);
      if (path) {
        const begin = start + step * index;
        this.tube(path, begin, begin + draw, {
          weight, scale, fill,
          transform: `translate(${decimal(cursor + glyph.xOffset * scale)} ${decimal(y - glyph.yOffset * scale)}) scale(${decimal(scale)} ${decimal(-scale)})`,
        });
      }
      cursor += glyph.xAdvance * scale + gap;
    });
  }

  async render(theme) {
    const dark = theme === 'dark';
    const { width, height } = this;
    const fontCss = await Promise.all(Object.entries(this.characters).map(async ([style, characters]) => {
      if (!characters.size) return '';
      const { source, options } = fonts[style];
      const subset = await subsetFont(source, [...characters].sort().join(''), { ...options, targetFormat: 'woff2' });
      return `@font-face{font-family:${style};src:url(data:font/woff2;base64,${subset.toString('base64')}) format('woff2')}.${style}{font-family:${style},${style === 'mono' ? 'monospace' : 'sans-serif'}}`;
    }));
    const filter = dark ? `<filter id="glow" filterUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceAlpha" stdDeviation="2" result="blur"/><feFlood flood-color="${colors.dark.accent}" flood-opacity=".4" result="cyan"/><feComposite in="cyan" in2="blur" operator="in" result="halo"/><feMerge><feMergeNode in="halo"/><feMergeNode in="SourceGraphic"/></feMerge></filter>` : '';
    const palette = Object.entries(colors[theme]).map(([key, value]) => `--${key}:${value}`).join(';');
    const animations = this.animationStyles();
    const fills = this.tubes.map(tube => tube.fill ?? '').join('\n');
    const lines = this.tubes.map(tube => tube.line ?? '').join('\n');
    const cores = dark ? this.tubes.map(tube => tube.core ?? '').join('\n') : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escape(this.title)}">
<title>${escape(this.title)}</title>
<defs>${filter}${this.definitions.join('\n')}</defs>
<style>
:root{${palette}}
${fontCss.join('\n')}
.tube{fill:none;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1 1;stroke-dashoffset:0}
.pulse{opacity:0}
${animations}
@media (prefers-reduced-motion:reduce){*{animation:none!important}.pulse{display:none}}
</style>
${this.background.join('\n')}
<g${dark ? ' filter="url(#glow)"' : ''}>
${fills}
${lines}
${cores}
</g>
${this.foreground.join('\n')}
</svg>
`;
  }
}
