const cookies = new Map();

export function setHealthRedactionCookies(next) {
  cookies.clear();
  for (const [name, value] of Object.entries(next ?? {})) {
    if (value) cookies.set(name, value);
  }
}

export function getCookie(name) {
  return cookies.get(name);
}

export function getRequest() {
  return undefined;
}

export function setCookie() {}

export function setResponseStatus() {}

export function createMiddleware() {
  const api = new Proxy(
    {},
    {
      get() {
        return () => api;
      },
    },
  );
  return api;
}

export function createServerOnlyFn(fn) {
  return fn;
}

export function createServerFn() {
  let validate = (value) => value;
  const api = {
    middleware() {
      return api;
    },
    validator(fn) {
      validate = fn;
      return api;
    },
    handler(fn) {
      return async (input = {}) => fn({ context: input.context, data: await validate(input.data) });
    },
  };
  return api;
}
