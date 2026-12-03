export type SpeechKey = 'cheerful' | 'sleepy' | 'shouty' | 'soft' | 'formal' | 'chatty';
export interface SpeechStyleDef { id: number; key: SpeechKey; name: string }

export const SPEECH_STYLES: readonly SpeechStyleDef[] = [
  { id: 1, key: 'cheerful', name: 'Cheerful' },
  { id: 2, key: 'sleepy', name: 'Sleepy' },
  { id: 3, key: 'shouty', name: 'Shouty' },
  { id: 4, key: 'soft', name: 'Soft' },
  { id: 5, key: 'formal', name: 'Formal' },
  { id: 6, key: 'chatty', name: 'Chatty' },
];
