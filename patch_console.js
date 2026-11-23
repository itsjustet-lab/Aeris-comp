const originalConsoleError = console.error;
console.error = function(...args) {
  // Suppress errors that look like WebSocket objects to avoid crashing AI Studio overlay
  const str = args.map(a => String(a)).join(' ');
  if (str.includes('senderOnError') || str.includes('_errorEmitted')) {
    console.log('[Suppressed Error]', ...args);
    return;
  }
  // Otherwise log it as a warning or log to avoid the fatal crash overlay entirely
  console.log('[Warn/Error]', ...args);
};
