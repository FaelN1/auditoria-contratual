import { CORE_CHECKS } from './checks';
import { AuditInput, Finding } from './types';

export function auditContract(input: AuditInput): Finding[] {
  const normalized: AuditInput = {
    ...input,
    measurements: [...input.measurements].sort((a, b) => a.bulletinId.localeCompare(b.bulletinId)),
    movements: [...input.movements].sort(
      (a, b) => a.issueDate.localeCompare(b.issueDate) || a.miroDocNumber.localeCompare(b.miroDocNumber) || a.id.localeCompare(b.id),
    ),
  };
  const checks = [...CORE_CHECKS, ...input.rules.extraChecks];
  return checks.flatMap((check) => check(normalized)).sort((a, b) => a.key.localeCompare(b.key));
}
