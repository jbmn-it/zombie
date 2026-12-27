# LAST LIGHT — Zombie Survival

The browser-based third-person survival game features a ruined city with atmospheric lighting, fog, drifting ash, flickering lamps and fires, animated characters, and synthesized ambient audio and gameplay sound effects. Zombies patrol, detect players by sight, movement, and gunfire, investigate, pursue, avoid obstacles, and attack at close range. Follow a three-step mission—collect 3 supply caches, eliminate 3 wanderers, then reach extraction—while using the minimap and zone map to navigate. Fight back, manage ammunition and medical supplies, and craft medkits from scrap. Rendering and sound use the browser's built-in WebGL and Web Audio APIs, with no third-party runtime dependencies.

## Run

From the repository directory, start Python's built-in static server:

```sh
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

## Controls

- **WASD** or **arrow keys** — move
- **Shift** — sprint
- **Space** — jump
- **Left click** or **F** — fire
- **E** — collect nearby supplies
- **I** — open / close inventory
- **H** — use a medkit
- **M** — open / close the zone map
- **V** — toggle sound
- **Drag the mouse** — orbit the camera
- **Mouse wheel** — zoom
- **Escape** — pause / resume

The field pack contains medkits, rifle ammunition, and scrap. Medkits restore up to 40 vitality; use 2 scrap to craft one. Running is louder and attracts zombies from farther away. Once the supply and threat objectives are complete, the extraction point appears on the map; reach it and press **E** to finish the mission. The game is desktop-first.
