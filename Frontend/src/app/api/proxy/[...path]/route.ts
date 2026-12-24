import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Same-origin proxy to the FastAPI backend.
 * The backend base URL stays on the server (API_BASE_URL). Never use a
 * NEXT_PUBLIC_ variable for the tunnel or backend URL.
 */
async function forward(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const base = process.env.API_BASE_URL;
  if (!base) {
    return Response.json(
      { detail: "The complaint service is not configured." },
      { status: 503 },
    );
  }

  const { path } = await context.params;
  const encodedPath = path.map((part) => encodeURIComponent(part)).join("/");
  const target = new URL(`${base.replace(/\/+$/, "")}/${encodedPath}`);
  target.search = request.nextUrl.search;

  const headers = new Headers();
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  const authorization = request.headers.get("authorization");
  if (authorization) headers.set("authorization", authorization);
  // Server-side only: the browser never sees this key.
  const apiKey = process.env.AI_WORKER_API_KEY;
  if (apiKey) headers.set("x-api-key", apiKey);
  const accept = request.headers.get("accept");
  if (accept) headers.set("accept", accept);

  const method = request.method.toUpperCase();
  const hasBody = !["GET", "HEAD"].includes(method);

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method,
      headers,
      body: hasBody ? await request.arrayBuffer() : undefined,
      cache: "no-store",
      redirect: "manual",
    });
  } catch {
    return Response.json(
      { detail: "The complaint service is not reachable." },
      { status: 502 },
    );
  }

  const responseHeaders = new Headers();
  const upstreamType = upstream.headers.get("content-type");
  if (upstreamType) responseHeaders.set("content-type", upstreamType);
  responseHeaders.set("cache-control", "no-store");

  return new Response(upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}

export const GET = forward;
export const POST = forward;
export const PUT = forward;
export const PATCH = forward;
export const DELETE = forward;
