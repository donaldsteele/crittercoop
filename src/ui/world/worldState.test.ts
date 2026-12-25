import { beforeEach, describe, expect, test } from 'vitest';
import { AREAS } from '../../world/area';
import { isOpen, tileAt } from '../../world/grid';
import { walkerAt } from '../../world/walker';
import { KEEPER_START, POT_THING, type WorldThing } from '../../world/yard';
import { area, jumpBeside, jumpTo, keeper, panel } from './worldState';

/** A thing walled in on every side: off the grid, so no tile beside its use tile is open. */
const WALLED: WorldThing = { id: 'walled', kind: 'pot', tx: -5, ty: -5, w: 1, h: 1, use: 'pot' };

beforeEach(() => {
  area.value = 'yard';
  keeper.value = walkerAt(KEEPER_START);
  panel.value = { kind: 'places' };
});

describe('jumpBeside', () => {
  test('with an open tile beside the thing, it moves the keeper there and says so', () => {
    expect(jumpTo(POT_THING, 'yard')).toBe(true);
    const at = tileAt(keeper.value.pos);
    expect(isOpen(AREAS.yard.grid, at)).toBe(true);
    expect(at).not.toEqual(tileAt(walkerAt(KEEPER_START).pos));
  });

  test('with no open tile beside the thing, the keeper stays in its area, the old panel closes and it says so', () => {
    const before = keeper.value;
    expect(jumpTo(WALLED, 'meadow')).toBe(false);
    expect(area.value).toBe('yard');
    expect(keeper.value).toBe(before);
    expect(panel.value).toBeNull();
    expect(jumpBeside({ tx: -5, ty: -5 })).toBe(false);
    expect(area.value).toBe('yard');
  });
});
