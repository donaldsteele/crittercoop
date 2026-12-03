import { describe, expect, it } from 'vitest';
import type { RecipeRow, TrinketRow } from '../core/journal';
import { RECIPES, TRINKETS } from '../data';
import {
  NOT_IN_JOURNAL, UNKNOWN_TEXT, WILD_TEXT, familyHeading, foundOnText, kindText, parentsOfText, recipeRowText, speciesCountText,
  trinketCountText, trinketText,
} from './journalText';

const AT = Date.UTC(2026, 2, 14);

describe('journalText', () => {
  it('counts species and trinkets', () => {
    expect(speciesCountText(8, 20)).toBe('Species found: 8 of 20');
    expect(trinketCountText(2, 16)).toBe('Trinkets found: 2 of 16');
  });

  it('names each kind', () => {
    expect(kindText('real')).toBe('Real');
    expect(kindText('fantasy')).toBe('Fantasy');
    expect(kindText('hybrid')).toBe('Hybrid');
  });

  describe('recipeRowText', () => {
    const wyrmlotl = RECIPES.find((r) => r.id === 2)!; // axolotl + dragon (named "Baby Dragon" in SPECIES)
    const emberfox = RECIPES.find((r) => r.id === 1)!; // fox + phoenix
    const row = (recipe: typeof wyrmlotl, found: boolean, hybridKnown: boolean): RecipeRow =>
      found ? { recipe, foundAt: AT, hybridKnown } : { recipe, hybridKnown };

    it('a found recipe whose hybrid is known names all three', () => {
      expect(recipeRowText(row(wyrmlotl, true, true))).toBe('Axolotl + Baby Dragon = Wyrmlotl');
    });
    it('an unfound recipe whose hybrid is unknown names nothing', () => {
      expect(recipeRowText(row(wyrmlotl, false, false))).toBe('??? + ??? = ???');
    });
    it('a found recipe whose hybrid has not hatched names the parents only', () => {
      expect(recipeRowText(row(emberfox, true, false))).toBe('Fox + Phoenix = ???');
    });
    it('an unfound recipe whose hybrid was met names the hybrid only', () => {
      expect(recipeRowText(row(emberfox, false, true))).toBe('??? + ??? = Emberfox');
    });
  });

  it('names a trinket, with its count when over 1, or ??? when unfound', () => {
    const acorn = TRINKETS.find((t) => t.id === 1)!;
    const row = (count: number): TrinketRow => ({ trinket: acorn, count });
    expect(trinketText(row(1))).toBe('Acorn Cap');
    expect(trinketText(row(3))).toBe('Acorn Cap (3)');
    expect(trinketText(row(0))).toBe('???');
  });

  it('dates a found recipe', () => {
    expect(foundOnText(AT)).toBe(`Found ${new Date(AT).toLocaleDateString()}`);
  });
});

describe('family copy', () => {
  it('familyHeading', () => {
    expect(familyHeading('Hoot')).toBe("Hoot's family");
    expect(familyHeading('Moss Puff')).toBe("Moss Puff's family");
  });

  it('parentsOfText names a group in the Grandparents row', () => {
    expect(parentsOfText('Umber')).toBe("Umber's parents");
  });

  it('the fixed lines', () => {
    expect(WILD_TEXT).toBe('Hatched from a wild egg.');
    expect(UNKNOWN_TEXT).toBe('Unknown');
    expect(NOT_IN_JOURNAL).toBe("This pet isn't in your Journal.");
  });
});
