import styles from './App.module.css';
import { ErrorBanner } from './components/ErrorBanner';
import { QuoteForm } from './components/QuoteForm';
import { QuoteResult } from './components/QuoteResult';
import { useCommissionQuote } from './hooks/useCommissionQuote';

export function App() {
  const { state, submitQuote, retry } = useCommissionQuote();
  const isLoading = state.status === 'loading';

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>Lending Platform</p>
        <h1 className={styles.title}>Commission Quote Generator</h1>
        <p className={styles.subtitle}>
          Enter loan application details to request an up-to-date commission quote.
        </p>
      </header>

      <main className={styles.grid}>
        <section className={styles.card} aria-labelledby="loan-details-heading">
          <h2 id="loan-details-heading" className={styles.sectionTitle}>
            Loan Application Details
          </h2>
          <QuoteForm
            isLoading={isLoading}
            serverFieldErrors={state.status === 'error' ? state.fieldErrors : undefined}
            onSubmit={submitQuote}
          />
        </section>

        <section className={styles.card} aria-labelledby="quote-output-heading">
          <h2 id="quote-output-heading" className={styles.sectionTitle}>
            Commission Quote
          </h2>

          {state.status === 'idle' && (
            <div className={styles.emptyState}>
              <p className={styles.emptyTitle}>No quote generated yet</p>
              <p className={styles.emptyText}>
                Complete the loan details and click <strong>Generate Quote</strong> to calculate the
                commission rate and total payout.
              </p>
            </div>
          )}

          {state.status === 'loading' && (
            <div className={styles.loadingState} role="status" aria-live="polite">
              <span className={styles.spinnerLarge} aria-hidden="true" />
              <p className={styles.loadingText}>Requesting quote from commission service...</p>
            </div>
          )}

          {state.status === 'success' && (
            <QuoteResult request={state.request} quote={state.quote} />
          )}

          {state.status === 'error' && (
            <ErrorBanner
              message={state.message}
              requestId={state.requestId}
              onRetry={retry}
            />
          )}
        </section>
      </main>
    </div>
  );
}
export default App;
