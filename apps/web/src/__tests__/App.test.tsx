import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';

describe('Commission Quote App UI', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks invalid inputs (including >2 decimal places) with inline errors and does not call API', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const user = userEvent.setup();
    render(<App />);

    const amountInput = screen.getByLabelText(/loan amount/i);
    const termInput = screen.getByLabelText(/loan term/i);

    await user.clear(amountInput);
    await user.type(amountInput, '1000.005');
    await user.clear(termInput);
    await user.type(termInput, '12.5');
    await user.click(screen.getByRole('button', { name: /generate quote/i }));

    expect(await screen.findByText(/at most 2 decimal places/i)).toBeInTheDocument();
    expect(screen.getByText(/whole number of months/i)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('shows loading state while requesting and renders formatted quote on success', async () => {
    let resolveResponse!: (value: Response) => void;
    const pendingPromise = new Promise<Response>((resolve) => {
      resolveResponse = resolve;
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockReturnValue(pendingPromise);
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /generate quote/i }));

    const submitButton = screen.getByRole('button', { name: /generating quote/i });
    expect(submitButton).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent(/requesting quote/i);

    resolveResponse(
      new Response(
        JSON.stringify({
          quoteId: 'qt_ui-999',
          commissionRate: 0.0275,
          totalCommission: 6875,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    expect(await screen.findByText('qt_ui-999')).toBeInTheDocument();
    expect(screen.getByText('$6,875.00')).toBeInTheDocument();
    expect(screen.getByText('2.75%')).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith('/api/quotes', expect.objectContaining({ method: 'POST' }));
  });

  it('shows error banner with Reference ID on failure, preserves inputs, and retries cleanly', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: 'VENDOR_UNAVAILABLE',
            message: 'The commission quote service is temporarily unavailable. Please try again.',
            requestId: 'req-trace-42',
          }),
          {
            status: 502,
            headers: {
              'content-type': 'application/json',
              'x-request-id': 'req-trace-42',
            },
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            quoteId: 'qt_retry-ok',
            commissionRate: 0.0275,
            totalCommission: 6875,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );

    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /generate quote/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/temporarily unavailable/i);
    expect(screen.getByText('req-trace-42')).toBeInTheDocument();
    // Form input preserved
    expect(screen.getByLabelText(/loan amount/i)).toHaveValue('250000');

    await user.click(screen.getByRole('button', { name: /try again/i }));

    await waitFor(() => {
      expect(screen.getByText('qt_retry-ok')).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
