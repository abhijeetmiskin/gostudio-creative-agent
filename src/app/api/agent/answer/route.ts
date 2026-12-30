import { NextRequest } from "next/server";
import { getAgentClient, hasFalKey } from "@/lib/fal-server";
import { toSnapshot } from "@/lib/snapshot";
import type { AgentAnswer } from "@fal-ai/client";

type AnswerBody = {
  responseId: string;
  inputRequestId: string;
  answer: AgentAnswer;
};

function sseLine(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export async function POST(request: NextRequest) {
  if (!hasFalKey()) {
    return new Response(JSON.stringify({ error: "FAL_KEY is not configured." }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }

  let body: AnswerBody;
  try {
    body = (await request.json()) as AnswerBody;
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body." }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (!body.responseId || !body.inputRequestId || !body.answer) {
    return new Response(JSON.stringify({ error: "Missing responseId, inputRequestId, or answer." }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        const agent = getAgentClient();
        const initial = await agent.responses.answer(body.responseId, {
          input_request_id: body.inputRequestId,
          answer: body.answer,
        });
        controller.enqueue(encoder.encode(sseLine("snapshot", toSnapshot(initial))));

        if (initial.fal.phase !== "finished" && initial.fal.phase !== "waiting_for_input") {
          for await (const view of agent.responses.stream(initial.id, {
            signal: request.signal,
            timeoutMs: 240_000,
          })) {
            controller.enqueue(encoder.encode(sseLine("snapshot", toSnapshot(view))));
          }
        }
        controller.enqueue(encoder.encode(sseLine("done", { ok: true })));
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to submit answer.";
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
