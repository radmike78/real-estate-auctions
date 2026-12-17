// Owner's rule: page content spans the full page width. No box or text block may be held to part of the page.
// Only these keep a width limit: dialogs, chat bubbles and the home page's centered hero and search bar.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const ALLOWED = ['.role-dialog', '.track-dialog', '.bubble', '.hero-inner', '.hero-band .hero-inner', '.simple-hero .hero-inner', '.simple-search', '.search-top .searchbar', '.browse'];

describe('full-width pages', () => {
  it('caps no page content with a fixed max-width', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const capped: string[] = [];
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = m[1].trim().replace(/^@media[^{]*$/, '');
      if (!/max-width:\s*[\d.]+(px|ch|em|rem)\s*[;}]?/.test(m[2])) continue;
      const sels = selector.split(',').map((s) => s.trim());
      if (sels.every((s) => ALLOWED.some((a) => s === a || s.startsWith(`${a} `) || s.startsWith(`${a}:`)))) continue;
      capped.push(selector);
    }
    expect(capped).toEqual([]);
  });
});

// Owner's rule: no small text. Nothing on the site is set below 14px (0.8rem at the 16px base is the floor, and only for labels).
describe('no small text', () => {
  it('sets no font-size below 0.8rem or 13px in any stylesheet', () => {
    const dir = new URL('../src/styles/', import.meta.url);
    const files = ['../src/styles.css', ...readdirSync(dir).filter((f) => f.endsWith('.css')).map((f) => `../src/styles/${f}`)];
    const small: string[] = [];
    for (const f of files) {
      const css = readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const m of css.matchAll(/font-size:\s*(\d*\.?\d+)(rem|px)/g)) {
        const v = Number(m[1]);
        if ((m[2] === 'rem' && v < 0.8) || (m[2] === 'px' && v < 13)) small.push(`${f}: ${m[0]}`);
      }
    }
    expect(small).toEqual([]);
  });
});

// CL15-2 (calows7): a long city name ("Rancho Cucamonga, CA") never pushes the header off the side of the page. In the
// header bar the area button may shrink below its name (min-width: 0), and the name ends in "…" (the full name stays in
// its label, and in its tooltip while cut). No width cap is added for it.
describe('header area button', () => {
  it('gives up room instead of overflowing the header', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(/\.site-header \.area-btn \{ min-width: 0; \}/);
    expect(css).toMatch(/\.area-btn span \{ overflow: hidden; text-overflow: ellipsis; white-space: nowrap; \}/);
    expect(css).not.toMatch(/\.site-header \.area-btn \{[^}]*max-width:\s*\d/);
  });
});

// CL16-5 (calows8): only the place name is cut. The state (", CA") and " County" sit in their own span that never
// shrinks, so a cut label reads "Los Ange…, CA" or "San Bern… Co., CA", never "Los Angele…" with the state gone.
describe('header area label', () => {
  it('cuts only the place name and keeps the state and county visible', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(/\.area-btn \.area-long \{ display: inline-flex; min-width: 0; \}/);
    expect(css).toMatch(/\.area-btn \.area-name \{ min-width: 0; \}/);
    expect(css).toMatch(/\.area-btn \.area-rest \{ flex: none; white-space: pre; \}/);
    // (The phone rule that swaps the name for the state's two letters still comes after it, so it still wins.)
    expect(css.indexOf('.area-btn .area-long { display: none; }')).toBeGreaterThan(css.indexOf('.area-btn .area-long { display: inline-flex;'));
    const tsx = readFileSync(new URL('../src/components/AreaPicker.tsx', import.meta.url), 'utf8');
    expect(tsx).toContain('<span className="area-long"><span ref={long} className="area-name">{shown.name}</span>{shown.rest && <span className="area-rest">{shown.rest}</span>}</span>');
    expect(tsx).toMatch(/aria-label=\{area \? `Your area: \$\{areaLabel\(area\)\}\. Change` : 'Choose your area'\}/);
  });
});
