# GoStudio.ai — One-Page Product Engineering Write-Up
**Candidate:** Abhijeet Miskin · B.E. ECE (2027), KLE Technological University  
**GitHub:** https://github.com/abhijeetmiskin · **Email:** abhijeetmiskin24@gmail.com

---

## Version 1 (Shipped Now)
1. Streaming chat thread built on `@fal-ai/client@1.11.0-alpha.4` (`agent.stream()` over SSE).
2. Live operation progress cards (`fal.operation`) + rendered image cards & inline video player (`fal.artifact`).
3. One-click **Refine** iteration referencing previous artifacts zero-copy (`fal.input_artifact`).
4. Interactive clarification & approval cards (`fal.input_request` via `agent.responses.answer()`).
5. Reference image/video URL attachments (`input_image`, `input_file`).
6. Persistent `localStorage` conversation history + Stop/Cancel + clear missing-`FAL_KEY` onboarding.

## Version 2 (Next, Prioritized by User Value)
1. **Local file uploads (drag-and-drop):** Lets non-technical users edit personal photos/videos without finding a public URL.
2. **Saved one-click skills/recipes:** Speeds up repeat workflows (e.g., e-commerce hero shots, ad variations).
3. **Explicit model selector:** Gives users cost/quality/speed control over image and video models.
4. **OpenUI forms for clarifications:** Makes multi-parameter creative briefs faster than free-text replies.
5. **Auth & cloud DB persistence:** Enables cross-device history and shareable project links.
6. **Audio & 3D generation cards:** Completes a multimodal studio once core image/video flows are battle-tested.

---

## User Problems & Scope Decisions
A first-time user opening an AI creative agent faces three immediate friction points: *(1) not knowing what to prompt*, *(2) waiting blindly while slow video models run*, and *(3) losing context when iterating on a result*.

To solve those within a 1–2 day budget, I prioritized **starter prompts**, **live SSE progress cards**, **inline media playback with one-click Refine (`fal.input_artifact`)**, and **interactive `pending_inputs` cards** (so the agent can ask instead of wasting credits on a bad guess). I deliberately cut auth, cloud DBs, and audio/3D because they add infrastructure overhead before improving the core prompt-to-media loop.

## Technical Choices & Error Handling
- **Server-side proxy routes (`/api/agent/stream`, `/answer`, `/cancel`):** Keeps `FAL_KEY` strictly off the client while streaming atomic `AgentResponseView` snapshots over SSE.
- **Alpha SDK verification:** Inspected the installed TypeScript definitions (`@fal-ai/client@1.11.0-alpha.4`) directly to handle `fal.conversation_id`, `pending_inputs`, `fal.operation`, and `artifacts` without guesswork.
- **Graceful failure states:** Missing `FAL_KEY` displays an onboarding banner (no crash); API/credit/timeout errors render inline error cards; Stop cancels both local SSE observation and server execution.

## What I Learned
Using atomic response snapshots (`AgentResponseView`) makes stateful streaming UIs dramatically simpler and less bug-prone than stitching manual token deltas. In the next iteration, I would add local file uploads via `fal.storage.upload()` and surface per-artifact version comparisons side by side.
