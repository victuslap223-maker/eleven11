<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/2b80d3c8-a3d4-4b66-a3c4-0910655a32fc

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Production deployment

- Deploy `server.ts` as a persistent Node.js service that supports Socket.IO/WebSockets. A static-only frontend host cannot serve the chat socket.
- Configure `MONGODB_URI` on the server to use a persistent MongoDB database shared by the chat service. The embedded database is for local/preview use and loses data when its process stops.
- Set `FRONTEND_ORIGINS` on the server to the exact deployed frontend origin(s), comma-separated.
- If the frontend is hosted separately, set `VITE_CHAT_SERVER_URL` to the public HTTPS origin of the chat service **before building** (`npm run build`), then redeploy the frontend. Leave it blank only when the frontend and server use the same origin.
- Verify the chat service at `/api/health`; it should report `"ok": true` and `"database": { "connected": true, "mode": "external" }`.

Friend search accepts either an exact username (case-insensitive) or a friend ID. Both clients must connect to the same deployed chat service and database for lookup to work across users.
