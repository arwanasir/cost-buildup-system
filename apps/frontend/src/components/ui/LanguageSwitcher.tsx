import { LocalizedText } from '@/components/ui/LocalizedText';
import { useTranslation } from 'react-i18next';
import { useCallback } from 'react';
import { api } from '@/lib/api-client';

export function LanguageSwitcher() {
  const { i18n } = useTranslation();
  const selectedLanguage = i18n.resolvedLanguage?.startsWith('am')
    ? 'am'
    : 'en';

  const handleLanguageChange = useCallback(
    async (event: React.ChangeEvent<HTMLSelectElement>) => {
      const newLang = event.target.value;

      await i18n.changeLanguage(newLang);

      try {
        await api.patch('/users/me/language', { language: newLang });
      } catch (error) {
        console.error('Failed to persist language preference', error);
      }
    },
    [i18n],
  );

  return (
    <select
      value={selectedLanguage}
      onChange={handleLanguageChange}
      aria-label="Language"
      className="h-9 max-w-[104px] cursor-pointer rounded-lg border px-2 text-xs font-semibold outline-none transition sm:max-w-none sm:px-2.5 sm:text-sm"
      style={{
        backgroundColor: 'var(--app-surface)',
        borderColor: 'var(--app-line)',
        color: 'var(--app-ink2)',
      }}
    >
      <option value="en">
        <LocalizedText text={'English'} />
      </option>
      <option value="am">አማርኛ</option>
    </select>
  );
}
