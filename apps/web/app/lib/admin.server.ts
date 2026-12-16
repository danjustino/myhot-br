// Private page loaders (gray /preview/* and ModulePage.admin /admin/*) read the API with the
// visitor's own cookie; the web process holds no session. Unauthorized requests fail closed to 404
// so private routes never advertise themselves or redirect to a retired password login.
import { data, redirect } from "react-router";
import { fetchApi } from "./api.server.ts";

function privateHeaders(request: Request) {
  return { accept: "application/json", cookie: request.headers.get("cookie") ?? "", "user-agent": request.headers.get("user-agent") ?? "" };
}

async function getPrivate<T>(request: Request, path: string, signIn = false): Promise<T> {
  const res = await fetchApi(path, {
    headers: privateHeaders(request),
    signal: request.signal, timeoutMs: 30_000,
  });
  // MyHOT keeps the engine admin panel: its pages send a signed-out visitor to the password sign-in.
  if (res.status === 401 && signIn) {
    const url = new URL(request.url);
    throw redirect(`/api/auth/login?${new URLSearchParams({ return: url.pathname + url.search })}`);
  }
  if (res.status === 401 || res.status === 404) throw data({ message: "not_found" }, { status: 404 });
  if (!res.ok) {
    let detail = `api ${res.status}`;
    try {
      detail = ((await res.json()) as { detail?: string }).detail ?? detail;
    } catch {
      // not JSON
    }
    throw data({ message: detail }, { status: res.status >= 500 ? 503 : res.status });
  }
  return (await res.json()) as T;
}

/** Admin panel data (/api/admin/*); a signed-out visitor goes to the sign-in page. */
export function adminGet<T>(request: Request, path: string): Promise<T> {
  return getPrivate<T>(request, path, true);
}

/** Whether this request already carries an admin session (or the development stand-in). */
export async function adminSignedIn(request: Request): Promise<boolean> {
  const res = await fetchApi("/api/admin/me", { headers: privateHeaders(request), signal: request.signal, timeoutMs: 10_000 });
  return res.ok;
}

/** No cache keeps a gray or module-admin page: loaders using grayGet / adminPageGet answer with these headers. */
export const GRAY_HEADERS = { "Cache-Control": "private, no-store" };

/** Gray data (ModulePage.gray): only module-approved previewers (or dev stand-in); everyone else gets the site's 404. */
export async function grayGet<T>(request: Request, path: string): Promise<T> {
  await getPrivate(request, "/api/admin/preview");
  return getPrivate<T>(request, path);
}

/** The signed-in module admin reader; everyone else gets the site's 404. */
export function adminPageAccess(request: Request): Promise<{ name: string }> {
  return getPrivate(request, "/api/admin/page-access");
}

/** Read-only module admin page data, hidden from everyone else. */
export async function adminPageGet<T>(request: Request, path: string): Promise<T> {
  await adminPageAccess(request);
  return getPrivate<T>(request, path);
}
