export function translateError(error: unknown, fallback = 'An unexpected error occurred. Please try again.'): string {
  if (!error) return fallback;
  const msg = typeof error === 'string' ? error : (error as { message?: string }).message || '';
  const lower = msg.toLowerCase();

  if (lower.includes('salary slip has already been generated')) {
    return 'Salary slip has already been generated for this employee for the selected month.';
  }
  if (lower.includes('duplicate key') || lower.includes('unique constraint') || lower.includes('already exists')) {
    if (lower.includes('payslips') || lower.includes('uq_payslips')) {
      return 'Salary slip has already been generated for this employee for the selected month.';
    }
    if (lower.includes('employee_code')) return 'An employee with this Employee ID already exists.';
    if (lower.includes('email')) return 'An employee or user with this email address already exists.';
    return 'A duplicate record already exists. Please verify your unique fields.';
  }
  if (lower.includes('row-level security') || lower.includes('not authorized') || lower.includes('permission denied')) {
    return 'You do not have permission to perform this action.';
  }
  if (lower.includes('invalid login credentials')) {
    return 'Invalid email or password. Please check your credentials and try again.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Please confirm your email address before signing in.';
  }
  if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('network')) {
    return 'Network connection interrupted. Please check your internet connection and retry.';
  }
  if (lower.includes('jwt expired') || lower.includes('session')) {
    return 'Your session has expired. Please sign in again.';
  }

  return msg || fallback;
}

