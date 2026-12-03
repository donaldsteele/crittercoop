export type NeedKey = 'hunger' | 'fun' | 'energy';
export interface TraitDef { id: number; key: string; name: string; rollable: boolean; needsMul?: Partial<Record<NeedKey, number>> }

function t(id: number, key: string, name: string, needsMul?: Partial<Record<NeedKey, number>>, rollable = true): TraitDef {
  return needsMul ? { id, key, name, rollable, needsMul } : { id, key, name, rollable };
}

export const TRAITS: readonly TraitDef[] = [
  t(1, 'greedy', 'Greedy', { hunger: 1.3 }),
  t(2, 'lazy', 'Lazy', { energy: 0.7, fun: 1.2 }),
  t(3, 'brave', 'Brave'),
  t(4, 'shy', 'Shy'),
  t(5, 'dramatic', 'Dramatic', { fun: 1.2 }),
  t(6, 'mischievous', 'Mischievous', { fun: 1.1 }),
  t(7, 'cheerful', 'Cheerful', { fun: 0.9 }),
  t(8, 'cuddly', 'Cuddly', { fun: 1.1 }),
  t(9, 'dreamy', 'Dreamy', { energy: 1.1 }),
  t(10, 'grumpy', 'Grumpy', { fun: 1.1 }),
  t(11, 'curious', 'Curious', { fun: 1.2 }),
  t(12, 'energetic', 'Energetic', { energy: 0.8, fun: 1.2 }),
  t(13, 'picky', 'Picky', { hunger: 0.9 }),
  t(14, 'clumsy', 'Clumsy', { energy: 1.1 }),
  t(15, 'proud', 'Proud'),
  t(16, 'gentle', 'Gentle', { fun: 0.9 }),
  t(17, 'chatty', 'Chatty', { fun: 1.1 }),
  t(18, 'sneaky', 'Sneaky'),
  t(19, 'sleepy', 'Sleepy', { energy: 1.3 }),
  t(20, 'playful', 'Playful', { fun: 1.2 }),
  t(21, 'aloof', 'Aloof', { fun: 0.8 }, false),
  t(22, 'clingy', 'Clingy', { fun: 1.3 }, false),
];
