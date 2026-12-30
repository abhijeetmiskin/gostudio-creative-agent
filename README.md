# GoStudio.ai — AI Creative Agent (fal Agent SDK)

A chat-based AI creative agent web app built with **Next.js (App Router, TypeScript, Tailwind CSS)** and the **fal Agent SDK (`@fal-ai/client@1.11.0-alpha.4`)** for creating and iterating on images and videos.

---

## Version 1 (Shipped Live Now)
- **End-to-end streaming chat** via SSE (`/api/agent/stream`) calling `agent.stream()` with `on_ambiguity: "ask"`.
- **Live task progress cards** showing real `fal.operation` states (`queued`, `in_progress`, `completed`, `failed`).
- **Media artifact cards** rendering generated images and an inline HTML5 video player, plus **zero-copy "Refine" button** (`fal.input_artifact`) and direct open/download.
- **Interactive clarifications & approvals** handling `fal.input_request` (`pending_inputs`) via `/api/agent/answer`.
- **Reference media URL attachment** (`input_image` / `input_file`) so users can pass existing images/videos to edit or reference.
- **Conversation history** persisted in `localStorage` (list, reopen, start new, delete) + graceful missing-`FAL_KEY`/error banners and Stop/Cancel support (`/api/agent/cancel`).

## Version 2 (Planned Next, in Priority Order)
1. **Direct file uploads (drag-and-drop)** — lets users edit local photos/videos without hosting them on a public URL first.
2. **Saved one-click skills / prompt recipes** — eliminates retyping recurring creative briefs (e.g., product shots, social reels).
3. **Model selector for image & video** — gives power users explicit control over speed, style, and generation cost.
4. **OpenUI structured forms** for agent questions/approvals — reduces multi-turn friction on complex creative briefs.
5. **User authentication + cloud persistence** — lets creators sync history and share gallery links across devices.
6. **Audio & 3D artifact rendering** — expands the creative canvas beyond images and video.

---

## Environment Variables
Create `.env.local` (see `.env.example`):

```bash
FAL_KEY=your_fal_agent_api_key_here
```

> Generate a key at https://fal.ai/dashboard/keys using the **AGENT** permission preset and add a small test credit.

## Setup & Run Locally

```bash
npm install
cp .env.example .env.local   # add your FAL_KEY
npm run dev
```

Open `http://localhost:3000`.

## Production Build

```bash
npm run build
npm start
```

## Write-Up
See [`WRITEUP.md`](./WRITEUP.md) (and `GOSTUDIO_WRITEUP.pdf`) for the one-page product engineering write-up.
