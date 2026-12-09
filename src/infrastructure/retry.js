function wait(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

function isRetryableError(error) {
  const status = error && error.response && error.response.status;
  return status === 403 || status === 429 || status >= 500 || !status;
}

async function withRetry(operation, options = {}) {
  const attempts = options.attempts || 3;
  const baseDelay = options.baseDelay || 500;
  let lastError;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt === attempts || !isRetryableError(error)) throw error;
      if (options.onRetry) options.onRetry(error, attempt);
      await wait(baseDelay * (2 ** (attempt - 1)));
    }
  }
  throw lastError;
}

async function mapWithConcurrency(items, concurrency, operation) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      results[index] = await operation(items[index], index);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

module.exports = { isRetryableError, mapWithConcurrency, withRetry };
