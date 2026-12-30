interface ColorBin {
  weight: number;
  r: number;
  g: number;
  b: number;
}

const SAMPLE_SIZE = 48;

/** Pick a dominant chromatic hue, ignoring transparent and neutral pixels. */
export function artworkAccent(pixels: Uint8ClampedArray): string {
  const bins: ColorBin[] = [];
  for (let i = 0; i < 12; i++) {
    bins.push({ weight: 0, r: 0, g: 0, b: 0 });
  }
  let visible = 0;
  let colored = 0;
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const r = pixels[i]!;
    const g = pixels[i + 1]!;
    const b = pixels[i + 2]!;
    if (pixels[i + 3]! < 128) continue;
    visible++;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    if (delta < 32 || max < 48 || min > 224) continue;
    colored++;
    let hue: number;
    if (max === r) hue = ((g - b) / delta + 6) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    const bin = bins[Math.floor(hue * 2 + 0.5) % bins.length]!;
    const saturation = delta / max;
    const brightness = (max + min) / 510;
    const weight = saturation * (1 - Math.abs(brightness - 0.5));
    bin.weight += weight;
    bin.r += r * weight;
    bin.g += g * weight;
    bin.b += b * weight;
  }
  if (colored < Math.max(3, visible * 0.025)) return "";
  const best = bins.reduce((a, b) => (a.weight >= b.weight ? a : b));
  const channelHex = (channel: number) => {
    const value = Math.round(channel / best.weight);
    return value.toString(16).padStart(2, "0");
  };
  return `#${[best.r, best.g, best.b].map(channelHex).join("")}`;
}

/** Only sample existing same-origin artwork; never request external covers. */
export function loadArtworkAccent(
  source: string,
  signal: AbortSignal,
): Promise<string> {
  let url: URL;
  try {
    url = new URL(source, window.location.href);
  } catch {
    return Promise.resolve("");
  }
  if (signal.aborted) return Promise.resolve("");
  if (url.origin !== window.location.origin) return Promise.resolve("");
  if (!["http:", "https:"].includes(url.protocol)) {
    return Promise.resolve("");
  }

  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";

    function finish(accent: string) {
      image.onload = null;
      image.onerror = null;
      signal.removeEventListener("abort", abort);
      resolve(accent);
    }
    function abort() {
      finish("");
      image.removeAttribute("src");
    }

    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = SAMPLE_SIZE;
        canvas.height = SAMPLE_SIZE;
        const context = canvas.getContext("2d");
        if (!context) {
          finish("");
          return;
        }
        context.drawImage(image, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
        const pixels = context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
        finish(artworkAccent(pixels.data));
      } catch {
        finish("");
      }
    };
    image.onerror = () => finish("");
    signal.addEventListener("abort", abort, { once: true });
    image.src = url.href;
  });
}
