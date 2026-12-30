// rommking: Artwork Studio's quality check. Judges an image by its pixel
// size for the place it is shown: a cover on cards and the game page, a logo
// over the page header, a background behind the whole page.

export type ArtKind = "cover" | "logo" | "background";

export interface ArtQuality {
  level: "good" | "ok" | "low";
  width: number;
  height: number;
  /** Too wide or too tall for where it is shown, so it will be cropped or boxed. */
  oddShape: boolean;
}

// Widths below `low` look blurry; at `good` and above they stay sharp on large screens.
const WIDTH: Record<ArtKind, { low: number; good: number }> = {
  cover: { low: 300, good: 600 },
  logo: { low: 200, good: 400 },
  background: { low: 1280, good: 1920 },
};

// Width / height a kind may have before it stops fitting its place.
const SHAPE: Record<ArtKind, { min: number; max: number }> = {
  cover: { min: 0.5, max: 1.5 },
  logo: { min: 1, max: 8 },
  background: { min: 1.3, max: 2.4 },
};

export function artQuality(
  kind: ArtKind,
  { width, height }: { width: number; height: number },
): ArtQuality {
  const limits = WIDTH[kind];
  const level =
    width >= limits.good ? "good" : width >= limits.low ? "ok" : "low";
  const ratio = height > 0 ? width / height : 0;
  const shape = SHAPE[kind];
  return {
    level,
    width,
    height,
    oddShape: ratio < shape.min || ratio > shape.max,
  };
}

/** The image's pixel size, or null when it does not load. */
export function measureImage(
  src: string,
): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () =>
      resolve(
        img.naturalWidth > 0
          ? { width: img.naturalWidth, height: img.naturalHeight }
          : null,
      );
    img.onerror = () => resolve(null);
    img.src = src;
  });
}
