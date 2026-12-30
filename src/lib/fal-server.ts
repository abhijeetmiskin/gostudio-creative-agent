import { createFalClient } from "@fal-ai/client";

export function hasFalKey(): boolean {
  const key = process.env.FAL_KEY?.trim();
  return Boolean(key && key !== "your_fal_agent_api_key_here");
}

export function getAgentClient() {
  const key = process.env.FAL_KEY?.trim();
  if (!key || key === "your_fal_agent_api_key_here") {
    throw new Error(
      "FAL_KEY is not configured. Create a key with the AGENT permission preset at https://fal.ai/dashboard/keys and add it to .env.local."
    );
  }
  return createFalClient({ credentials: key }).agent;
}
