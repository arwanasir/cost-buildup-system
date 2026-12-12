import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { ActivatePage } from './ActivatePage';

const API_URL = 'http://localhost:3000/api/v1';

const open = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <ActivatePage />
    </MemoryRouter>,
  );

describe('ActivatePage', () => {
  it('explains a link with no token', () => {
    open('/activate');
    expect(screen.getByRole('alert')).toHaveTextContent(/incomplete/i);
  });

  it('uses reset wording in reset mode', () => {
    render(
      <MemoryRouter initialEntries={['/reset-password?token=abc']}>
        <ActivatePage mode="reset" />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole('heading', { name: /choose a new password/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /save password/i }),
    ).toBeInTheDocument();
  });

  it('checks the two passwords match', async () => {
    open('/activate?token=abc');
    fireEvent.change(screen.getByLabelText(/^new password/i), {
      target: { value: 'longenough1' },
    });
    fireEvent.change(screen.getByLabelText(/confirm password/i), {
      target: { value: 'different1' },
    });
    fireEvent.click(screen.getByRole('button', { name: /activate/i }));
    expect(
      await screen.findByText('The two passwords do not match'),
    ).toBeInTheDocument();
  });

  it('sets the password and points to sign in', async () => {
    let body: any;
    server.use(
      http.post(`${API_URL}/auth/reset-password`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ message: 'ok' });
      }),
    );
    open('/activate?token=abc');
    fireEvent.change(screen.getByLabelText(/^new password/i), {
      target: { value: 'longenough1' },
    });
    fireEvent.change(screen.getByLabelText(/confirm password/i), {
      target: { value: 'longenough1' },
    });
    fireEvent.click(screen.getByRole('button', { name: /activate/i }));
    expect(
      await screen.findByText(/your password is set/i),
    ).toBeInTheDocument();
    expect(body).toEqual({ token: 'abc', newPassword: 'longenough1' });
    expect(
      screen.getByRole('link', { name: /go to sign in/i }),
    ).toBeInTheDocument();
  });

  it('shows an expired-link message', async () => {
    server.use(
      http.post(`${API_URL}/auth/reset-password`, () =>
        HttpResponse.json({ message: 'Invalid' }, { status: 401 }),
      ),
    );
    open('/activate?token=old');
    fireEvent.change(screen.getByLabelText(/^new password/i), {
      target: { value: 'longenough1' },
    });
    fireEvent.change(screen.getByLabelText(/confirm password/i), {
      target: { value: 'longenough1' },
    });
    fireEvent.click(screen.getByRole('button', { name: /activate/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/expired/i);
  });
});
