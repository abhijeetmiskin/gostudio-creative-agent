import { NextRequest, NextResponse } from "next/server";
import { getAgentClient, hasFalKey } from "@/lib/fal-server";
import { toSnapshot } from "@/lib/snapshot";

export async function POST(request: NextRequest) {
  if (!hasFalKey()) {
    return NextResponse.json({ error: "FAL_KEY is not configured." }, { status: 503 });
  }

  try {
    const { responseId } = (await request.json()) as { responseId?: string };
    if (!responseId) {
      return NextResponse.json({ error: "responseId is required." }, { status: 400 });
    }
    const agent = getAgentClient();
    const view = await agent.responses.cancel(responseId);
    return NextResponse.json(toSnapshot(view));
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to cancel run." },
      { status: 500 }
    );
  }
}
