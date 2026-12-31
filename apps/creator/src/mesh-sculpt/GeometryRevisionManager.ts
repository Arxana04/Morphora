import type { DirtySubsystem } from './types';

export interface AsyncRevisionTicket {
  topology?: string;
  revision: number;
  jobToken: number;
  subsystem: string;
}

/**
 * Single authoritative revision tracker for editable character geometry.
 * Invalidates outdated measurements, BVH structures, clay/wireframe caches,
 * validation reports, and discards stale asynchronous fitting/analysis jobs.
 */
export class GeometryRevisionManager {
  constructor(readonly topology?: string) {}
  private revision = 1;
  private dirty = new Set<DirtySubsystem>();
  private jobCounters = new Map<string, number>();
  private activeJobTokens = new Map<string, number>();
  private completedRevisions = new Map<string, number>();

  getRevision(): number {
    return this.revision;
  }

  bump(subsystems?: DirtySubsystem[]): number {
    this.revision += 1;
    const targets: DirtySubsystem[] = subsystems ?? [
      'normals',
      'bvh',
      'clay',
      'wireframe',
      'measurements',
      'landmarks',
      'validation',
      'rig',
      'garments',
    ];
    for (const s of targets) this.dirty.add(s);
    return this.revision;
  }

  markDirty(subsystem: DirtySubsystem): void {
    this.dirty.add(subsystem);
  }

  isDirty(subsystem: DirtySubsystem): boolean {
    return this.dirty.has(subsystem);
  }

  clearDirty(subsystem: DirtySubsystem): void {
    this.dirty.delete(subsystem);
    this.completedRevisions.set(subsystem, this.revision);
  }

  getLastCompletedRevision(subsystem: string): number {
    return this.completedRevisions.get(subsystem) ?? 0;
  }

  beginAsyncJob(subsystem: string): AsyncRevisionTicket {
    const nextToken = (this.jobCounters.get(subsystem) ?? 0) + 1;
    this.jobCounters.set(subsystem, nextToken);
    this.activeJobTokens.set(subsystem, nextToken);
    return {
      topology: this.topology,
      revision: this.revision,
      jobToken: nextToken,
      subsystem,
    };
  }

  cancelAsyncJobs(subsystem?: string): void {
    if (subsystem) {
      const nextToken = (this.jobCounters.get(subsystem) ?? 0) + 1;
      this.jobCounters.set(subsystem, nextToken);
      this.activeJobTokens.set(subsystem, nextToken);
    } else {
      for (const key of this.jobCounters.keys()) {
        const nextToken = (this.jobCounters.get(key) ?? 0) + 1;
        this.jobCounters.set(key, nextToken);
        this.activeJobTokens.set(key, nextToken);
      }
    }
  }

  /**
   * Returns true only if the ticket matches both the latest job token AND
   * the current geometry revision, preventing stale async results from landing.
   */
  isTicketCurrent(ticket: AsyncRevisionTicket): boolean {
    return (
      ticket.topology === this.topology &&
      ticket.revision === this.revision &&
      this.activeJobTokens.get(ticket.subsystem) === ticket.jobToken
    );
  }

  reset(): void {
    this.revision = 1;
    this.dirty.clear();
    this.completedRevisions.clear();
    this.cancelAsyncJobs();
  }
}
