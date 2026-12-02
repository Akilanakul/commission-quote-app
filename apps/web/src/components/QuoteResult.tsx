import type { LendingQuoteRequest, QuoteResponse } from '@commission-quote/shared';
import styles from '../App.module.css';

interface QuoteResultProps {
  request: LendingQuoteRequest;
  quote: QuoteResponse;
}

const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const percentFormatter = new Intl.NumberFormat('en-US', {
  style: 'percent',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function QuoteResult({ request, quote }: QuoteResultProps) {
  return (
    <section className={styles.resultCard} aria-label="Commission quote result">
      <div className={styles.resultHeader}>
        <span className={styles.statusBadge}>Quote Ready</span>
        <span className={styles.quoteId} title="Quote ID">
          {quote.quoteId}
        </span>
      </div>

      <div className={styles.metricsGrid}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Total Commission</span>
          <strong className={styles.metricPrimary}>
            {currencyFormatter.format(quote.totalCommission)}
          </strong>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Commission Rate</span>
          <strong className={styles.metricSecondary}>
            {percentFormatter.format(quote.commissionRate)}
          </strong>
        </div>
      </div>

      <dl className={styles.summaryList}>
        <div className={styles.summaryRow}>
          <dt>Loan Amount</dt>
          <dd>{currencyFormatter.format(request.loanAmount)}</dd>
        </div>
        <div className={styles.summaryRow}>
          <dt>Loan Term</dt>
          <dd>{request.loanTermInMonths} months</dd>
        </div>
        <div className={styles.summaryRow}>
          <dt>Risk Band</dt>
          <dd>{request.riskBand}</dd>
        </div>
      </dl>
    </section>
  );
}
