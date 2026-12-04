/**
 * Shared formatting and risk-level styling utilities used across
 * Branch Intelligence pages, components, and audit services.
 */

import { RiskLevel } from '../../shared/branchIntelligenceTypes';

/**
 * Formats a numeric value in Indian Rupee notation (e.g. ₹1,24,500).
 */
export function formatINR(value: number | null | undefined, options?: { round?: boolean }): string {
  const num = Number(value ?? 0);
  const safeNum = Number.isFinite(num) ? (options?.round ? Math.round(num) : num) : 0;
  return `₹${safeNum.toLocaleString('en-IN')}`;
}

/**
 * Formats a rounded INR value without decimals for summary KPIs and audit comparisons.
 */
export function formatINRCompact(value: number | null | undefined): string {
  return formatINR(value, { round: true });
}

/**
 * Formats a numeric count with Indian locale grouping.
 */
export function formatIndianNumber(value: number | null | undefined): string {
  const num = Number(value ?? 0);
  return Number.isFinite(num) ? num.toLocaleString('en-IN') : '0';
}

/**
 * Truncates long strings cleanly for tabular cells while preserving full text in inspectors.
 */
export function truncateText(value: string, maxLength = 70): string {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, Math.max(0, maxLength - 3))}...`;
}

/**
 * Returns consistent dark-theme Tailwind badge classes for a branch RiskLevel or severity string.
 */
export function getRiskBadgeClasses(level: RiskLevel | string | undefined): string {
  switch (String(level || '').toUpperCase()) {
    case 'CRITICAL':
      return 'bg-red-950 text-red-400 border border-red-800';
    case 'HIGH':
      return 'bg-amber-950 text-amber-400 border border-amber-800';
    case 'MEDIUM':
      return 'bg-yellow-950/70 text-yellow-300 border border-yellow-800/80';
    default:
      return 'bg-emerald-950 text-emerald-400 border border-emerald-800';
  }
}

/**
 * Returns consistent dark-theme Tailwind badge classes for numeric 0-100 risk scores.
 */
export function getRiskScoreBadgeClasses(score: number): string {
  if (score >= 75) return getRiskBadgeClasses('Critical');
  if (score >= 55) return getRiskBadgeClasses('High');
  if (score >= 30) return getRiskBadgeClasses('Medium');
  return getRiskBadgeClasses('Low');
}
