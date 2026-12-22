# Occupied!

A short browser game (35-second base urgency, 45-second maximum active round) about the very real problem of sharing one bathroom. Knock, read activity cues, and negotiate before nature wins. Win by getting the door open before your urgency fills; preserve goodwill for a better score.

The opening introduces Rohan, your roommate in the only bathroom. Start, knock once, then tap a short dialogue choice. New choices appear when his activity changes; used approaches are disabled. Typing your own negotiation is optional under “Say something else”. The compact mobile view keeps the scene, countdown, next-action prompt, and choices together. A door-progress bar and a visible mood label explain consequences without a rules panel.

## Run locally

Requires Node.js 22 or newer. No dependencies or install step.

```sh
npm start
```

Open http://localhost:3000. Without an API key the game runs in clearly labeled **scripted practice** mode. The server reports its mode at startup; the game labels the response source after your first negotiation.

For live AI, copy `.env.example` to `.env`, set `GEMINI_API_KEY`, and restart. `GEMINI_MODEL` defaults to `gemini-3.5-flash-lite`; you can choose a compatible Gemini model supporting structured outputs. Never put your key in `public/` or commit `.env`.

Get the key from [Google AI Studio](https://aistudio.google.com/api-keys). Paste it after `GEMINI_API_KEY=` in the project-root `.env` file, not in `.env.example`. On a deployed site, set the same variable in your hosting dashboard and redeploy. The integration follows [Gemini's structured output documentation](https://ai.google.dev/gemini-api/docs/structured-output).

```sh
npm test
npm run build
```

## Deploy to Vercel

1. Push this project to your public hackathon repository.
2. Import the repository into Vercel. Use **Other** as the framework preset. `vercel.json` sets the build command and static output folder; `api/negotiate.js` becomes the server-side function.
3. Set `GEMINI_API_KEY` in the project's environment variables. Optionally set `GEMINI_MODEL`.
4. Deploy. If changing environment variables later, redeploy.
5. Open the deployment URL, play a round, and send a negotiation. Confirm the badge says **AI ROOMMATE**. A static-only host will not provide the negotiation endpoint.

Alternatively deploy as a Node web service: build `npm run build`, start `npm start`, set the key in the host environment. The server binds `0.0.0.0` and respects `PORT`.

## What AI does

Rohan's captions are also spoken with the browser's installed text-to-speech voices. Enable sound to hear them; “Hear Rohan” replays the current line. Speech follows the sound toggle, lowers background effects while active, and is canceled on a new reply, restart, or hidden tab. It requires no additional API key or TTS request. Voice quality and availability depend on the browser and operating system; captions remain available if speech fails.

The server sends a bounded state summary, the player's message, and up to six recent dialogue entries to the Gemini Interactions API. Structured output classifies the argument and supplies one sentence of roleplay. Game code, not the model, computes seconds saved, patience, scoring, stage transitions, and victory. Stage labels and all important feedback are visual; sound starts on the Start click (subject to browser permission), can be muted, and remembers your preference. Shower noise, a hair dryer, phone tones, knocks, and endings are synthesized locally with Web Audio; no audio assets or APIs are needed. Ambient sound pauses during negotiations and while the tab is hidden.

The entire simulation pauses during negotiation. The first provider attempt gets 4 seconds. A transient timeout, network error, 429, 5xx, or invalid/incomplete response gets one retry (up to 4.5 seconds), with a short bounded backoff. Credential and request errors do not retry. The browser allows 11 seconds in total, and Vercel allows 15 seconds, so it does not cancel a server retry. Slow responses show a paused-state explanation after 1.8 seconds. Late results cannot change a restarted round. Failures restore the message allowance and apply no effect. Five total requests per round cap retry pauses. Live AI failures are labeled connection fallback, **not** silently replaced with scripted successes.

The keyless practice classifier is deliberately simple keyword matching. It is not AI and cannot understand arbitrary arguments. Add a key to demonstrate semantic negotiation.

## Balance

- Base urgency fills in 35 seconds; missed waves accelerate it. Holding buys relief, but active play ends by 45 seconds. Occupant exit starts at 48 seconds. Waiting or holding alone loses.
- Two hallway tricks per run: mistakes consume a trick too, so you cannot mash every prop.
- Wait 3s advances to the next decision without skipping active urgency waves or requests.
- Waves start at 5–6 seconds, a bathroom request appears at 8 seconds, and knock recovery is 2 seconds.
- Three messages; distinct arguments can save at most 24 seconds in total.
- Activity arguments fail during showering and become stronger as activity changes.
- First three loud knocks each save 3 seconds and cost 18 patience; rapid knocks have extra social cost.
- Zero patience adds a one-time 10-second delay.
- Positive play can win without loud knocking. The engine tests verify these paths.

## Prototype limits

Scores, records, and simulation are local and can be edited by players; there is no competitive leaderboard. Browser storage can be cleared and does not sync across devices. The endpoint has a best-effort in-memory per-IP limiter, which is not shared across serverless instances. Configure provider spending limits and platform-level rate limits for broad public traffic. State sent by clients is untrusted and bounded, not server-authoritative. No persistent chat history is stored by the app; messages are sent to the model provider with `store: false`.

AI quality, availability, and response time depend on provider and network conditions; the retry budget improves resilience but cannot guarantee availability. Validate the live model on your deployed site before recording. Local automated tests mock provider output and do not establish live latency or fun.

Fonts load from Google Fonts with local system fallbacks. All hallway graphics are CSS; no image assets needed. On a hidden browser tab, gameplay pauses rather than causing an unseen accident.

## Demo outline (90 seconds)

Explain the shared-bathroom problem. Start a round, knock gently, and express an urgent need. Point out the visible shower-to-getting-ready cue; make a relevant second request. Show the bounded gameplay effect and AI badge. Show the cartoon accident ending or a successful escape, then the replay and local score.
