# TacticalStrike — Roblox port

This folder is the first native Roblox/Luau implementation. The browser game remains unchanged on `main`; development happens on the `roblox-port` branch.

## Included in phase 1
- Server-owned weapon, ammo, reload, armor, credits, and damage state.
- Server-side raycast hit validation and fire-rate checks.
- First-person client controls, basic crosshair/tracers, recoil, movement spread, crouch, reload, and buy menu.
- Shared weapon balance configuration.

## Open in Roblox Studio
1. Install Roblox Studio and the Rojo plugin/CLI.
2. Open this `roblox` folder as a Rojo project using `rojo serve default.project.json`.
3. Connect the Rojo plugin in Studio and sync.
4. Press Play to test. The server creates the RemoteEvents automatically.
5. For multiplayer testing, use Studio's **Test** tab and start a local server with at least two players.

If you do not use Rojo, create the same instances shown by the folder paths in Explorer and paste each Lua file into the matching Script, LocalScript, or ModuleScript.

## Controls
- WASD: move (Roblox default character controller)
- Mouse: aim
- Left click: fire
- R: reload
- B: open/close buy menu
- Left Ctrl: crouch
- Space: jump

## Next phases
1. Build the three original arenas (Dust District, Frostline, Neon Yard) with safe team spawns and collision.
2. Add team/lobby/round system and replicated player state.
3. Add bots, weapon models/animations, sound, kill feed, scoreboard, and polish.
4. Port account/friends/lobbies to Roblox-native social and matchmaking features rather than carrying over the web login system.

The existing Node.js/Socket.IO server is not used by Roblox clients. Roblox server Scripts own live match state and combat.
