import { parentPort, workerData } from 'node:worker_threads';
import { type Atlas, type MapSpec, type SupplyParams, computeNetwork, makeAtlas } from '@hexhold/shared';
import { DiskEarth } from '../earth/earth';
import type { NetworkJob } from './world';

export interface WorkerRequest {
  id: number;
  mapKey: string;
  map: MapSpec;
  params: SupplyParams;
  job: NetworkJob;
}

const earth = new DiskEarth((workerData as { directory: string }).directory);
const atlases = new Map<string, Atlas>();

parentPort?.on('message', ({ id, mapKey, map, params, job }: WorkerRequest) => {
  try {
    let atlas = atlases.get(mapKey);
    if (!atlas) {
      if (atlases.size >= 32) atlases.clear();
      atlases.set(mapKey, (atlas = makeAtlas(earth, map)));
    }
    const network = computeNetwork({
      atlas,
      cells: new Set(job.cells),
      capitals: job.capitals,
      depots: new Set(job.depots),
      params,
    });
    parentPort?.postMessage({ id, network });
  } catch (error) {
    parentPort?.postMessage({ id, error: (error as Error).message });
  }
});
