import { makeGrid, type WalkGrid } from './grid';

/** Test helper: build a grid from string rows ('.' open, '#' closed). */
export function gridOf(rows: string[]): WalkGrid {
  return makeGrid(rows[0]!.length, rows.length, (tx, ty) => rows[ty]![tx] === '.');
}
