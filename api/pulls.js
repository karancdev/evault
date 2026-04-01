import { useQuery } from "@tanstack/react-query";
import { Pack, PullRecord } from "../data/packs";

export interface CourtyardData {
  packs: Pack[];
  recentPulls: PullRecord[];
  totalPulls: number;
  posEV: number;
  avgEV: number;
  bestPack: Pack | null;
  lastUpdated: string;
  isLive: boolean;
  updatedAgo: string;
}

async function fetchLive(): Promise<CourtyardData> {
  const res = await fetch("/api/pulls");
  if (!res.ok) throw new Error(`API ${res.status}`);
  const json = await res.json();

  // New API returns { packs, recentPulls, totalPacks, posEV, avgEV, bestPack, totalPulls, isLive }
  if (json.packs && Array.isArray(json.packs)) {
    const packs: Pack[] = json.packs;
    
    // Safely map the recent pulls using the new v5 fields
    const recentPulls: PullRecord[] = (json.recentPulls ?? []).map((r: any) => ({
      id:       r.id,
      buyer:    r.buyer ?? r.user ?? 'anon',
      packName: r.packName ?? packs.find(p => p.id === r.packId)?.name ?? '?',
      packId:   r.packId ?? '',
      fmv:      r.fmv ?? 0,
      delta:    (r.fmv ?? 0) - (r.packPrice ?? packs.find(p => p.id === r.packId)?.price ?? 50),
      image:    r.image ?? '',
      title:    r.title ?? '',
      grade:    r.grade ?? '',
      txTime:   r.txTime ?? new Date().toISOString(),
    }));

    if (!packs.length) throw new Error("No packs with data");

    return {
      packs, 
      recentPulls,
      // Use the smarter calculations directly from the v5 backend
      totalPulls: json.totalPulls ?? recentPulls.length,
      posEV: json.posEV ?? packs.filter(p => p.buybackEv >= 1).length,
      avgEV: json.avgEV ?? (packs.reduce((s, p) => s + p.evRatio, 0) / packs.length),
      bestPack: json.bestPack ?? packs.reduce((b, p) => p.signal.score > b.signal.score ? p : b, packs[0]),
      lastUpdated: new Date().toISOString(),
      isLive: json.isLive ?? true,
      updatedAgo: "just now",
    };
  }

  throw new Error("Unexpected API response shape");
}

export function useCourtyardData() {
  return useQuery<CourtyardData>({
    queryKey: ["packpulse-live"],
    queryFn: async () => {
      try { return await fetchLive(); }
      catch (e) {
        console.warn("Live API failed:", e);
        // Return safe empty state so the UI doesn't crash on a white screen
        return {
          packs: [], recentPulls: [], totalPulls: 0,
          posEV: 0, avgEV: 0, bestPack: null,
          lastUpdated: new Date().toISOString(),
          isLive: false, updatedAgo: "loading...",
        };
      }
    },
    staleTime: 28 * 1000,
    refetchInterval: 30 * 1000, // Matches your 30s cron perfectly
    refetchOnWindowFocus: true,
    retry: 1,
  });
}
