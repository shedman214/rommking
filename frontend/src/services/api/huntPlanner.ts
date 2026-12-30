// rommking: Achievement Hunt Planner — started and unstarted RetroAchievements sets.
import type { HuntPlanner } from "@/__generated__";
import api from "@/services/api";

async function get(): Promise<HuntPlanner> {
  return (await api.get<HuntPlanner>("/achievements/hunt-planner")).data;
}

export default { get };
