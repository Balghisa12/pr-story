type Handler = (...args: unknown[]) => unknown;

export const router = {
  post(_path: string, _handler: Handler): void {},
  get(_path: string, _handler: Handler): void {},
};
