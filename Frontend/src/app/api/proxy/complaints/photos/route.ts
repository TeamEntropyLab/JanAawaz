import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

async function forwardPhoto(request: NextRequest) {
  const base = process.env.API_BASE_URL;
  if (!base) {
    return Response.json({ detail: "The complaint service is not configured." }, { status: 503 });
  }

  const target = `${base.replace(/\/+$/, "")}/complaints/photos`;
  const headers = new Headers();
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  const authorization = request.headers.get("authorization");
  if (authorization) headers.set("authorization", authorization);
  const apiKey = process.env.AI_WORKER_API_KEY;
  if (apiKey) headers.set("x-api-key", apiKey);

  try {
    const upstream = await fetch(target, {
      method: "POST",
      headers,
      body: await request.arrayBuffer(),
      cache: "no-store",
    });
    const responseHeaders = new Headers();
    const upstreamType = upstream.headers.get("content-type");
    if (upstreamType) responseHeaders.set("content-type", upstreamType);
    responseHeaders.set("cache-control", "no-store");
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return Response.json({ detail: "The complaint service is not reachable." }, { status: 502 });
  }
}

export const POST = forwardPhoto;
