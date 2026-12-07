# Hiya 👋 – talk to strangers (text + video, no login)

## Run on your PC
1. Install Node.js (LTS) from nodejs.org
2. Open terminal in this folder:
   ```
   npm install
   npm start
   ```
3. Open http://localhost:3000 in **two browser tabs** and press Video/Text in both – they will match.
   (On localhost country shows "Unknown" because your IP is local. It works on a real server.)

## Put it online (free options)
Render.com / Railway.app / Fly.io: upload this folder to GitHub, create a "Web Service", build command `npm install`, start command `npm start`.
Camera/mic only work on **HTTPS** (these hosts give HTTPS automatically).

## Better connection rate (recommended before launch)
Some mobile networks/offices block direct peer-to-peer video. Add a TURN server
(e.g. Metered.ca free tier, or Twilio) and set env var:
`ICE_SERVERS='[{"urls":"stun:stun.l.google.com:19302"},{"urls":"turn:YOUR_HOST","username":"U","credential":"P"}]'`

## Safety built in
- 18+ confirmation required before chatting
- Message flood protection, no chat logs stored
- Before going public, add stronger moderation (AI nudity detection, Terms/Privacy pages, report review). Random video chat sites get abused quickly.

## Scaling
One small server handles a few thousand users (video is peer-to-peer). For more, use the socket.io Redis adapter.
