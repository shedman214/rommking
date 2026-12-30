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

export const HOME_LAYOUT_OPTIONS = [
  {
    id: "classic",
    icon: "mdi-view-dashboard-outline",
    label: "home.layout-classic",
  },
  {
    id: "cinema",
    icon: "mdi-movie-open-outline",
    label: "home.layout-cinema",
  },
  {
    id: "cover-flow",
    icon: "mdi-view-carousel-outline",
    label: "home.layout-cover-flow",
  },
  {
    id: "handheld",
    icon: "mdi-gamepad-variant-outline",
    label: "home.layout-handheld",
  },
] as const;
