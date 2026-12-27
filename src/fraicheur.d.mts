// Types de fraicheur.mjs (règles de fraîcheur du dataset PA).

export declare const PA_MAX_AGE_DAYS: number;
export declare const PA_ALERT_AGE_DAYS: number;
export declare const PA_STALE_EXIT_MAX_DAYS: number;
export declare const PA_STALE_EXIT_ENV: "PA_DATASET_STALE_OK_UNTIL";

export declare function readStaleExitEnv(): string | undefined;
export declare function parseIsoDay(raw: unknown): Date | null;
export declare function ageInDays(lastCheckIso: string, now?: Date): number;
export declare function addDaysIso(iso: string, days: number): string;
export declare function frenchDateLabel(iso: string): string;

export type StaleExit =
  | { status: "absent" }
  | { status: "invalid"; reason: string }
  | { status: "valid"; until: string; daysAhead: number };

export declare function evaluateStaleExit(raw: unknown, now?: Date): StaleExit;

export type FreshnessCheck = {
  ok: boolean;
  ageDays: number;
  error?: string;
  warning?: string;
};

export declare function checkPaFreshness(options: {
  lastCheckIso: string;
  now?: Date;
  maxAgeDays?: number;
  staleOkUntil?: string | null;
}): FreshnessCheck;

export type RefreshState = {
  jour?: string;
  statut?: string;
  publication?: string;
  raison?: string;
} | null;

export declare function refreshRunFailed(state: RefreshState): boolean;

export declare function paFreshnessReport(options: {
  lastCheckIso: string;
  now?: Date;
  state: RefreshState;
}): string[];
