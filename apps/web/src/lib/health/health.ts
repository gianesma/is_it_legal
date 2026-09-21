/** Minimal health contract shared by live and ready: exactly this body, nothing else. */
export function healthResponse(ok: boolean): Response {
  return new Response(JSON.stringify({ status: ok ? "ok" : "unavailable" }), {
    status: ok ? 200 : 503,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}
