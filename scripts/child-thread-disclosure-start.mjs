// Harness for the uncompiled server-function source.
// @tanstack/start-client-core 1.169.7 createServerFn.d.ts handler() takes the
// server function. createServerFn.js execValidator runs a function validator
// on the server, then serverFnBaseToMiddleware calls that function with the
// middleware context. The published runtime's handler() is split into
// extractedFn + serverFn by the Start compiler; this repo's source still
// passes one function, which is the server half.

export function createMiddleware() {
  const api = {
    client() {
      return api;
    },
    server() {
      return api;
    },
  };
  return api;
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
      return async (input = {}) => fn({ context: input.context ?? {}, data: await validate(input.data) });
    },
  };
  return api;
}

export function createServerOnlyFn(fn) {
  return fn;
}

export function getCookie(name) {
  const jar = globalThis.__childThreadCookies;
  if (!jar) return undefined;
  return jar[name];
}

export function setCookie() {}

export function setResponseStatus() {}

export function setResponseHeader() {}

export function getRequest() {
  return { headers: { get() { return ""; } } };
}

export function createStart() {
  return {};
}
