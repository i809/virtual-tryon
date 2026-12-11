/**
 * Structured logger. Only ids, states and numbers are allowed: never image
 * data, signed URLs, emails or external customer ids (ARCHITECTURE.md I7).
 */

function emit(level, fields, message) {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    message,
    ...fields
  });
  if (level === 'error') console.error(line);
  else console.log(line);
}

export const log = {
  info: (fields, message = '') => emit('info', fields, message),
  warn: (fields, message = '') => emit('warn', fields, message),
  error: (fields, message = '') => emit('error', fields, message)
};
