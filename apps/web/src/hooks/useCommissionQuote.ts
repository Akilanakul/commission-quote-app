import type { FieldError, LendingQuoteRequest, QuoteResponse } from '@commission-quote/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { QuoteApiError, requestCommissionQuote } from '../api/quotesApi';

export type QuoteState =
  | { status: 'idle' }
  | { status: 'loading'; request: LendingQuoteRequest }
  | { status: 'success'; request: LendingQuoteRequest; quote: QuoteResponse }
  | {
      status: 'error';
      request: LendingQuoteRequest;
      message: string;
      requestId?: string;
      fieldErrors?: FieldError[];
    };

export function useCommissionQuote() {
  const [state, setState] = useState<QuoteState>({ status: 'idle' });
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastRequestRef = useRef<LendingQuoteRequest | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const submitQuote = useCallback(async (request: LendingQuoteRequest) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    lastRequestRef.current = request;

    setState({ status: 'loading', request });

    try {
      const quote = await requestCommissionQuote(request, controller.signal);
      if (controller.signal.aborted) return;
      setState({ status: 'success', request, quote });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return;
      }

      if (error instanceof QuoteApiError) {
        setState({
          status: 'error',
          request,
          message: error.message,
          requestId: error.requestId,
          fieldErrors: error.details,
        });
        return;
      }

      setState({
        status: 'error',
        request,
        message: 'An unexpected error occurred. Please try again.',
      });
    }
  }, []);

  const retry = useCallback(() => {
    if (lastRequestRef.current) {
      void submitQuote(lastRequestRef.current);
    }
  }, [submitQuote]);

  const reset = useCallback(() => {
    abortControllerRef.current?.abort();
    lastRequestRef.current = null;
    setState({ status: 'idle' });
  }, []);

  return { state, submitQuote, retry, reset };
}
