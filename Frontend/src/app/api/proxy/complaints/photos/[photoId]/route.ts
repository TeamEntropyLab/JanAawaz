import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

async function forwardById(
  method: "GET" | "DELETE",
  request: NextRequest,
  context: { params: Promise<{ photoId: string }> },
) {
  const base = process.env.API_BASE_URL;
  if (!base) {
    return Response.json({ detail: "The complaint service is not configured." }, { status: 503 });
  }

  const { photoId } = await context.params;
  const headers = new Headers();
  const authorization = request.headers.get("authorization");
  if (authorization) headers.set("authorization", authorization);
  const apiKey = process.env.AI_WORKER_API_KEY;
  if (apiKey) headers.set("x-api-key", apiKey);

  try {
    const upstream = await fetch(
      `${base.replace(/\/+$/, "")}/complaints/photos/${encodeURIComponent(photoId)}`,
      { method, headers, cache: "no-store" },
    );
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        "content-type": upstream.headers.get("content-type") || "application/json",
        "cache-control": "no-store",
      },
    });
  } catch {
    return Response.json({ detail: "The complaint service is not reachable." }, { status: 502 });
  }
}

export function GET(
  request: NextRequest,
  context: { params: Promise<{ photoId: string }> },
) {
  return forwardById("GET", request, context);
}

export function DELETE(
  request: NextRequest,
  context: { params: Promise<{ photoId: string }> },
) {
  return forwardById("DELETE", request, context);
}
