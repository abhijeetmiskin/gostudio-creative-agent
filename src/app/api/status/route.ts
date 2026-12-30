import { connection, NextResponse } from "next/server";
import { hasFalKey } from "@/lib/fal-server";

export async function GET() {
  await connection();
  return NextResponse.json({
    configured: hasFalKey(),
    sdk: "@fal-ai/client@1.11.0-alpha.4",
  });
}
