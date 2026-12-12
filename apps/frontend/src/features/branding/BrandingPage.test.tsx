import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { BrandingPage } from './BrandingPage';

const API_URL = 'http://localhost:3000/api/v1';

const open = (level: string) => {
  server.use(
    http.get(`${API_URL}/branding`, () =>
      HttpResponse.json({
        productName: 'Cost Buildup',
        name: 'Acme',
        logoUrl: null,
        primaryColor: null,
        level,
      }),
    ),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BrandingPage />
    </QueryClientProvider>,
  );
};

describe('BrandingPage', () => {
  it('locks logo and colour on the starter plan', async () => {
    open('none');
    expect(await screen.findByLabelText('Logo file')).toBeDisabled();
    expect(screen.getByLabelText('Main colour')).toBeDisabled();
    expect(screen.getByDisplayValue('Acme')).toBeEnabled();
  });

  it('unlocks the logo but not the colour on business', async () => {
    open('logo');
    expect(await screen.findByLabelText('Logo file')).toBeEnabled();
    expect(screen.getByLabelText('Main colour')).toBeDisabled();
  });
});
