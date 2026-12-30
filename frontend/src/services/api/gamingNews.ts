import type { GamingNewsSource } from "@/__generated__";
import api from "@/services/api";

async function getNews(): Promise<GamingNewsSource[]> {
  const { data } = await api.get<GamingNewsSource[]>("/gaming-news");
  return data;
}

export default { getNews };
