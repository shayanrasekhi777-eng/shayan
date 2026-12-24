# MR-SOUL Chat

A standalone Persian-first React chat workspace powered by DeepSeek through Vercel AI Gateway.

## Stack

- React 19.3
- Vite 8
- TypeScript 7
- Vercel Node Function at `/api/chat`
- Vercel AI Gateway model: `deepseek/deepseek-v4.1-flash-1214`

## Run locally

```bash
npm install
npx vercel link
npx vercel env pull .env.local
npx vercel dev
```

Use the Vercel team and project created for this app when linking. Vercel OIDC is read on the server for each request. Do not copy tokens into browser code or commit environment files.

For the Vite-only UI without the serverless API, run `npm run dev`; chat requests require `vercel dev` so that `/api/chat` is available.

## Deploy

The Vercel project should use this directory as its Root Directory:

`mr-soul-chat`

Build command: `npm run build`  
Output directory: `dist`  
Node.js: `24.x`

## Security notes

- The browser never receives an AI Gateway credential.
- The API validates roles, message count, model ID, and payload size.
- Prompt training is disallowed per request through AI Gateway.
- The Vercel deployment should remain protected by the team's SSO/deployment protection. Add application-level authentication and a durable rate limiter before making the endpoint public.
- Zero Data Retention is not requested by this app. Vercel documents ZDR eligibility separately from prompt-training restrictions; on Hobby it requires purchased AI Gateway credits or an active Token Pass.
- Chat history is stored in this browser's local storage. There is no cross-device sync or server-side account system.

## Integration boundary

This project is not an embedded copy of ChatGPT and cannot access ChatGPT's private session, internal model runtime, or private connectors. It is an independent chat interface that can call models and APIs for which this Vercel team has access.