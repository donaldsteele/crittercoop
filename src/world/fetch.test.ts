import { describe, expect, it } from 'vitest';
import { FETCH_MS, THROW_MS, ballPos, ballTile, fetchPose, planFetch } from './fetch';
import { TILE, isOpen, tileAt, tileCentre, type Tile } from './grid';
import { roamAt } from './roam';
import { gridOf } from './testGrid';
import { ROAM_TILES, YARD_GRID } from './yard';

const near = (a: { x: number; y: number }, b: { x: number; y: number }, d = 0.5) =>
  expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThanOrEqual(d);

describe('fetch', () => {
  it('ballTile prefers 3 up, then left, right, down', () => {
    const rows = Array(9).fill('.'.repeat(9));
    const grid = gridOf(rows);
    const roam: Tile[] = [];
    for (let ty = 0; ty < 9; ty++) for (let tx = 0; tx < 9; tx++) roam.push({ tx, ty });
    const k = { tx: 4, ty: 4 };
    expect(ballTile(grid, roam, k)).toEqual({ tx: 4, ty: 1 });
    expect(ballTile(grid, roam.filter((t) => !(t.tx === 4 && t.ty === 1)), k)).toEqual({ tx: 1, ty: 4 });
    expect(ballTile(grid, roam.filter((t) => !(t.tx === 4 && t.ty === 1) && !(t.tx === 1 && t.ty === 4)), k)).toEqual({ tx: 7, ty: 4 });
    const noThree = roam.filter((t) => !((t.tx === 4 && t.ty === 1) || (t.tx === 1 && t.ty === 4) || (t.tx === 7 && t.ty === 4)));
    expect(ballTile(grid, noThree, k)).toEqual({ tx: 4, ty: 7 });
    const none = roam.filter((t) => !((t.tx === 4 && t.ty === 1) || (t.tx === 1 && t.ty === 4) || (t.tx === 7 && t.ty === 4) || (t.tx === 4 && t.ty === 7)));
    const got = ballTile(grid, none, k);
    expect(Math.max(Math.abs(got.tx - 4), Math.abs(got.ty - 4))).toBeLessThanOrEqual(1);
    // closed tiles are skipped
    const g2 = gridOf(['.........', '.........', '.........', '....#....', '.........', '.........', '.........', '.........', '.........']);
    expect(ballTile(g2, roam, k)).toEqual({ tx: 4, ty: 1 });
  });

  const grid = gridOf(Array(7).fill('.'.repeat(30)));
  const roam: Tile[] = [];
  for (let ty = 1; ty < 6; ty++) for (let tx = 0; tx < 30; tx++) roam.push({ tx, ty });

  it('fetchPose starts at the pet, reaches the ball, and ends at the roam pose at startAt + FETCH_MS', () => {
    const seed = 7;
    const startAt = 100_000;
    const pet = roamAt(seed, startAt, false, grid, roam);
    const keeperAt = { tx: tileAt(pet.pos).tx, ty: 3 };
    const f = planFetch(grid, roam, 'p', seed, pet, tileCentre(keeperAt), keeperAt, startAt, false);
    near(fetchPose(f, startAt)!.pos, pet.pos);
    near(fetchPose(f, startAt + THROW_MS - 1)!.pos, pet.pos);
    expect(fetchPose(f, startAt + THROW_MS - 1)!.facing).toBe(pet.facing);
    const lf = planFetch(grid, roam, 'p', seed, { ...pet, facing: 'left' }, tileCentre(keeperAt), keeperAt, startAt, false);
    expect(fetchPose(lf, startAt)!.facing).toBe('left');
    const end = roamAt(seed, startAt + FETCH_MS, false, grid, roam).pos;
    near(fetchPose(f, startAt + FETCH_MS - 1)!.pos, end, 1);
    expect(fetchPose(f, startAt + FETCH_MS)).toBeNull();
    expect(fetchPose(f, startAt + FETCH_MS + 5000)).toBeNull();
    let hit = false;
    for (let t = startAt; t < startAt + FETCH_MS; t += 20) {
      const p = fetchPose(f, t)!;
      if (Math.hypot(p.pos.x - f.ball.x, p.pos.y - f.ball.y) < 0.5) hit = true;
    }
    expect(hit).toBe(true);
  });

  it('ballPos flies, lands at the ball tile centre, then rides with the pet', () => {
    const seed = 3;
    const startAt = 5000;
    const pet = roamAt(seed, startAt, true, grid, roam);
    const keeperAt = { tx: tileAt(pet.pos).tx, ty: 3 };
    const f = planFetch(grid, roam, 'p', seed, pet, tileCentre(keeperAt), keeperAt, startAt, true);
    near(ballPos(f, startAt)!.pos, f.from);
    expect(ballPos(f, startAt)!.lift).toBeCloseTo(0);
    const mid = ballPos(f, startAt + THROW_MS / 2)!;
    expect(mid.lift).toBeCloseTo(24);
    near(mid.pos, { x: (f.from.x + f.ball.x) / 2, y: (f.from.y + f.ball.y) / 2 }, 0.01);
    const landed = ballPos(f, startAt + THROW_MS + 1)!;
    near(landed.pos, f.ball, 0.01);
    expect(landed.lift).toBe(0);
    let rode = false;
    for (let t = startAt + THROW_MS; t < startAt + FETCH_MS; t += 20) {
      const b = ballPos(f, t);
      const p = fetchPose(f, t);
      if (b && b.lift === 12) { rode = true; near(b.pos, p!.pos, 0.01); }
    }
    expect(rode).toBe(true);
    expect(ballPos(f, startAt + FETCH_MS)).toBeNull();
  });

  it('a fetch longer than FETCH_MS still ends at FETCH_MS', () => {
    const long = gridOf(['.'.repeat(120)]);
    const lroam: Tile[] = Array.from({ length: 120 }, (_, tx) => ({ tx, ty: 0 }));
    const pet = { pos: tileCentre({ tx: 2, ty: 0 }), facing: 'right' as const, moving: false };
    const keeperAt = { tx: 100, ty: 0 };
    const f = planFetch(long, lroam, 'p', 1, pet, tileCentre(keeperAt), keeperAt, 0, false);
    expect(fetchPose(f, FETCH_MS - 1)).not.toBeNull();
    expect(fetchPose(f, FETCH_MS)).toBeNull();
    expect(ballPos(f, FETCH_MS)).toBeNull();
  });

  it('every pose stays on open tiles', () => {
    const starts: Tile[] = [ROAM_TILES[0]!, ROAM_TILES[10]!, ROAM_TILES[ROAM_TILES.length >> 1]!, ROAM_TILES[ROAM_TILES.length - 5]!, ROAM_TILES[ROAM_TILES.length - 1]!];
    starts.forEach((s, i) => {
      const keeperAt = ROAM_TILES[(i * 37 + 11) % ROAM_TILES.length]!;
      const pet = { pos: tileCentre(s), facing: 'left' as const, moving: false };
      const f = planFetch(YARD_GRID, ROAM_TILES, 'p', i + 1, pet, tileCentre(keeperAt), keeperAt, 1000, false);
      expect(isOpen(YARD_GRID, tileAt(f.ball))).toBe(true);
      for (let t = 1000; t < 1000 + FETCH_MS; t += 50) {
        const p = fetchPose(f, t)!;
        expect(isOpen(YARD_GRID, tileAt(p.pos))).toBe(true);
        const b = ballPos(f, t);
        if (b && t >= 1000 + THROW_MS) expect(isOpen(YARD_GRID, tileAt(b.pos))).toBe(true);
      }
    });
    expect(TILE).toBe(32);
  });
});
