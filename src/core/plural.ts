/** "1 game", "1,250 games". Words that don't take an s come with their own plural. */
export const plural = (n: number, word: string, many = `${word}s`): string => `${n.toLocaleString('en')} ${n === 1 ? word : many}`;
/** "54%" for 0.54. */
export const percent = (share: number): string => `${Math.round(share * 100)}%`;
