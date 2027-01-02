// Colors taken from artwork.

// ── Sample the dominant color of an image ───────────────────────────────────
// Resolves to [r, g, b], or null if the image can't be read or has no usable color.
export function sampleColor(url) {
  return new Promise((resolve) => {
    if (!url) return resolve(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onerror = () => resolve(null);
    img.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, size, size);
        resolve(averageColor(ctx.getImageData(0, 0, size, size).data));
      } catch {
        resolve(null);
      }
    };
    img.src = url;
  });
}

// Saturated pixels count most; near-black and near-white ones are skipped.
export function averageColor(data) {
  let [r, g, b, total] = [0, 0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    const pixel = [data[i], data[i + 1], data[i + 2]];
    const brightness = (pixel[0] + pixel[1] + pixel[2]) / 3;
    if (brightness < 25 || brightness > 230) continue;
    const max = Math.max(...pixel);
    const saturation = (max - Math.min(...pixel)) / max;
    const weight = saturation ** 2 + 0.02;
    r += pixel[0] * weight; g += pixel[1] * weight; b += pixel[2] * weight; total += weight;
  }
  return total ? [r / total, g / total, b / total] : null;
}

// ── Turn it into an ink that is readable on paper, and under white text ─────
const luminance = (rgb) => {
  const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const PAPER = [233, 236, 235]; // keep in sync with --paper in index.css
export const contrastWithPaper = (rgb) => (luminance(PAPER) + 0.05) / (luminance(rgb) + 0.05);

export function toInk(rgb) {
  const max = Math.max(...rgb);
  const min = Math.min(...rgb);
  if (max - min < 18) return null; // black-and-white photo: keep the default ink
  // Push the color away from grey, then darken until it passes 5:1.
  let ink = rgb.map((v) => Math.max(0, v - min * 0.6));
  while (contrastWithPaper(ink) < 5) ink = ink.map((v) => v * 0.95);
  return ink.map(Math.round);
}
