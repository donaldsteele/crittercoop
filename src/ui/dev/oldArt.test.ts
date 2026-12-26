import { describe, expect, it } from 'vitest';
import { HATS, PALETTE, ROLE_ORDER, SPECIES } from '../../data';
import { colorsFor } from '../../render/recolor';
import { EGG_FRAME_ORDER, FRAME_ORDER } from '../../render/sprites';
import { HAT_ANCHORS } from '../../../art/old/hatAnchors';
import { OLD_HAT_COLORS, oldColours, oldEggSheet, oldHatAnchor, oldHatBox, oldHatSheet, oldPetSheet, parseGrid } from './oldArt';

// The dev gallery's old art (soft art, phase 2): the pet, egg and hat sheets are gone from the game, and their text
// grids (art/old/) are read at dev time only, to show the old art beside the new.

const MASKS = ['pattern1', 'pattern2', 'pattern3'];

describe('the old grids in art/old', () => {
  it('give every species its old Baby (32 px) and Adult (48 px) sheet: the six frames, then the three pattern masks', () => {
    for (const s of SPECIES) {
      for (const [stage, size] of [['baby', 32], ['adult', 48]] as const) {
        const sheet = oldPetSheet(s.key, stage);
        expect(sheet, `${s.key} ${stage}`).toBeDefined();
        expect(sheet!.size, `${s.key} ${stage}`).toBe(size);
        expect([...sheet!.frames.keys()], `${s.key} ${stage}`).toEqual([...FRAME_ORDER, ...MASKS]);
        for (const f of FRAME_ORDER) expect(sheet!.frames.get(f)!.some((v) => v !== 0), `${s.key} ${stage} ${f}`).toBe(true);
      }
    }
    expect(oldPetSheet('nope', 'baby')).toBeUndefined();
  });

  it('give the plain egg and every hybrid its own: egg0, egg1 and crack, 32 px', () => {
    const kinds = ['plain', ...SPECIES.filter((s) => s.kind === 'hybrid').map((s) => s.key)];
    expect(kinds).toHaveLength(9);
    for (const kind of kinds) {
      const sheet = oldEggSheet(kind);
      expect(sheet?.size, kind).toBe(32);
      expect([...sheet!.frames.keys()], kind).toEqual([...EGG_FRAME_ORDER]);
    }
    expect(oldEggSheet('fox')).toBeUndefined(); // a base species hatches from the plain egg
  });

  it('give both hat sheets, one cell per hat in HATS order: 16 px over Baby art, 24 px over Adult art', () => {
    for (const [stage, size] of [['baby', 16], ['adult', 24]] as const) {
      const sheet = oldHatSheet(stage)!;
      expect(sheet.size).toBe(size);
      expect([...sheet.frames.keys()]).toEqual(HATS.map((h) => h.key));
    }
    expect(OLD_HAT_COLORS).toEqual({ 1: 0, 2: 5, 3: 7, 4: 9, 5: 2, 6: 13, 7: 14, 8: 3 });
  });
});

describe('parseGrid and oldColours', () => {
  const grid = '# frame: idle0\n12\n.3\n# a comment\n# frame: pattern1\n77\n7.\n';
  const colours = colorsFor(SPECIES[0]!.forms[0]!);
  const pattern = colours[ROLE_ORDER.indexOf('pattern') + 1]!;

  it('reads each frame as role indices, row by row (0 clear, 1 to 8 the roles in ROLE_ORDER)', () => {
    const sheet = parseGrid(grid, 2);
    expect([...sheet.frames.keys()]).toEqual(['idle0', 'pattern1']);
    expect([...sheet.frames.get('idle0')!]).toEqual([1, 2, 0, 3]);
    expect([...sheet.frames.get('pattern1')!]).toEqual([7, 7, 7, 0]);
  });

  it('throws on a row of the wrong width', () => {
    expect(() => parseGrid('# frame: idle0\n123\n', 2)).toThrow(/3 wide, expected 2/);
  });

  it('paints a frame in the form\'s role colours, and a mask\'s pattern pixels over opaque pixels only', () => {
    const sheet = parseGrid(grid, 2);
    expect(oldColours(sheet, 'idle0', colours)).toEqual([colours[1], colours[2], null, colours[3]]);
    expect(oldColours(sheet, 'idle0', colours, 'pattern1')).toEqual([pattern, pattern, null, colours[3]]);
    expect(oldColours(sheet, 'nope', colours)).toEqual([null, null, null, null]);
  });

  it('paints a hat cell in its fixed colours', () => {
    const cell = oldHatSheet('baby')!;
    const fixed = [null, ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => PALETTE[OLD_HAT_COLORS[n]!]!)];
    const px = oldColours(cell, 'party-hat', fixed);
    expect(px.some((c) => c === PALETTE[5])).toBe(true); // rose
    for (const c of px) if (c !== null) expect(fixed).toContain(c);
  });
});

describe('the old hat anchors (art/old/hatAnchors.ts)', () => {
  it('has one entry per species, and a frame without its own point uses idle', () => {
    expect(Object.keys(HAT_ANCHORS).sort()).toEqual(SPECIES.map((s) => s.key).sort());
    for (const [key, a] of Object.entries(HAT_ANCHORS)) {
      for (const stage of ['baby', 'adult'] as const) {
        for (const spot of ['head', 'neck'] as const) {
          const fa = a[stage][spot];
          expect(oldHatAnchor(key, stage, 'idle1', spot)).toEqual(fa.idle);
          for (const f of ['eat', 'sleep', 'happy', 'sad'] as const) expect(oldHatAnchor(key, stage, f, spot)).toEqual(fa[f] ?? fa.idle);
        }
      }
    }
    expect(oldHatAnchor('nope', 'baby', 'idle0', 'head')).toBeUndefined();
  });

  it('oldHatBox puts the cell\'s bottom centre on the anchor at s = 1, 2 and 3, mirrored to F - x when flipped', () => {
    for (const [stage, c, F] of [['baby', 16, 32], ['adult', 24, 48]] as const) {
      for (const s of [1, 2, 3]) {
        const [ax, ay] = oldHatAnchor('fox', stage, 'idle0', 'head')!;
        const box = oldHatBox(1, 'fox', stage, 'idle0', 10, 20, s, false)!;
        expect(box.w).toBe((c * s) / 2);
        expect(box.x + box.w / 2).toBe(10 + (ax * s) / 2);
        expect(box.y + box.w).toBe(20 + ((ay + 1) * s) / 2);
        const flipped = oldHatBox(1, 'fox', stage, 'idle0', 10, 20, s, true)!;
        expect(flipped.x + flipped.w / 2).toBe(10 + ((F - ax) * s) / 2);
        expect(flipped.y).toBe(box.y);
      }
    }
    expect(oldHatBox(0, 'fox', 'baby', 'idle0', 0, 0, 2, false)).toBeUndefined();
    expect(oldHatBox(1, 'nope', 'baby', 'idle0', 0, 0, 2, false)).toBeUndefined();
  });
});
