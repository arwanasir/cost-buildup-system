import en from './en.json';
import am from './am.json';

const placeholders = (text: unknown) =>
  (String(text).match(/{{\s*\w+\s*}}/g) ?? [])
    .map((p) => p.replace(/\s/g, ''))
    .sort()
    .join(',');

describe('Notification templates (SRS: English and Amharic)', () => {
  const enMap = en as Record<string, string>;
  const amMap = am as Record<string, string>;

  it('has an Amharic template for every English template and vice versa', () => {
    expect(Object.keys(amMap).sort()).toEqual(Object.keys(enMap).sort());
  });

  it('keeps the same placeholders and is actually translated', () => {
    for (const key of Object.keys(enMap)) {
      expect(placeholders(amMap[key])).toBe(placeholders(enMap[key]));
      expect(amMap[key]).not.toBe(enMap[key]);
    }
  });
});
