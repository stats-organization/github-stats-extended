import { cards, themes } from "./cards.mjs";

// Render synthetic data for the local comparison. This entry has no API bindings.
export default {
  fetch(request) {
    if (request.method !== "GET") {
      return new Response(null, { status: 405, headers: { Allow: "GET" } });
    }

    const { pathname, searchParams } = new URL(request.url);
    const name =
      pathname === "/api" ? "stats" : pathname.replace(/^\/api\//, "");
    if (!Object.hasOwn(cards, name)) {
      return new Response(null, { status: 404 });
    }

    const theme = searchParams.get("theme") ?? "default";
    if (!themes.includes(theme)) {
      return new Response(null, { status: 400 });
    }

    return new Response(cards[name](theme), {
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "image/svg+xml; charset=utf-8",
      },
    });
  },
};
