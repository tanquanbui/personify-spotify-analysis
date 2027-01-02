// Shared text formatting.
export const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

export const formatHour = (h) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;

export function formatLength(ms) {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
