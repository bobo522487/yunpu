import { describe, expect, it } from 'vitest';
import {
  collectBiographyHighlightNames,
  partitionChildrenRefsBySex,
  tokenizeBiographyWithBoldNames,
} from './bookBiographyHighlight';

describe('bookBiographyHighlight (ADR-0119)', () => {
  it('bolds spouse and children names inside biography prose', () => {
    const names = collectBiographyHighlightNames({
      fatherName: '世松',
      spouses: [{ surname: '王', displayName: '王氏' }],
      childrenNames: ['兴恕', '兴明', '兴国', '兴兰'],
    });
    const text = '配王氏，生三子：兴恕、兴明、兴国；一女：兴兰。';
    const spans = tokenizeBiographyWithBoldNames(text, names);

    const boldTexts = spans.filter((s) => s.bold).map((s) => s.text);
    expect(boldTexts).toEqual(['王氏', '兴恕', '兴明', '兴国', '兴兰']);
    expect(spans.map((s) => s.text).join('')).toBe(text);
  });

  it('avoids false-positive bolding for single-character names inside ordinary words', () => {
    const text = '生于民国三年，配李氏，生一子：明，居明德堂。';
    const spans = tokenizeBiographyWithBoldNames(text, ['明', '生', '李氏']);

    const boldTexts = spans.filter((s) => s.bold).map((s) => s.text);
    expect(boldTexts).toEqual(['李氏', '明']);
  });

  it('partitions children refs into sons and daughters', () => {
    const { sons, daughters } = partitionChildrenRefsBySex([
      { name: '兴恕', sex: 'male' },
      { name: '兴明', sex: 'male' },
      { name: '兴国', sex: 'male' },
      { name: '兴兰', sex: 'female' },
    ]);
    expect(sons.map((s) => s.name)).toEqual(['兴恕', '兴明', '兴国']);
    expect(daughters.map((d) => d.name)).toEqual(['兴兰']);
  });
});
