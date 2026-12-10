// Every value a connection holds as a secret. Errors from drivers can quote connection strings, so
// messages pass through here before they are logged or returned.
const knownSecrets = new Set<string>();
// A shorter secret would be hidden wherever those letters appear, which garbles every message.
const MIN_SECRET_LENGTH = 4;

export function registerSecret(value: string | undefined | null): void {
  if (!value || value.length < MIN_SECRET_LENGTH) return;
  knownSecrets.add(value);
  knownSecrets.add(encodeURIComponent(value));
}

// For the owner of the stored connections, so a deleted or replaced secret stops being hidden.
export function replaceSecrets(values: Iterable<string | undefined | null>): void {
  knownSecrets.clear();
  for (const value of values) registerSecret(value);
}

export function scrubSecrets(text: string): string {
  let scrubbed = text;
  for (const secret of knownSecrets) {
    if (secret.length > 0) scrubbed = scrubbed.split(secret).join("[hidden]");
  }
  // The password part of any URL, whether or not it is a known secret.
  return scrubbed.replace(/(\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]*:)[^\s/@]+(@)/gi, "$1[hidden]$2");
}

export function errorMessage(error: unknown): string {
  if (error instanceof AggregateError && error.errors.length > 0) {
    const inner = error.errors.map((item) => errorMessage(item));
    return scrubSecrets([...new Set(inner)].join("; "));
  }
  if (error instanceof Error) return scrubSecrets(error.message || error.name);
  return scrubSecrets(String(error));
}

// For a driver's own 'error' event. With no listener, Node ends the whole process. The driver has already dropped
// the broken connection from its own pool, so the next request gets a new one and only the log is left to do.
export function logDriverError(engine: string): (error: unknown) => void {
  return (error) => console.error(`Datawise: ${engine} connection error:`, errorMessage(error));
}

// Keeps secrets out of what crosses the RPC. The original error stays out of logs for the same reason.
export function guard<Input, Output>(handler: (input: Input) => Promise<Output> | Output): (input: Input) => Promise<Output> {
  return async (input) => {
    try {
      return await handler(input);
    } catch (error) {
      throw new Error(errorMessage(error));
    }
  };
}
