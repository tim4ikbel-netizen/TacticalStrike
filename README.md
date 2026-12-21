# TacticalStrike

Browser-based multiplayer tactical FPS prototype.

## Run locally
```bash
npm install
npm start
```
Open http://localhost:3000 in two browser windows to test multiplayer.

## Features
- Account registration/login with bcrypt password hashes
- Live rooms, friend requests, room invites and Socket.IO presence
- Three.js first-person arena, keyboard movement, mouse look and hitscan shooting
- Practice mode with server-simulated bots
- Responsive lobby and graphics settings

## Notes
This is an early playable prototype, not a finished competitive shooter. The account store currently uses a local JSON file; Render's free filesystem is ephemeral. Before relying on persistent accounts, connect a managed database (PostgreSQL) and move account/friend data there. 60 FPS is a target, not a guarantee; it depends on device/browser and graphics settings.
