// Keep a margin below the experiment's $0.10/day ceiling, including old envs.
export const AI_DAILY_CAP_MICRO_USD = 80000;

export function dailyBudgetLimit(value = AI_DAILY_CAP_MICRO_USD) {
  const requested = Number(value);
  return Number.isSafeInteger(requested) && requested >= 0
    ? Math.min(requested, AI_DAILY_CAP_MICRO_USD)
    : 0;
}
