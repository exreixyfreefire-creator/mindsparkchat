/**
 * Lumina Edu LK v2 — Cloudflare Worker Edge CDN & Byte-Range PDF Streamer
 * Serves Lumina R2 PDFs with zero origin downtime, CORS headers for PDF.js,
 * and clean cache-control headers.
 */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
      "Access-Control-Allow-Headers": "Range, Content-Type",
      "Access-Control-Expose-Headers": "Accept-Ranges, Content-Length, Content-Range"
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const key = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
    if (!key) {
      return new Response(JSON.stringify({ service: "Lumina Edu LK Edge CDN", status: "online" }), {
        headers: { "Content-Type": "application/json", ...corsHeaders }
      });
    }

    const range = request.headers.get("Range");
    const object = await env.LUMINA_BUCKET.get(key, range ? { range } : undefined);
    if (!object) {
      return new Response("File not found", { status: 404, headers: corsHeaders });
    }

    const headers = new Headers(corsHeaders);
    object.writeHttpMetadata(headers);
    headers.set("ETag", object.httpEtag);
    headers.set("Accept-Ranges", "bytes");
    headers.set("Cache-Control", "public, max-age=31536000, immutable");

    return new Response(object.body, {
      status: range ? 206 : 200,
      headers
    });
  }
};
