import type {
  AgentActivity,
  AgentArtifact,
  AgentFailure,
  AgentInputRequest,
  AgentOperation,
  AgentResponseView,
  AgentStatus,
} from "@fal-ai/client";

export type SnapshotPayload = {
  id: string;
  conversationId: string;
  status: AgentStatus;
  phase: AgentResponseView["fal"]["phase"];
  sequenceNumber: number;
  outputText: string;
  operations: AgentOperation[];
  artifacts: AgentArtifact[];
  finalArtifactIds: string[];
  pendingInputs: AgentInputRequest[];
  activities: AgentActivity[];
  error: AgentFailure | null;
  estimatedCostUsd: number | null;
};

export function toSnapshot(view: AgentResponseView): SnapshotPayload {
  const operations = view.output.filter(
    (item): item is AgentOperation => item.type === "fal.operation"
  );
  return {
    id: view.id,
    conversationId: view.fal.conversation_id,
    status: view.status,
    phase: view.fal.phase,
    sequenceNumber: view.fal.sequence_number,
    outputText: view.output_text,
    operations,
    artifacts: view.artifacts,
    finalArtifactIds: view.fal.final_artifact_ids || [],
    pendingInputs: view.pending_inputs,
    activities: view.fal.activities || [],
    error: view.error,
    estimatedCostUsd: view.usage?.cost?.settled ?? view.usage?.cost?.estimated ?? null,
  };
}
