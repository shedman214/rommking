// rommking: "Request this game" — sends a request to ROMarr's wanted list.
import api from "@/services/api";

let enabledCache: Promise<boolean> | null = null;

function enabled(): Promise<boolean> {
  enabledCache ??= api
    .get<{ enabled: boolean }>("/game-requests/config")
    .then((r) => r.data.enabled)
    .catch(() => false);
  return enabledCache;
}

async function requestGame(title: string, platform: string, platformSlug?: string | null) {
  return (
    await api.post<{ ok: boolean; title: string; platform: string }>("/game-requests", {
      title,
      platform,
      platform_slug: platformSlug ?? null,
    })
  ).data;
}

export default { enabled, requestGame };
