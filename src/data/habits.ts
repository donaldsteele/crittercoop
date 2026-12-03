export type HabitKey = 'hop' | 'doze' | 'fidget' | 'twinkle' | 'sway' | 'spin' | 'peek' | 'wiggle';
export interface HabitDef { id: number; key: HabitKey; name: string }

export const HABITS: readonly HabitDef[] = [
  { id: 1, key: 'hop', name: 'Hop' },
  { id: 2, key: 'doze', name: 'Doze' },
  { id: 3, key: 'fidget', name: 'Fidget' },
  { id: 4, key: 'twinkle', name: 'Twinkle' },
  { id: 5, key: 'sway', name: 'Sway' },
  { id: 6, key: 'spin', name: 'Spin' },
  { id: 7, key: 'peek', name: 'Peek' },
  { id: 8, key: 'wiggle', name: 'Wiggle' },
];
