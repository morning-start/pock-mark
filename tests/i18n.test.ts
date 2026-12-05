import { describe, expect, it } from 'vitest';
import {
  DICTIONARIES,
  MissingMessageError,
  en,
  isLocale,
  resolveLocale,
  translate,
  zhCN,
  type MessageKey,
} from '../src/lib/i18n/messages';

const zhKeys = Object.keys(zhCN) as MessageKey[];

describe('dictionaries', () => {
  it('cover exactly the same keys', () => {
    expect(Object.keys(en).sort()).toEqual([...zhKeys].sort());
  });

  it('have no empty strings', () => {
    for (const [locale, table] of Object.entries(DICTIONARIES)) {
      for (const key of Object.keys(table) as MessageKey[]) {
        expect(table[key].trim(), `${locale}:${key}`).not.toBe('');
      }
    }
  });

  it('keep every placeholder in both languages', () => {
    const placeholders = (value: string) => [...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const key of zhKeys) {
      expect(placeholders(en[key]), key).toEqual(placeholders(zhCN[key]));
    }
  });
});

describe('translate', () => {
  it('substitutes parameters', () => {
    expect(translate('zh-CN', 'manager.count', { count: 3 })).toBe('3 个书签');
    expect(translate('en', 'manager.count', { count: 3 })).toBe('3 bookmarks');
  });

  it('leaves an unknown marker visible instead of dropping it', () => {
    expect(translate('en', 'manager.count', {})).toBe('{count} bookmarks');
  });

  it('handles several parameters at once', () => {
    const text = translate('en', 'import.done', { bookmarks: 2, folders: 1, skipped: 3 });
    expect(text).toContain('2 bookmarks');
    expect(text).toContain('1 folders');
    expect(text).toContain('3');
  });

  it('throws a typed error for a key that does not exist', () => {
    expect(() => translate('en', 'nope.nope' as MessageKey)).toThrow(MissingMessageError);
  });
});

describe('resolveLocale', () => {
  it('keeps Chinese for zh variants', () => {
    expect(resolveLocale('zh-CN')).toBe('zh-CN');
    expect(resolveLocale('zh-TW')).toBe('zh-CN');
  });

  it('falls back to English for everything else', () => {
    expect(resolveLocale('en-US')).toBe('en');
    expect(resolveLocale('de')).toBe('en');
    expect(resolveLocale(undefined)).toBe('zh-CN');
  });

  it('recognises only the locales we ship', () => {
    expect(isLocale('en')).toBe(true);
    expect(isLocale('fr')).toBe(false);
  });
});
