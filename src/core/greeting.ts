/** "Good morning", by the clock of the reader. In the small hours it is just a hello. */
export function greeting(now: number): string {
  const hour = new Date(now).getHours();
  return hour < 5 ? 'Hello' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}
