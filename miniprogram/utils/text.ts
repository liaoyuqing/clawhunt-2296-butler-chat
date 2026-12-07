/** 以 Unicode 码点计数，避免 emoji 被算成 2 个字。 */
export function countChars(text: string): number {
  return Array.from(text).length;
}

export function isBlank(text: string): boolean {
  return text.trim().length === 0;
}
