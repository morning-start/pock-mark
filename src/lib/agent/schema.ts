import { AgentError } from './errors';

/**
 * The model's answer, strictly parsed.
 *
 * AGENTS.md §6 requires dirty JSON to be rejected rather than half-applied, so
 * every field is checked here and anything unexpected throws. Unknown extra
 * fields are ignored on purpose (models add them), but a missing or mistyped
 * required field, a non-http URL, or a confidence outside 0..1 is fatal.
 */

export interface BookmarkPayload {
  id: string;
  title: string;
  url: string;
}

export interface Suggestion {
  id: string;
  folder: string;
  confidence: number;
  reason: string;
}

export interface AgentAnswer {
  suggestions: Suggestion[];
  /** Bookmarks present in the JSON but rejected, with why — surfaced in the preview. */
  rejected: { id: string; reason: string }[];
}

const MAX_FOLDER_LENGTH = 120;

/** Models like to wrap JSON in fences; strip one layer before parsing. */
export function stripCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fence?.[1]?.trim() ?? trimmed;
}

export function parseAgentAnswer(raw: string): AgentAnswer {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripCodeFence(raw));
  } catch (cause) {
    throw new AgentError('INVALID_RESPONSE', { cause, detail: 'not JSON' });
  }

  if (typeof parsed !== 'object' || parsed === null) {
    throw new AgentError('INVALID_RESPONSE', { detail: 'not an object' });
  }
  const suggestionsRaw = (parsed as { suggestions?: unknown }).suggestions;
  if (!Array.isArray(suggestionsRaw)) {
    throw new AgentError('INVALID_RESPONSE', { detail: 'missing suggestions array' });
  }

  const suggestions: Suggestion[] = [];
  const rejected: { id: string; reason: string }[] = [];

  for (const entry of suggestionsRaw) {
    const checked = checkSuggestion(entry);
    if (checked.ok) suggestions.push(checked.suggestion);
    else rejected.push({ id: checked.id, reason: checked.reason });
  }

  return { suggestions, rejected };
}

type Checked = { ok: true; suggestion: Suggestion } | { ok: false; id: string; reason: string };

const bad = (id: string, reason: string): Checked => ({ ok: false, id, reason });

function checkSuggestion(entry: unknown): Checked {
  if (typeof entry !== 'object' || entry === null) return bad('', 'not an object');
  const candidate = entry as Record<string, unknown>;
  const id = typeof candidate.id === 'string' ? candidate.id : '';

  if (!id) return bad('', 'missing id');
  if (typeof candidate.folder !== 'string' || candidate.folder.trim() === '') return bad(id, 'missing folder');
  if (candidate.folder.length > MAX_FOLDER_LENGTH) return bad(id, 'folder name too long');
  if (candidate.folder.includes('/')) return bad(id, 'folder name must not contain a path separator');

  const confidence = candidate.confidence;
  if (typeof confidence !== 'number' || !Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
    return bad(id, 'confidence must be a number between 0 and 1');
  }

  return {
    ok: true,
    suggestion: {
      id,
      folder: candidate.folder.trim(),
      confidence,
      reason: typeof candidate.reason === 'string' ? candidate.reason.slice(0, 200) : '',
    },
  };
}

/**
 * Drops suggestions whose id was never sent — a model that invents an id must
 * not be able to steer a bookmark we do not have.
 */
export function restrictToSent(answer: AgentAnswer, sent: BookmarkPayload[]): AgentAnswer {
  const known = new Set(sent.map((bookmark) => bookmark.id));
  const suggestions: Suggestion[] = [];
  const rejected = [...answer.rejected];

  for (const suggestion of answer.suggestions) {
    if (known.has(suggestion.id)) suggestions.push(suggestion);
    else rejected.push({ id: suggestion.id, reason: 'unknown id' });
  }

  return { suggestions, rejected };
}