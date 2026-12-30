"use client";

import { useEffect, useRef, useState } from "react";
import {
  Sparkles,
  Plus,
  Trash2,
  Send,
  Square,
  Paperclip,
  X,
  Download,
  Wand2,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Clock,
  MessageSquare,
  Image as ImageIcon,
  Video as VideoIcon,
  Link2,
} from "lucide-react";
import type { SnapshotPayload } from "@/lib/snapshot";
import type { AgentAnswer, AgentArtifact, AgentInputRequest } from "@fal-ai/client";

type Turn = {
  id: string;
  role: "user" | "assistant";
  prompt?: string;
  attachmentUrl?: string;
  artifactRefId?: string;
  snapshot?: SnapshotPayload;
  errorMessage?: string;
  createdAt: string;
};

type SavedConversation = {
  localId: string;
  falConversationId?: string;
  title: string;
  updatedAt: string;
  turns: Turn[];
};

const STORAGE_KEY = "gostudio_creative_agent_v1_threads";

const STARTER_PROMPTS = [
  {
    title: "Product Shot",
    prompt: "Create a crisp studio product photo of a matte-black insulated coffee tumbler on wet basalt stone with soft rim lighting.",
  },
  {
    title: "Short Video Clip",
    prompt: "Generate a 5-second cinematic video of a golden lantern drifting slowly over calm misty water at twilight.",
  },
  {
    title: "Editorial Poster",
    prompt: "Design a minimalist Swiss-style poster image for an AI & Robotics symposium in Bengaluru, warm off-white and cobalt blue palette.",
  },
  {
    title: "Ask First & Plan",
    prompt: "I want to launch a sneaker campaign with hero visuals and a short teaser clip. Ask me quick clarifying questions before generating.",
  },
];

