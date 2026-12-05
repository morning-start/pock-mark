import type { SyncOutcome, SyncState } from './sync';

/** Messages the manager/popup use to drive sync; the worker owns the state. */
export type SyncRequest =
  | { type: 'sync:test' }
  | { type: 'sync:run' };

export interface SyncConfig {
  url: string;
  username?: string;
  password?: string;
}

export interface SyncTestReply {
  reachable: boolean;
}

export interface SyncRunReply {
  outcome: SyncOutcome;
  state: SyncState;
}

export type SyncRequestType = SyncRequest['type'];
