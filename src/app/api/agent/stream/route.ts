import { NextRequest } from "next/server";
import { getAgentClient, hasFalKey } from "@/lib/fal-server";
import { toSnapshot } from "@/lib/snapshot";
import type { AgentInputContent } from "@fal-ai/client";

type StreamBody = {
  prompt: string;
  conversationId?: string;
  attachmentUrl?: string;
  attachmentKind?: "image" | "file";
  attachmentMime?: string;
  artifactId?: string;
};

function sseLine(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export async function POST(request: NextRequest) {
  if (!hasFalKey()) {
    return new Response(
      JSON.stringify({
        error:
          "FAL_KEY is not configured on the server. Add a fal API key (AGENT permission preset) in Vercel Environment Variables (or .env.local for local dev) and redeploy/restart.",
      }),
      { status: 503, headers: { "Content-Type": "application/json" } }
    );
  }

  let body: StreamBody;
  try {
    body = (await request.json()) as StreamBody;
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body." }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const prompt = body.prompt?.trim();
  if (!prompt) {
    return new Response(JSON.stringify({ error: "Prompt is required." }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const hasMedia = Boolean(body.attachmentUrl?.trim() || body.artifactId?.trim());
  const content: AgentInputContent[] = [{ type: "input_text", text: prompt }];

  if (body.attachmentUrl?.trim()) {
    const url = body.attachmentUrl.trim();
    if (body.attachmentKind === "file") {
      content.push({
        type: "input_file",
        file_url: url,
        mime_type: body.attachmentMime || undefined,
      });
    } else {
      content.push({ type: "input_image", image_url: url });
    }
  }

  if (body.artifactId?.trim()) {
    content.push({
      type: "fal.input_artifact",
      artifact_id: body.artifactId.trim(),
    });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        const agent = getAgentClient();
        const input = hasMedia ? ([{ role: "user" as const, content }] as [{ role: "user"; content: AgentInputContent[] }]) : prompt;

        for await (const view of agent.stream(
          {
            input,
            ...(body.conversationId ? { conversation: body.conversationId } : {}),
            fal: { on_ambiguity: "ask" },
          },
          { signal: request.signal, timeoutMs: 240_000 }
        )) {
          controller.enqueue(encoder.encode(sseLine("snapshot", toSnapshot(view))));
        }

        controller.enqueue(encoder.encode(sseLine("done", { ok: true })));
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Unexpected error communicating with fal Agent SDK.";
        controller.enqueue(encoder.encode(sseLine("error", { message })));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
