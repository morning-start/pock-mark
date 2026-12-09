import type { Change } from '../bookmarks/types';
import type { SyncOutcome, SyncState } from './sync';
import type { SyncSettings } from './settings';

/** Messages the settings page uses; the worker owns config, alarms and state. */
export type SyncRequest =
  | { type: 'sync:test' }
  | { type: 'sync:run' }
  | { type: 'sync:configure'; settings: SyncSettings }
  | { type: 'sync:resolve'; choice: 'local' | 'remote' }
  | { type: 'sync:resolveSelected'; changes: Change[] };

export interface SyncTestReply {
  reachable: boolean;
}

export interface SyncRunReply {
  outcome: SyncOutcome;
  state: SyncState;
}

export interface SyncConfigureReply {
  url: string;
  intervalMinutes: number;
}

export type SyncRequestType = SyncRequest['type'];