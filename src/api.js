const API_ROOT = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "/api" : "https://jeopardy.150-136-117-187.sslip.io/api");
const STORAGE_KEY = "classroom-jeopardy-auth-v2";

let tokens = readTokens();
let refreshPromise = null;

function readTokens() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "null"); }
  catch { return null; }
}

function storeTokens(next) {
  tokens = next;
  if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  else localStorage.removeItem(STORAGE_KEY);
}

async function parse(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data.detail || data.error || Object.values(data).flat().join(" ") || "Request failed.";
    throw Object.assign(new Error(message), { status: response.status });
  }
  return data;
}

async function refreshAccess() {
  if (!tokens?.refresh) throw new Error("Your session has expired.");
  if (!refreshPromise) {
    refreshPromise = fetch(`${API_ROOT}/auth/jwt/refresh/`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh: tokens.refresh }),
    }).then(parse).then((data) => {
      storeTokens({ ...tokens, access: data.access, refresh: data.refresh || tokens.refresh });
      return tokens.access;
    }).finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

async function authenticatedFetch(path, options = {}, retry = true) {
  if (!tokens?.access) throw new Error("Please sign in.");
  const response = await fetch(`${API_ROOT}${path}`, {
    ...options,
    headers: { ...options.headers, Authorization: `Bearer ${tokens.access}` },
  });
  if (response.status === 401 && retry && tokens?.refresh) {
    await refreshAccess();
    return authenticatedFetch(path, options, false);
  }
  return response;
}

export async function login(username, password) {
  const data = await parse(await fetch(`${API_ROOT}/auth/jwt/create/`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  }));
  storeTokens({ access: data.access, refresh: data.refresh, username });
  return me();
}

export async function register(username, password) {
  await parse(await fetch(`${API_ROOT}/auth/users/`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password, re_password: password }),
  }));
  return login(username, password);
}

export async function me() {
  if (!tokens) return null;
  try { return await parse(await authenticatedFetch("/auth/users/me/")); }
  catch { storeTokens(null); return null; }
}

export async function logout() {
  const refresh = tokens?.refresh;
  storeTokens(null);
  if (refresh) {
    await fetch(`${API_ROOT}/auth/jwt/blacklist/`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refresh }),
    }).catch(() => {});
  }
}

export async function listMine() {
  return parse(await authenticatedFetch("/games?action=list"));
}

export async function listPublic(gameId) {
  const suffix = gameId ? `/public/games/${encodeURIComponent(gameId)}` : "/public/games";
  return parse(await fetch(`${API_ROOT}${suffix}`));
}

export async function saveGame(game) {
  return parse(await authenticatedFetch("/games", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "save", game }),
  }));
}

export async function deleteGame(id) {
  return parse(await authenticatedFetch("/games", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "delete", id }),
  }));
}

export async function changePassword(currentPassword, newPassword) {
  return parse(await authenticatedFetch("/auth/users/set_password/", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  }));
}

export { API_ROOT };
