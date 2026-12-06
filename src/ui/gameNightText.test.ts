import { describe, expect, it } from 'vitest';
import {
  addRefusalText, gameNightPetLine, imPlayerText, passText, pickPrompt, trophyCodeText, trophyLine, winsText,
} from './gameNightText';

describe('gameNightText', () => {
  it('words each trophy placing', () => {
    expect(trophyLine('Mochi', 1, 6)).toBe('Mochi was Champion of Game night (6 pets)!');
    expect(trophyLine('Biscuit', 2, 6)).toBe('Biscuit made the runner-up at Game night (6 pets).');
    expect(trophyLine('Biscuit', 3, 6)).toBe('Biscuit made the semi-final at Game night (6 pets).');
    expect(trophyLine('Biscuit', 4, 8)).toBe('Biscuit made the quarter-final at Game night (8 pets).');
  });

  it('gives the pet page line', () => {
    expect(gameNightPetLine({ played: 3, trophies: 2, best: 1, nights: [1, 2, 3] })).toBe('Game night champion ×2');
    expect(gameNightPetLine({ played: 3, trophies: 0, best: 3, nights: [1, 2, 3] })).toBe('Played Game night ×3 · best: semi-final');
    expect(gameNightPetLine({ played: 1, trophies: 0, best: 2, nights: [1] })).toBe('Played Game night ×1 · best: runner-up');
  });

  it('words the host refusals', () => {
    expect(addRefusalText('duplicate').text).toBe('That pet is already in.');
    expect(addRefusalText('full').text).toBe('The bracket is full (8 pets).');
    expect(addRefusalText('not-entry').text).toBe("That's not a Game night entry. Ask your friend to tap Join game night.");
    expect(addRefusalText('newer-version').newer).toBe(true);
    expect(addRefusalText('unknown-content')).toEqual({ text: 'Update Critter Coop to use this code', newer: true });
    expect(addRefusalText('corrupt').text).toBe('This code looks broken.');
  });

  it('words trophy code problems', () => {
    expect(trophyCodeText('newer-version').newer).toBe(true);
    expect(trophyCodeText('entry').text).toMatch(/Show it to the host/);
    expect(trophyCodeText('not-game-night').text).toMatch(/not a trophy/);
  });

  it('words a match', () => {
    expect(pickPrompt('Mochi', 'Biscuit')).toBe("Mochi's player, pick a move. Biscuit's player, look away.");
    expect(passText('Biscuit')).toBe("Pass the phone to Biscuit's player");
    expect(imPlayerText('Biscuit')).toBe("I'm Biscuit's player");
    expect(winsText('Mochi')).toBe('Mochi wins!');
  });
});
