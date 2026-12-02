import styles from '../App.module.css';

interface ErrorBannerProps {
  message: string;
  requestId?: string;
  onRetry: () => void;
}

export function ErrorBanner({ message, requestId, onRetry }: ErrorBannerProps) {
  return (
    <div className={styles.errorBanner} role="alert">
      <div className={styles.errorContent}>
        <h3 className={styles.errorTitle}>Unable to Generate Quote</h3>
        <p className={styles.errorMessage}>{message}</p>
        {requestId && (
          <p className={styles.referenceId}>
            Reference: <code>{requestId}</code>
          </p>
        )}
      </div>
      <button type="button" className={styles.retryButton} onClick={onRetry}>
        Try Again
      </button>
    </div>
  );
}
