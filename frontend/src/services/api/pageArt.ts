// Page art: the logos and backdrops shown on game and collection pages.
import api from "@/services/api";

export type PageArtTarget =
  { kind: "rom"; id: number } | { kind: "collection"; id: string };

function base(target: PageArtTarget): string {
  return target.kind === "rom"
    ? `/roms/${target.id}/page-art`
    : `/collections/virtual/${target.id}/page-art`;
}

function imageForm(file: File): FormData {
  const form = new FormData();
  form.append("image", file);
  return form;
}

async function addBackdrop(target: PageArtTarget, file: File) {
  return api.post<{ file_name: string }>(
    `${base(target)}/backdrops`,
    imageForm(file),
  );
}

async function deleteBackdrop(target: PageArtTarget, fileName: string) {
  return api.delete(
    `${base(target)}/backdrops/${encodeURIComponent(fileName)}`,
  );
}

async function setLogo(target: PageArtTarget, file: File) {
  return api.put(`${base(target)}/logo`, imageForm(file));
}

async function deleteLogo(target: PageArtTarget) {
  return api.delete(`${base(target)}/logo`);
}

async function setTheme(target: PageArtTarget, file: File) {
  const form = new FormData();
  form.append("audio", file);
  return api.put(`${base(target)}/theme`, form);
}

// rommking: one theme song by its file name, or all of them.
async function deleteTheme(target: PageArtTarget, name?: string) {
  return api.delete(`${base(target)}/theme`, {
    params: name ? { name } : undefined,
  });
}

async function addFromUrl(
  target: PageArtTarget,
  url: string,
  kind: "logo" | "backdrop",
) {
  return api.post(`${base(target)}/from-url`, { url, kind });
}

// rommking: bezels (the frame around the game picture).
async function setBezel(target: PageArtTarget, file: File) {
  return api.put(`${base(target)}/bezel`, imageForm(file));
}
async function deleteBezel(target: PageArtTarget) {
  return api.delete(`${base(target)}/bezel`);
}
async function setBezelFromUrl(
  target: PageArtTarget,
  url: string,
  platform: boolean,
) {
  return api.post(`${base(target)}/bezel/from-url`, { url, platform });
}
async function setPlatformBezel(platformId: number, file: File) {
  return api.put(`/platforms/${platformId}/page-art/bezel`, imageForm(file));
}
async function deletePlatformBezel(platformId: number) {
  return api.delete(`/platforms/${platformId}/page-art/bezel`);
}
async function setPlatformIcon(platformId: number, file: File) {
  return api.put(`/platforms/${platformId}/page-art/icon`, imageForm(file));
}
async function deletePlatformIcon(platformId: number) {
  return api.delete(`/platforms/${platformId}/page-art/icon`);
}

export default {
  setBezel,
  deleteBezel,
  setBezelFromUrl,
  setPlatformBezel,
  deletePlatformBezel,
  setPlatformIcon,
  deletePlatformIcon,
  addFromUrl,
  addBackdrop,
  deleteBackdrop,
  setLogo,
  deleteLogo,
  setTheme,
  deleteTheme,
};
