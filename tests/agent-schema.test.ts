import { describe, expect, it } from 'vitest';
import { AgentError } from '../src/lib/agent/errors';
import { parseAgentAnswer, restrictToSent, stripCodeFence } from '../src/lib/agent/schema';

const good = JSON.stringify({
  suggestions: [
    { id: 'a', folder: 'Dev', confidence: 0.9, reason: 'dev site' },
    { id: 'b', folder: 'Reading', confidence: 0.4 },
  ],
});

describe('stripCodeFence', () => {
  it('unwraps a json fence', () => {
    expect(stripCodeFence('```json\n{"a":1}\n```')).toBe('{"a":1}');
  });

  it('leaves bare json alone', () => {
    expect(stripCodeFence('{"a":1}')).toBe('{"a":1}');
  });
});

describe('parseAgentAnswer', () => {
  it('accepts a well-formed answer', () => {
    const answer = parseAgentAnswer(good);
    expect(answer.suggestions).toHaveLength(2);
    expect(answer.suggestions[0]).toMatchObject({ id: 'a', folder: 'Dev', confidence: 0.9 });
    expect(answer.suggestions[1]?.reason).toBe('');
  });

  it('accepts an answer wrapped in a fence', () => {
    expect(parseAgentAnswer(`\`\`\`json\n${good}\n\`\`\``).suggestions).toHaveLength(2);
  });

  it('rejects non-JSON', () => {
    expect(() => parseAgentAnswer('Sure! Here are your bookmarks:')).toThrow(AgentError);
  });

  it('rejects a missing suggestions array', () => {
    expect(() => parseAgentAnswer('{"items":[]}')).toThrow(/INVALID_RESPONSE/);
  });

  it('rejects a suggestion without a folder', () => {
    const answer = parseAgentAnswer('{"suggestions":[{"id":"a","confidence":0.5}]}');
    expect(answer.suggestions).toHaveLength(0);
    expect(answer.rejected[0]).toMatchObject({ id: 'a', reason: 'missing folder' });
  });

  it('rejects a confidence outside 0..1', () => {
    for (const confidence of [-0.1, 1.1, 'high', null]) {
      const answer = parseAgentAnswer(JSON.stringify({ suggestions: [{ id: 'a', folder: 'Dev', confidence }] }));
      expect(answer.suggestions, String(confidence)).toHaveLength(0);
    }
  });

  it('rejects a folder name containing a path separator', () => {
    const answer = parseAgentAnswer('{"suggestions":[{"id":"a","folder":"Dev/Nested","confidence":0.5}]}');
    expect(answer.rejected[0]?.reason).toContain('path separator');
  });

  it('ignores unknown extra fields but keeps the valid ones', () => {
    const answer = parseAgentAnswer(
      '{"suggestions":[{"id":"a","folder":"Dev","confidence":0.5,"extra":{"x":1}}],"note":"hi"}',
    );
    expect(answer.suggestions).toHaveLength(1);
  });

  it('rejects entries that are not objects', () => {
    expect(parseAgentAnswer('{"suggestions":["Dev"]}').rejected[0]?.reason).toBe('not an object');
  });
});

describe('restrictToSent', () => {
  it('drops suggestions for ids that were never sent', () => {
    const answer = parseAgentAnswer(good);
    const restricted = restrictToSent(answer, [{ id: 'a', title: 'A', url: 'https://a.test' }]);
    expect(restricted.suggestions.map((s) => s.id)).toEqual(['a']);
    expect(restricted.rejected.some((r) => r.reason === 'unknown id')).toBe(true);
  });
});
