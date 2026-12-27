# LAST LIGHT — Zombie Survival

The browser-based third-person prototype features an expanded ruined city, an animated player character, and zombies that patrol, detect players by sight and sound, investigate, pursue, avoid obstacles, and attack at close range. Attacks reduce player vitality; survive or restart after being overrun. Rendering uses the browser's built-in WebGL API, with no third-party runtime dependencies.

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
- **Drag the mouse** — orbit the camera
- **Mouse wheel** — zoom
- **Escape** — pause / resume

Keep your distance from zombies: running is louder and attracts them from farther away. The prototype is desktop-first; weapons and inventory are not implemented yet.
