import {
  lendingQuoteRequestSchema,
  PLATFORM_LOAN_LIMITS,
  RISK_BANDS,
  type FieldError,
  type LendingQuoteRequest,
  type RiskBand,
} from '@commission-quote/shared';
import { useState, type FormEvent } from 'react';
import styles from '../App.module.css';

interface QuoteFormProps {
  isLoading: boolean;
  serverFieldErrors?: FieldError[];
  onSubmit: (request: LendingQuoteRequest) => void;
}

type FieldErrorMap = Partial<Record<'loanAmount' | 'loanTermInMonths' | 'riskBand', string>>;

const RISK_BAND_LABELS: Record<RiskBand, string> = {
  LOW: 'Low Risk',
  MEDIUM: 'Medium Risk',
  HIGH: 'High Risk',
};

function parseStrictNumber(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) {
    return Number.NaN;
  }
  return Number(trimmed);
}

export function QuoteForm({ isLoading, serverFieldErrors, onSubmit }: QuoteFormProps) {
  const [loanAmount, setLoanAmount] = useState('250000');
  const [loanTermInMonths, setLoanTermInMonths] = useState('60');
  const [riskBand, setRiskBand] = useState<RiskBand>('MEDIUM');
  const [clientErrors, setClientErrors] = useState<FieldErrorMap>({});

  const mergedErrors: FieldErrorMap = { ...clientErrors };
  for (const err of serverFieldErrors ?? []) {
    if (
      (err.field === 'loanAmount' ||
        err.field === 'loanTermInMonths' ||
        err.field === 'riskBand') &&
      !mergedErrors[err.field]
    ) {
      mergedErrors[err.field] = err.message;
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isLoading) return;

    const candidate = {
      loanAmount: parseStrictNumber(loanAmount),
      loanTermInMonths: parseStrictNumber(loanTermInMonths),
      riskBand,
    };

    const parsed = lendingQuoteRequestSchema.safeParse(candidate);
    if (!parsed.success) {
      const nextErrors: FieldErrorMap = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (
          (field === 'loanAmount' ||
            field === 'loanTermInMonths' ||
            field === 'riskBand') &&
          !nextErrors[field]
        ) {
          nextErrors[field] = issue.message;
        }
      }
      setClientErrors(nextErrors);
      return;
    }

    setClientErrors({});
    onSubmit(parsed.data);
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>
      <div className={styles.fieldGroup}>
        <label htmlFor="loanAmount" className={styles.label}>
          Loan Amount (USD)
        </label>
        <input
          id="loanAmount"
          name="loanAmount"
          type="text"
          inputMode="decimal"
          value={loanAmount}
          onChange={(event) => {
            setLoanAmount(event.target.value);
            if (clientErrors.loanAmount) {
              setClientErrors((prev) => ({ ...prev, loanAmount: undefined }));
            }
          }}
          placeholder="e.g. 250000"
          className={`${styles.input} ${mergedErrors.loanAmount ? styles.inputError : ''}`}
          aria-invalid={Boolean(mergedErrors.loanAmount)}
          aria-describedby={mergedErrors.loanAmount ? 'loanAmount-error' : 'loanAmount-hint'}
          disabled={isLoading}
        />
        {mergedErrors.loanAmount ? (
          <p id="loanAmount-error" className={styles.fieldError} role="alert">
            {mergedErrors.loanAmount}
          </p>
        ) : (
          <p id="loanAmount-hint" className={styles.fieldHint}>
            ${PLATFORM_LOAN_LIMITS.MIN_AMOUNT.toLocaleString('en-US')} – $
            {PLATFORM_LOAN_LIMITS.MAX_AMOUNT.toLocaleString('en-US')} (up to 2 decimal places)
          </p>
        )}
      </div>

      <div className={styles.fieldGroup}>
        <label htmlFor="loanTermInMonths" className={styles.label}>
          Loan Term (Months)
        </label>
        <input
          id="loanTermInMonths"
          name="loanTermInMonths"
          type="text"
          inputMode="numeric"
          value={loanTermInMonths}
          onChange={(event) => {
            setLoanTermInMonths(event.target.value);
            if (clientErrors.loanTermInMonths) {
              setClientErrors((prev) => ({ ...prev, loanTermInMonths: undefined }));
            }
          }}
          placeholder="e.g. 60"
          className={`${styles.input} ${mergedErrors.loanTermInMonths ? styles.inputError : ''}`}
          aria-invalid={Boolean(mergedErrors.loanTermInMonths)}
          aria-describedby={
            mergedErrors.loanTermInMonths ? 'loanTermInMonths-error' : 'loanTermInMonths-hint'
          }
          disabled={isLoading}
        />
        {mergedErrors.loanTermInMonths ? (
          <p id="loanTermInMonths-error" className={styles.fieldError} role="alert">
            {mergedErrors.loanTermInMonths}
          </p>
        ) : (
          <p id="loanTermInMonths-hint" className={styles.fieldHint}>
            Whole months between {PLATFORM_LOAN_LIMITS.MIN_TERM_MONTHS} and{' '}
            {PLATFORM_LOAN_LIMITS.MAX_TERM_MONTHS}
          </p>
        )}
      </div>

      <div className={styles.fieldGroup}>
        <label htmlFor="riskBand" className={styles.label}>
          Risk Band
        </label>
        <select
          id="riskBand"
          name="riskBand"
          value={riskBand}
          onChange={(event) => {
            setRiskBand(event.target.value as RiskBand);
            if (clientErrors.riskBand) {
              setClientErrors((prev) => ({ ...prev, riskBand: undefined }));
            }
          }}
          className={`${styles.select} ${mergedErrors.riskBand ? styles.inputError : ''}`}
          aria-invalid={Boolean(mergedErrors.riskBand)}
          aria-describedby={mergedErrors.riskBand ? 'riskBand-error' : undefined}
          disabled={isLoading}
        >
          {RISK_BANDS.map((band) => (
            <option key={band} value={band}>
              {RISK_BAND_LABELS[band]} ({band})
            </option>
          ))}
        </select>
        {mergedErrors.riskBand && (
          <p id="riskBand-error" className={styles.fieldError} role="alert">
            {mergedErrors.riskBand}
          </p>
        )}
      </div>

      <button type="submit" className={styles.submitButton} disabled={isLoading}>
        {isLoading ? (
          <>
            <span className={styles.spinner} aria-hidden="true" />
            Generating Quote...
          </>
        ) : (
          'Generate Quote'
        )}
      </button>
    </form>
  );
}
