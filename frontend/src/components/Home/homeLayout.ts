export const HOME_LAYOUTS = [
  "classic",
  "cinema",
  "cover-flow",
  "handheld",
] as const;

export type HomeLayout = (typeof HOME_LAYOUTS)[number];

export function resolveHomeLayout(
  value: string,
  legacyCinema: boolean,
): HomeLayout {
  return (
    HOME_LAYOUTS.find((layout) => layout === value) ??
    (legacyCinema ? "cinema" : "classic")
  );
}
