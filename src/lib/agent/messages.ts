import type { Preview } from './preview';

export interface AgentRequest {
  type: 'agent:suggest';
  /** How many bookmarks to send; capped by MAX_BOOKMARKS_PER_REQUEST. */
  limit?: number;
}

export interface AgentSuggestionReply {
  preview: Preview;
  rejected: { id: string; reason: string }[];
  sent: number;
  total: number;
}

export interface AgentConfigShape {
  baseUrl: string;
  apiKey: string;
  model: string;
}
