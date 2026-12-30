/**
 * Single source of truth for the PrintDrop job status state machine.
 * Enforced identically in TypeScript (web API, dashboard, print agent)
 * and in Postgres via BEFORE UPDATE trigger on public.print_jobs.
 *
 * Allowed lifecycle:
 *   new -> approved -> printing -> done
 *   new -> rejected
 *   approved / printing -> failed (with error_message), owner Retry -> approved
 *   approved / printing / failed -> done (owner manual completion at counter)
 */

export const JOB_STATUSES = [
  "new",
  "approved",
  "printing",
  "done",
  "rejected",
  "failed",
] as const;

export type JobStatus = (typeof JOB_STATUSES)[number];

export type JobActor = "customer" | "owner" | "agent" | "system";

export const ALLOWED_TRANSITIONS: Readonly<
  Record<JobStatus, ReadonlyArray<{ to: JobStatus; actors: ReadonlyArray<JobActor> }>>
> = {
  new: [
    { to: "approved", actors: ["owner"] },
    { to: "rejected", actors: ["owner"] },
  ],
  approved: [
    { to: "printing", actors: ["agent"] },
    { to: "failed", actors: ["agent"] },
    { to: "done", actors: ["owner"] },
  ],
  printing: [
    { to: "done", actors: ["agent", "owner"] },
    { to: "failed", actors: ["agent"] },
  ],
  failed: [
    { to: "approved", actors: ["owner"] },
    { to: "done", actors: ["owner"] },
  ],
  done: [],
  rejected: [],
};

export const TERMINAL_STATUSES: ReadonlyArray<JobStatus> = ["done", "rejected"];

export const FILE_DELETE_STATUSES: ReadonlyArray<JobStatus> = ["done", "rejected"];

export function isJobStatus(value: string): value is JobStatus {
  return (JOB_STATUSES as ReadonlyArray<string>).includes(value);
}

export function isTerminalStatus(status: JobStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

export function shouldDeleteFileOnStatus(status: JobStatus): boolean {
  return FILE_DELETE_STATUSES.includes(status);
}

export function canTransition(
  from: JobStatus,
  to: JobStatus,
  actor: JobActor
): boolean {
  const rules = ALLOWED_TRANSITIONS[from];
  return rules.some((rule) => rule.to === to && rule.actors.includes(actor));
}

export class InvalidStatusTransitionError extends Error {
  readonly code = "INVALID_STATUS_TRANSITION";
  readonly from: JobStatus;
  readonly to: JobStatus;
  readonly actor: JobActor;

  constructor(from: JobStatus, to: JobStatus, actor: JobActor) {
    super(`Transition from "${from}" to "${to}" is not allowed for actor "${actor}".`);
    this.name = "InvalidStatusTransitionError";
    this.from = from;
    this.to = to;
    this.actor = actor;
  }
}

export function assertTransition(
  from: JobStatus,
  to: JobStatus,
  actor: JobActor
): void {
  if (!canTransition(from, to, actor)) {
    throw new InvalidStatusTransitionError(from, to, actor);
  }
}

export type CustomerStage = "received" | "printing" | "ready" | "rejected" | "failed";

/** Maps internal 6-status lifecycle into the simplified customer-facing progress view. */
export function getCustomerStage(status: JobStatus): CustomerStage {
  switch (status) {
    case "new":
    case "approved":
      return "received";
    case "printing":
      return "printing";
    case "done":
      return "ready";
    case "rejected":
      return "rejected";
    case "failed":
      return "failed";
  }
}

export const INITIAL_JOB_STATUS: JobStatus = "new";
