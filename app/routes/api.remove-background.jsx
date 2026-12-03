import { removePhotoBackground } from "../services/background-removal.server.js";

function getCorsHeaders(origin) {
  const allowedOrigins = [
    "https://yourcolorstyle.com",
    "https://www.yourcolorstyle.com"
  ];

  const allowOrigin = allowedOrigins.includes(origin)
    ? origin
    : "https://yourcolorstyle.com";

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin"
  };
}

export async function loader({ request }) {
  const origin = request.headers.get("Origin") || "";

  return new Response(null, {
    status: 204,
    headers: getCorsHeaders(origin)
  });
}

export async function action({ request }) {
  const origin = request.headers.get("Origin") || "";
  const corsHeaders = getCorsHeaders(origin);

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: corsHeaders
    });
  }

  if (request.method !== "POST") {
    return Response.json(
      { error: "Method not allowed" },
      {
        status: 405,
        headers: corsHeaders
      }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid upload request." }, { status: 400, headers: corsHeaders });
  }

  if (!String(body?.customerId || "").trim()) {
    return Response.json({ error: "Missing customerId" }, { status: 400, headers: corsHeaders });
  }

  try {
    const image = await removePhotoBackground(body?.imageBase64);
    return Response.json({ image }, { headers: corsHeaders });
  } catch (error) {
    if (!error.status) console.error("Background removal request failed:", error.name);
    return Response.json(
      { error: error.status ? error.message : "Background removal is temporarily unavailable. Please try again." },
      { status: error.status || 502, headers: corsHeaders }
    );
  }
}
