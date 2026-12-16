const SENSITIVE_KEY_PATTERN =
  /password|credential|secret|token|authorization|cookie|hmac|privatekey|apikey|accesskey|databaseurl|connectionstring|answer|invitationcode|invitecode/i;

export function redactSensitiveFields(value: unknown, depth = 0): unknown {
  if (depth > 6 || value === null || value === undefined) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveFields(item, depth + 1));
  }

  if (typeof value === 'object') {
    const input = value as Record<string, unknown>;
    const output: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        output[key] = '[REDACTED]';
      } else {
        output[key] = redactSensitiveFields(val, depth + 1);
      }
    }
    return output;
  }

  return value;
}
