// Keep both websites on GitHub Pages; map only the Hauptpanel subdomain.
const ORIGIN = "https://livery-lab.app";
const PREFIX = "/hauptpanel";
export default {
  async fetch(request) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    const incoming = new URL(request.url);
    const target = new URL(ORIGIN);
    target.pathname = PREFIX + (incoming.pathname === "/" ? "/index.html" : incoming.pathname);
    target.search = incoming.search;
    const accept = request.headers.get("Accept") || "*/*";
    const options = { method: request.method, headers: { Accept: accept }, redirect: "follow" };
    let response = await fetch(target, options);
    if (response.status === 404 && accept.includes("text/html") && !/\.[^/]+$/.test(incoming.pathname)) {
      response = await fetch(ORIGIN + PREFIX + "/index.html", options);
    }
    return response;
  }
};
