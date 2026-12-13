export type RaceWorkloadId = "lru-10k" | "dijkstra-5k" | "json-stream";

export type RuntimeLane = {
  id: string;
  runtime: string;
  version: string;
  targetMs: number;
  memoryMb: number;
  isolation: string;
  tests: string;
};

export type RaceWorkload = {
  id: RaceWorkloadId;
  label: string;
  spec: string;
  faultLaneId: string;
  lanes: RuntimeLane[];
};

export type LaneSnapshot = {
  id: string;
  progress: number;
  elapsedMs: number;
  status: "IDLE" | "RUNNING" | "PASS" | "OOM_ISOLATED";
};

export const RACE_WORKLOADS: RaceWorkload[] = [
  {
    id: "lru-10k",
    label: "LRU Cache · 10k ops",
    spec: "10,000 mixed get/put operations · 128 MB cgroup cap · seccomp-bpf",
    faultLaneId: "python",
    lanes: [
      { id: "rust", runtime: "RUST", version: "1.82", targetMs: 6.4, memoryMb: 4.2, isolation: "NSJAIL", tests: "20 / 20" },
      { id: "cpp", runtime: "C++", version: "20", targetMs: 7.1, memoryMb: 3.8, isolation: "NSJAIL", tests: "20 / 20" },
      { id: "go", runtime: "GO", version: "1.23", targetMs: 11.8, memoryMb: 12.4, isolation: "NSJAIL", tests: "20 / 20" },
      { id: "node", runtime: "NODE.JS", version: "22", targetMs: 16.5, memoryMb: 28.6, isolation: "NSJAIL", tests: "20 / 20" },
      { id: "java", runtime: "JAVA", version: "21", targetMs: 24.2, memoryMb: 44.1, isolation: "NSJAIL", tests: "20 / 20" },
      { id: "python", runtime: "PYTHON", version: "3.12", targetMs: 31.6, memoryMb: 19.3, isolation: "NSJAIL", tests: "20 / 20" },
    ],
  },
  {
    id: "dijkstra-5k",
    label: "Dijkstra Graph · 5k nodes",
    spec: "5,000 weighted edges · priority queue · hidden cycle & disconnect fixtures",
    faultLaneId: "node",
    lanes: [
      { id: "rust", runtime: "RUST", version: "1.82", targetMs: 9.2, memoryMb: 6.1, isolation: "NSJAIL", tests: "16 / 16" },
      { id: "cpp", runtime: "C++", version: "20", targetMs: 9.8, memoryMb: 5.4, isolation: "NSJAIL", tests: "16 / 16" },
      { id: "go", runtime: "GO", version: "1.23", targetMs: 15.4, memoryMb: 14.9, isolation: "NSJAIL", tests: "16 / 16" },
      { id: "node", runtime: "NODE.JS", version: "22", targetMs: 23.1, memoryMb: 34.2, isolation: "NSJAIL", tests: "16 / 16" },
      { id: "java", runtime: "JAVA", version: "21", targetMs: 26.8, memoryMb: 48.0, isolation: "NSJAIL", tests: "16 / 16" },
      { id: "python", runtime: "PYTHON", version: "3.12", targetMs: 38.4, memoryMb: 24.5, isolation: "NSJAIL", tests: "16 / 16" },
    ],
  },
  {
    id: "json-stream",
    label: "Log Stream Parser · 50k lines",
    spec: "50,000 NDJSON frames · malformed escape recovery · zero network access",
    faultLaneId: "java",
    lanes: [
      { id: "rust", runtime: "RUST", version: "1.82", targetMs: 12.1, memoryMb: 8.4, isolation: "NSJAIL", tests: "24 / 24" },
      { id: "cpp", runtime: "C++", version: "20", targetMs: 13.5, memoryMb: 7.9, isolation: "NSJAIL", tests: "24 / 24" },
      { id: "go", runtime: "GO", version: "1.23", targetMs: 18.9, memoryMb: 16.2, isolation: "NSJAIL", tests: "24 / 24" },
      { id: "node", runtime: "NODE.JS", version: "22", targetMs: 21.4, memoryMb: 31.0, isolation: "NSJAIL", tests: "24 / 24" },
      { id: "java", runtime: "JAVA", version: "21", targetMs: 29.7, memoryMb: 52.3, isolation: "NSJAIL", tests: "24 / 24" },
      { id: "python", runtime: "PYTHON", version: "3.12", targetMs: 35.9, memoryMb: 21.8, isolation: "NSJAIL", tests: "24 / 24" },
    ],
  },
];

/**
 * Computes deterministic race progress for each isolated runtime lane given
 * normalized wall-clock elapsed time (0..1800ms visual race span).
 */
export function computeRaceSnapshots(
  workload: RaceWorkload,
  visualElapsedMs: number,
  injectFault: boolean,
  visualTotalMs = 1750,
): LaneSnapshot[] {
  const safeElapsed = Math.max(0, Number.isFinite(visualElapsedMs) ? visualElapsedMs : 0);
  const maxTarget = Math.max(...workload.lanes.map((l) => l.targetMs), 1);

  return workload.lanes.map((lane) => {
    const laneVisualDuration = Math.max(360, (lane.targetMs / maxTarget) * visualTotalMs);
    const rawProgress = Math.min(1, safeElapsed / laneVisualDuration);

    if (injectFault && lane.id === workload.faultLaneId) {
      const faultPoint = 0.62;
      if (rawProgress >= faultPoint) {
        return {
          id: lane.id,
          progress: faultPoint,
          elapsedMs: Number((lane.targetMs * faultPoint).toFixed(1)),
          status: "OOM_ISOLATED",
        };
      }
      return {
        id: lane.id,
        progress: Number(rawProgress.toFixed(3)),
        elapsedMs: Number((lane.targetMs * rawProgress).toFixed(1)),
        status: rawProgress > 0 ? "RUNNING" : "IDLE",
      };
    }

    if (rawProgress >= 1) {
      return {
        id: lane.id,
        progress: 1,
        elapsedMs: lane.targetMs,
        status: "PASS",
      };
    }

    const eased = 1 - Math.pow(1 - rawProgress, 2.2);
    return {
      id: lane.id,
      progress: Number(eased.toFixed(3)),
      elapsedMs: Number((lane.targetMs * eased).toFixed(1)),
      status: rawProgress > 0 ? "RUNNING" : "IDLE",
    };
  });
}
