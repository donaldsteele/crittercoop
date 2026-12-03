import { describe, expect, it } from 'vitest';
import fixture from '../../tests/fixtures/content-ids.v1.json';
import { CONTENT_TABLES, NAME_SUGGESTIONS, PALETTE, ROLE_ORDER, SPECIES, TRAITS } from './index';

describe('content tables', () => {
  it('every shipped id still exists with the same key', () => {
    for (const [table, id, key] of fixture as [string, number, string][]) {
      const rows = CONTENT_TABLES[table] ?? [];
      expect(CONTENT_TABLES[table], `table ${table}`).toBeDefined();
      expect(rows.some((r) => r.id === id && r.key === key), `${table} ${id} ${key}`).toBe(true);
    }
  });

  it('ids are unique within each table', () => {
    for (const [table, rows] of Object.entries(CONTENT_TABLES)) {
      expect(new Set(rows.map((r) => r.id)).size, table).toBe(rows.length);
      expect(new Set(rows.map((r) => r.key)).size, `${table} keys`).toBe(rows.length);
    }
  });

  it('palette has exactly 16 colours and every form colour is 0..15', () => {
    expect(PALETTE).toHaveLength(16);
    for (const s of SPECIES) {
      for (const f of s.forms) {
        for (const role of ROLE_ORDER) {
          const c = f.colors[role];
          expect(Number.isInteger(c) && c >= 0 && c <= 15, `${s.key}/${f.key}/${role}`).toBe(true);
        }
      }
    }
  });

  it('each species has ≥ 2 normal forms, ≥ 1 rare form, and pattern 0 is none', () => {
    for (const s of SPECIES) {
      expect(s.forms.filter((f) => !f.rare).length).toBeGreaterThanOrEqual(2);
      expect(s.forms.filter((f) => f.rare).length).toBeGreaterThanOrEqual(1);
      expect(s.patterns[0]).toMatchObject({ id: 0, key: 'none' });
    }
  });

  it('name suggestions use only the charset and are ≤ 12 chars', () => {
    expect(NAME_SUGGESTIONS.length).toBeGreaterThanOrEqual(60);
    for (const n of NAME_SUGGESTIONS) {
      expect(n, n).toMatch(/^[A-Za-z0-9 -]{1,12}$/);
    }
  });

  it('trait needsMul stays within 0.7..1.3 and at most two needs', () => {
    for (const t of TRAITS) {
      const v = Object.values(t.needsMul ?? {});
      expect(v.length).toBeLessThanOrEqual(2);
      for (const m of v) expect(m).toBeGreaterThanOrEqual(0.7);
      for (const m of v) expect(m).toBeLessThanOrEqual(1.3);
    }
  });
});