function createEmptyThread(): SavedConversation {
  return {
    localId: `thread-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: "New conversation",
    updatedAt: new Date().toISOString(),
    turns: [],
  };
}

function getArtifactFile(artifact: AgentArtifact) {
  const files = artifact.files || [];
  return files.find((f) => f.role === "primary") || files[0] || null;
}

export default function CreativeAgentApp() {
  const [threads, setThreads] = useState<SavedConversation[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const [prompt, setPrompt] = useState("");
  const [showAttach, setShowAttach] = useState(false);
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [attachmentKind, setAttachmentKind] = useState<"image" | "file">("image");
  const [refineArtifactId, setRefineArtifactId] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [activeResponseId, setActiveResponseId] = useState<string | null>(null);
  const [falConfigured, setFalConfigured] = useState<boolean | null>(null);
  const [questionDrafts, setQuestionDrafts] = useState<Record<string, { options: string[]; text: string }>>({});

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetch("/api/status")
      .then((r) => r.json())
      .then((d) => setFalConfigured(Boolean(d.configured)))
      .catch(() => setFalConfigured(false));

    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedConversation[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setThreads(parsed);
          setActiveId(parsed[0].localId);
          return;
        }
      }
    } catch {
      // ignore corrupted localStorage
    }
    const initial = createEmptyThread();
    setThreads([initial]);
    setActiveId(initial.localId);
  }, []);

  useEffect(() => {
    if (threads.length === 0) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(threads));
    } catch {
      // ignore quota limits
    }
  }, [threads]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [threads, activeId, isStreaming]);

  const activeThread = threads.find((t) => t.localId === activeId) || threads[0];

  const updateThread = (localId: string, updater: (t: SavedConversation) => SavedConversation) => {
    setThreads((prev) =>
      prev.map((t) => (t.localId === localId ? updater(t) : t))
    );
  };

  const handleNewChat = () => {
    if (isStreaming) handleStop();
    const fresh = createEmptyThread();
    setThreads((prev) => [fresh, ...prev]);
    setActiveId(fresh.localId);
    setRefineArtifactId(null);
    setAttachmentUrl("");
    setShowAttach(false);
  };

  const handleDeleteThread = (localId: string) => {
    setThreads((prev) => {
      const remaining = prev.filter((t) => t.localId !== localId);
      if (remaining.length === 0) {
        const fresh = createEmptyThread();
        setActiveId(fresh.localId);
        return [fresh];
      }
      if (activeId === localId) setActiveId(remaining[0].localId);
      return remaining;
    });
  };

  const consumeSse = async (
    response: Response,
    threadId: string,
    assistantTurnId: string
  ) => {
    if (!response.ok || !response.body) {
      let msg = `Server error (HTTP ${response.status})`;
      try {
        const j = await response.json();
        if (j.error) msg = j.error;
      } catch {
        // ignore
      }
      updateThread(threadId, (t) => ({
        ...t,
        turns: t.turns.map((turn) =>
          turn.id === assistantTurnId ? { ...turn, errorMessage: msg } : turn
        ),
      }));
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const chunks = buffer.split("\n\n");
      buffer = chunks.pop() || "";

      for (const chunk of chunks) {
        const eventMatch = chunk.match(/^event:\s*(.+)$/m);
        const dataMatch = chunk.match(/^data:\s*(.+)$/m);
        if (!eventMatch || !dataMatch) continue;

        const eventName = eventMatch[1].trim();
        const data = JSON.parse(dataMatch[1]);

        if (eventName === "snapshot") {
          const snap = data as SnapshotPayload;
          setActiveResponseId(snap.id);
          updateThread(threadId, (t) => ({
            ...t,
            falConversationId: snap.conversationId || t.falConversationId,
            updatedAt: new Date().toISOString(),
            turns: t.turns.map((turn) =>
              turn.id === assistantTurnId
                ? { ...turn, snapshot: snap, errorMessage: snap.error?.message }
                : turn
            ),
          }));
        } else if (eventName === "error") {
          updateThread(threadId, (t) => ({
            ...t,
            turns: t.turns.map((turn) =>
              turn.id === assistantTurnId
                ? { ...turn, errorMessage: data.message || "Agent execution failed." }
                : turn
            ),
          }));
        }
      }
    }
  };

  const handleSend = async (customPrompt?: string) => {
    const text = (customPrompt ?? prompt).trim();
    if (!text || !activeThread || isStreaming) return;

    const userTurn: Turn = {
      id: `u-${Date.now()}`,
      role: "user",
      prompt: text,
      attachmentUrl: attachmentUrl.trim() || undefined,
      artifactRefId: refineArtifactId || undefined,
      createdAt: new Date().toISOString(),
    };
    const assistantTurnId = `a-${Date.now() + 1}`;
    const assistantTurn: Turn = {
      id: assistantTurnId,
      role: "assistant",
      createdAt: new Date().toISOString(),
    };

    const threadId = activeThread.localId;
    const convId = activeThread.falConversationId;
    const attach = attachmentUrl.trim() || undefined;
    const refArt = refineArtifactId || undefined;

    setPrompt("");
    setAttachmentUrl("");
    setRefineArtifactId(null);
    setShowAttach(false);

    updateThread(threadId, (t) => ({
      ...t,
      title:
        t.turns.length === 0
          ? text.length > 44
            ? `${text.slice(0, 44).replace(/\s+\S*$/, "")}…`
            : text
          : t.title,
      updatedAt: new Date().toISOString(),
      turns: [...t.turns, userTurn, assistantTurn],
    }));

    const controller = new AbortController();
    abortRef.current = controller;
    setIsStreaming(true);

    try {
      const res = await fetch("/api/agent/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          prompt: text,
          conversationId: convId,
          attachmentUrl: attach,
          attachmentKind,
          artifactId: refArt,
        }),
      });
      await consumeSse(res, threadId, assistantTurnId);
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        updateThread(threadId, (t) => ({
          ...t,
          turns: t.turns.map((turn) =>
            turn.id === assistantTurnId
              ? { ...turn, errorMessage: err instanceof Error ? err.message : "Request failed." }
              : turn
          ),
        }));
      }
    } finally {
      setIsStreaming(false);
      setActiveResponseId(null);
      abortRef.current = null;
    }
  };

  const handleAnswer = async (
    assistantTurnId: string,
    responseId: string,
    req: AgentInputRequest,
    answer: AgentAnswer
  ) => {
    if (!activeThread || isStreaming) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setIsStreaming(true);
    try {
      const res = await fetch("/api/agent/answer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          responseId,
          inputRequestId: req.id,
          answer,
        }),
      });
      await consumeSse(res, activeThread.localId, assistantTurnId);
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        updateThread(activeThread.localId, (t) => ({
          ...t,
          turns: t.turns.map((turn) =>
            turn.id === assistantTurnId
              ? { ...turn, errorMessage: err instanceof Error ? err.message : "Failed to answer." }
              : turn
          ),
        }));
      }
    } finally {
      setIsStreaming(false);
      setActiveResponseId(null);
      abortRef.current = null;
    }
  };

  const handleStop = async () => {
    abortRef.current?.abort();
    if (activeResponseId) {
      fetch("/api/agent/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ responseId: activeResponseId }),
      }).catch(() => {});
    }
    setIsStreaming(false);
    setActiveResponseId(null);
  };

  return (
    <div className="flex h-screen bg-zinc-950 text-zinc-100">
      {/* Sidebar — Conversation History */}
      <aside className="hidden w-72 flex-col border-r border-zinc-800/80 bg-zinc-900/60 md:flex">
        <div className="flex items-center gap-2.5 border-b border-zinc-800/80 px-4 py-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-500 shadow-lg shadow-violet-500/20">
            <Sparkles className="h-4 w-4 text-white" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-white">GoStudio Agent</div>
            <div className="text-[11px] text-zinc-400">fal Agent SDK · V1</div>
          </div>
        </div>

        <div className="p-3">
          <button
            type="button"
            onClick={handleNewChat}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-700/80 bg-zinc-800/80 px-3 py-2 text-xs font-semibold text-zinc-100 transition hover:border-violet-500/60 hover:bg-zinc-800"
          >
            <Plus className="h-4 w-4" />
            New conversation
          </button>
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto px-2 pb-3">
          <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            History
          </p>
          {threads.map((thread) => {
            const active = thread.localId === activeThread?.localId;
            return (
              <div
                key={thread.localId}
                onClick={() => setActiveId(thread.localId)}
                className={`group flex cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs transition ${
                  active
                    ? "bg-zinc-800 text-white"
                    : "text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-70" />
                  <span className="truncate">{thread.title}</span>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteThread(thread.localId);
                  }}
                  className="hidden rounded p-1 text-zinc-500 hover:bg-zinc-700 hover:text-rose-400 group-hover:block"
                  title="Delete conversation"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>

        <div className="border-t border-zinc-800/80 p-3">
          <div
            className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-[11px] font-medium ${
              falConfigured
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-amber-500/30 bg-amber-500/10 text-amber-300"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                falConfigured ? "bg-emerald-400" : "bg-amber-400"
              }`}
            />
            {falConfigured === null
              ? "Checking FAL_KEY..."
              : falConfigured
              ? "fal Agent SDK connected"
              : "FAL_KEY not configured"}
          </div>
        </div>
      </aside>

      {/* Main Chat Area */}
      <main className="flex flex-1 flex-col">
        {/* Top bar */}
        <header className="flex items-center justify-between border-b border-zinc-800/80 bg-zinc-950/90 px-4 py-3 backdrop-blur">
          <div className="flex items-center gap-2.5">
            <span className="text-sm font-semibold text-white">
              {activeThread?.title || "New conversation"}
            </span>
            {isStreaming && (
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-2 py-0.5 text-[11px] font-medium text-violet-300">
                <Loader2 className="h-3 w-3 animate-spin" />
                Agent running
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleNewChat}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-800 md:hidden"
          >
            <Plus className="h-3.5 w-3.5" /> New
          </button>
        </header>

        {/* Setup Banner if FAL_KEY is missing */}
        {falConfigured === false && (
          <div className="mx-auto mt-3 w-full max-w-3xl px-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div>
                <p className="font-semibold text-amber-100">Add FAL_KEY to enable live image &amp; video generation</p>
                <p className="mt-0.5 text-amber-200/80">
                  Create a key at{" "}
                  <a
                    href="https://fal.ai/dashboard/keys"
                    target="_blank"
                    rel="noreferrer"
                    className="underline"
                  >
                    fal.ai/dashboard/keys
                  </a>{" "}
                  (<strong>AGENT</strong> permission preset + small credit), then add{" "}
                  <code className="rounded bg-black/30 px-1">FAL_KEY</code> in{" "}
                  <strong>Vercel Environment Variables</strong> (or{" "}
                  <code className="rounded bg-black/30 px-1">.env.local</code> locally) and redeploy/restart.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-6">
          <div className="mx-auto max-w-3xl space-y-6">
            {activeThread && activeThread.turns.length === 0 ? (
              <div className="pt-10 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-fuchsia-500 shadow-lg shadow-violet-500/25">
                  <Sparkles className="h-6 w-6 text-white" />
                </div>
                <h1 className="mt-4 text-2xl font-bold tracking-tight text-white">
                  What would you like to create?
                </h1>
                <p className="mx-auto mt-2 max-w-lg text-sm text-zinc-400">
                  Describe an image, edit, or short video. The agent clarifies ambiguity when needed, runs generation tasks with live progress, and lets you iterate on results right in the thread.
                </p>

                <div className="mt-8 grid gap-3 text-left sm:grid-cols-2">
                  {STARTER_PROMPTS.map((starter) => (
                    <button
                      key={starter.title}
                      type="button"
                      onClick={() => {
                        if (falConfigured === false) {
                          setPrompt(starter.prompt);
                        } else {
                          handleSend(starter.prompt);
                        }
                      }}
                      className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 transition hover:border-violet-500/50 hover:bg-zinc-900"
                    >
                      <div className="text-xs font-semibold text-violet-300">{starter.title}</div>
                      <p className="mt-1 text-xs leading-relaxed text-zinc-300">{starter.prompt}</p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              activeThread?.turns.map((turn) =>
                turn.role === "user" ? (
                  <div key={turn.id} className="flex justify-end">
                    <div className="max-w-[82%] rounded-2xl rounded-tr-sm bg-violet-600 px-4 py-3 text-sm text-white shadow-sm">
                      <p className="whitespace-pre-wrap">{turn.prompt}</p>
                      {(turn.attachmentUrl || turn.artifactRefId) && (
                        <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-violet-100">
                          {turn.attachmentUrl && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5">
                              <Link2 className="h-3 w-3" /> Reference attached
                            </span>
                          )}
                          {turn.artifactRefId && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5">
                              <Wand2 className="h-3 w-3" /> Refining artifact {turn.artifactRefId.slice(0, 8)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div key={turn.id} className="flex justify-start">
                    <div className="w-full space-y-3 rounded-2xl border border-zinc-800/80 bg-zinc-900/70 p-4">
                      {/* Text Output */}
                      {turn.snapshot?.outputText ? (
                        <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-200">
                          {turn.snapshot.outputText}
                        </p>
                      ) : !turn.errorMessage ? (
                        <div className="flex items-center gap-2 text-xs text-zinc-400">
                          <Loader2 className="h-4 w-4 animate-spin text-violet-400" />
                          Thinking &amp; planning generation steps...
                        </div>
                      ) : null}

                      {/* Live Operations / Progress Cards */}
                      {turn.snapshot?.operations && turn.snapshot.operations.length > 0 && (
                        <div className="space-y-2">
                          {turn.snapshot.operations.map((op) => (
                            <div
                              key={op.id}
                              className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {op.status === "completed" ? (
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                                ) : op.status === "failed" ? (
                                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                                ) : (
                                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-violet-400" />
                                )}
                                <span className="truncate font-medium text-zinc-200">{op.name}</span>
                              </div>
                              <span className="shrink-0 text-[11px] text-zinc-400">
                                {op.progress?.message || op.status.replace("_", " ")}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Rendered Media Artifacts (Images & Inline Videos) */}
                      {turn.snapshot?.artifacts && turn.snapshot.artifacts.length > 0 && (
                        <div className="grid gap-3 sm:grid-cols-2">
                          {turn.snapshot.artifacts.map((art) => {
                            const file = getArtifactFile(art);
                            if (!file) return null;
                            const isVideo =
                              art.media_type === "video" || file.mime_type?.startsWith("video/");
                            return (
                              <div
                                key={art.id}
                                className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950"
                              >
                                {isVideo ? (
                                  <video
                                    src={file.url}
                                    controls
                                    playsInline
                                    className="max-h-80 w-full bg-black"
                                  />
                                ) : (
                                  /* eslint-disable-next-line @next/next/no-img-element */
                                  <img
                                    src={file.url}
                                    alt="Generated output"
                                    className="max-h-80 w-full object-cover"
                                  />
                                )}
                                <div className="flex items-center justify-between gap-2 px-3 py-2 text-[11px]">
                                  <span className="inline-flex items-center gap-1 text-zinc-400">
                                    {isVideo ? (
                                      <VideoIcon className="h-3 w-3" />
                                    ) : (
                                      <ImageIcon className="h-3 w-3" />
                                    )}
                                    {art.media_type || "media"}
                                  </span>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setRefineArtifactId(art.id)}
                                      className="inline-flex items-center gap-1 font-medium text-violet-300 hover:text-violet-200"
                                    >
                                      <Wand2 className="h-3 w-3" /> Refine
                                    </button>
                                    <a
                                      href={file.url}
                                      target="_blank"
                                      rel="noreferrer"
                                      download
                                      className="inline-flex items-center gap-1 font-medium text-zinc-300 hover:text-white"
                                    >
                                      <Download className="h-3 w-3" /> Open
                                    </a>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Pending Questions & Approval Gates */}
                      {turn.snapshot?.pendingInputs && turn.snapshot.pendingInputs.length > 0 && (
                        <div className="space-y-2.5">
                          {turn.snapshot.pendingInputs.map((req) => (
                            <div
                              key={req.id}
                              className="rounded-xl border border-violet-500/30 bg-violet-500/10 p-3 text-xs"
                            >
                              <p className="font-semibold text-violet-200">{req.prompt}</p>
                              {req.kind === "approval" ? (
                                <div className="mt-2.5 flex gap-2">
                                  <button
                                    type="button"
                                    disabled={isStreaming}
                                    onClick={() =>
                                      turn.snapshot &&
                                      handleAnswer(turn.id, turn.snapshot.id, req, {
                                        kind: "approval",
                                        decision: "approve",
                                      })
                                    }
                                    className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                                  >
                                    Approve &amp; Run
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isStreaming}
                                    onClick={() =>
                                      turn.snapshot &&
                                      handleAnswer(turn.id, turn.snapshot.id, req, {
                                        kind: "approval",
                                        decision: "reject",
                                      })
                                    }
                                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 font-semibold text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
                                  >
                                    Reject
                                  </button>
                                </div>
                              ) : (
                                <div className="mt-2.5 space-y-3">
                                  {req.questions.map((q) => {
                                    const draft = questionDrafts[q.id] || { options: [], text: "" };
                                    return (
                                      <div key={q.id} className="space-y-1.5">
                                        <p className="text-zinc-200">{q.text}</p>
                                        <div className="flex flex-wrap gap-1.5">
                                          {q.options.map((opt) => {
                                            const selected = draft.options.includes(opt.id);
                                            return (
                                              <button
                                                key={opt.id}
                                                type="button"
                                                onClick={() =>
                                                  setQuestionDrafts((prev) => ({
                                                    ...prev,
                                                    [q.id]: {
                                                      ...draft,
                                                      options: q.multiple
                                                        ? selected
                                                          ? draft.options.filter((id) => id !== opt.id)
                                                          : [...draft.options, opt.id]
                                                        : [opt.id],
                                                    },
                                                  }))
                                                }
                                                className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                                                  selected
                                                    ? "border-violet-400 bg-violet-500 text-white"
                                                    : "border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-violet-400/60"
                                                }`}
                                              >
                                                {opt.label}
                                              </button>
                                            );
                                          })}
                                        </div>
                                        {q.allow_text && (
                                          <input
                                            value={draft.text}
                                            onChange={(e) =>
                                              setQuestionDrafts((prev) => ({
                                                ...prev,
                                                [q.id]: { ...draft, text: e.target.value },
                                              }))
                                            }
                                            placeholder="Or type your answer..."
                                            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-violet-400"
                                          />
                                        )}
                                      </div>
                                    );
                                  })}
                                  <button
                                    type="button"
                                    disabled={isStreaming}
                                    onClick={() =>
                                      turn.snapshot &&
                                      handleAnswer(turn.id, turn.snapshot.id, req, {
                                        kind: "answers",
                                        answers: req.questions.map((q) => ({
                                          question_id: q.id,
                                          selected_option_ids: questionDrafts[q.id]?.options || [],
                                          text: questionDrafts[q.id]?.text || undefined,
                                        })),
                                      })
                                    }
                                    className="rounded-lg bg-violet-600 px-3 py-1.5 font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
                                  >
                                    Submit Answer
                                  </button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Graceful Error Card */}
                      {turn.errorMessage && (
                        <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-200">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                          <p>{turn.errorMessage}</p>
                        </div>
                      )}

                      {/* Cost / Metadata Footer */}
                      {turn.snapshot && turn.snapshot.phase === "finished" && (
                        <div className="flex items-center gap-3 pt-1 text-[11px] text-zinc-500">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" /> {turn.snapshot.status}
                          </span>
                          {turn.snapshot.estimatedCostUsd !== null && (
                            <span>Est. cost: ${turn.snapshot.estimatedCostUsd.toFixed(4)}</span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )
              )
            )}
            <div ref={scrollEndRef} />
          </div>
        </div>

        {/* Composer */}
        <div className="border-t border-zinc-800/80 bg-zinc-950 p-4">
          <div className="mx-auto max-w-3xl space-y-2">
            {(refineArtifactId || attachmentUrl.trim()) && (
              <div className="flex flex-wrap gap-2 text-xs">
                {refineArtifactId && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-violet-200">
                    <Wand2 className="h-3 w-3" /> Refining artifact {refineArtifactId.slice(0, 10)}
                    <button onClick={() => setRefineArtifactId(null)} className="hover:text-white">
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}
                {attachmentUrl.trim() && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-zinc-200">
                    <Link2 className="h-3 w-3" /> {attachmentKind}: {attachmentUrl.slice(0, 32)}...
                    <button onClick={() => setAttachmentUrl("")} className="hover:text-white">
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}
              </div>
            )}

            {showAttach && (
              <div className="flex flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-900 p-3 sm:flex-row">
                <select
                  value={attachmentKind}
                  onChange={(e) => setAttachmentKind(e.target.value as "image" | "file")}
                  className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200 outline-none"
                >
                  <option value="image">Image URL</option>
                  <option value="file">Video / File URL</option>
                </select>
                <input
                  value={attachmentUrl}
                  onChange={(e) => setAttachmentUrl(e.target.value)}
                  placeholder="Paste public https:// image or video URL to reference/edit..."
                  className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100 outline-none focus:border-violet-500"
                />
                <button
                  type="button"
                  onClick={() => setShowAttach(false)}
                  className="rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
                >
                  Done
                </button>
              </div>
            )}

            <div className="flex items-end gap-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-2 focus-within:border-violet-500/70">
              <button
                type="button"
                onClick={() => setShowAttach((v) => !v)}
                className="rounded-xl p-2 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
                title="Attach reference image or video URL"
              >
                <Paperclip className="h-4 w-4" />
              </button>
              <textarea
                rows={1}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="Describe an image or video to create or edit..."
                className="max-h-36 flex-1 resize-none bg-transparent py-1.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none"
              />
              {isStreaming ? (
                <button
                  type="button"
                  onClick={handleStop}
                  className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-rose-500"
                >
                  <Square className="h-3.5 w-3.5 fill-current" /> Stop
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!prompt.trim()}
                  onClick={() => handleSend()}
                  className="inline-flex items-center gap-1 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-violet-500 disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" /> Send
                </button>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
