import { useEffect } from 'react';
import { useBranding } from './api';
import { applyPrimaryColor } from './palette';

/** Dresses the app with the company's colour and name once branding loads. */
export function BrandingApplier() {
  const { data } = useBranding();
  useEffect(() => {
    applyPrimaryColor(data?.primaryColor);
    if (data?.name) document.title = `${data.name} — ${data.productName}`;
    return () => applyPrimaryColor(null);
  }, [data?.primaryColor, data?.name, data?.productName]);
  return null;
}
