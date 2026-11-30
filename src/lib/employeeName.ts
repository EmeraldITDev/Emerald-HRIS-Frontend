/**
 * Person-facing employee names. The system employee code (EMP001, CH002, …)
 * is internal only and must never be shown, so this strips the
 * "CODE - " prefix the backend has historically put on `employee_display`.
 */

const CODE_PREFIX = /^(?:[A-Z]{1,5}\d+|N\/A)\s+-\s+/;

export function stripEmployeeCode(display?: string | null): string {
  if (!display) return "";
  return String(display).replace(CODE_PREFIX, "").trim();
}

type NameSource = {
  employee_name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  employee_display?: string | null;
  employee?: { first_name?: string | null; last_name?: string | null } | null;
  employee_id?: number | string | null;
};

const join = (first?: string | null, last?: string | null) =>
  [first, last].filter(Boolean).join(" ").trim();

/** Best available name for an employee or an employee-linked record, without the system code. */
export function employeeDisplayName(src: NameSource | null | undefined, fallback = ""): string {
  if (!src) return fallback;
  return (
    (src.employee_name ? stripEmployeeCode(src.employee_name) : "") ||
    join(src.first_name, src.last_name) ||
    join(src.employee?.first_name, src.employee?.last_name) ||
    stripEmployeeCode(src.employee_display) ||
    fallback ||
    (src.employee_id != null ? `Employee ${src.employee_id}` : "")
  );
}
