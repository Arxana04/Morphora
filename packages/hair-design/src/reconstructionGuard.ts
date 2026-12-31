import type { ReferenceViewName } from './reconstruct.js';
import { yawDegrees } from './hairProjection.js';

type ViewScore = {view:ReferenceViewName; after:number};

/** A failed proxy is actionable. A passing proxy still needs the assembled
 * character, independently identified landmarks and visual review. */
export function reconstructionGuard(scores:readonly ViewScore[]) {
  const required=Object.keys(yawDegrees) as ReferenceViewName[];
  const missing=required.filter(name=>!scores.some(s=>s.view===name));
  const failed=scores.filter(s=>!Number.isFinite(s.after)||s.after<0.90||s.after>1).map(s=>s.view);
  return {
    status:failed.length?'failed' as const:'unverified' as const,
    failed,missing,threshold:0.90,
    pending:['landmarks','hair groups','assembled geometry','motion','visual review'],
  };
}
