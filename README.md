# LAST LIGHT — Zombie Survival

The browser-based third-person survival game features a ruined city, an animated player character, scavengable supplies, and zombies that patrol, detect players by sight and sound, investigate, pursue, avoid obstacles, and attack at close range. Fight back, manage ammunition and medical supplies, craft medkits from scrap, and clear the zone. Rendering uses the browser's built-in WebGL API, with no third-party runtime dependencies.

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
- **Drag the mouse** — orbit the camera
- **Mouse wheel** — zoom
- **Escape** — pause / resume

The field pack contains medkits, rifle ammunition, and scrap. Medkits restore up to 40 vitality; use 2 scrap to craft one. Running is louder and attracts zombies from farther away. The game is desktop-first.
