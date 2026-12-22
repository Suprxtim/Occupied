// Keep the browser deadline above both server attempts plus deployment overhead.
export const NEGOTIATION_TIMING = Object.freeze({
  firstAttemptMs: 4000,
  retryAttemptMs: 4500,
  retryDelayMs: 150,
  clientDeadlineMs: 11000,
  slowNoticeMs: 1800,
});
