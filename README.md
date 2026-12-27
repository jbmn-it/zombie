# LAST LIGHT — Zombie Survival

Phase 1 is a playable, browser-based third-person game prototype. It includes a low-poly ruined city, an animated player character, wandering zombies, a follow camera, and keyboard movement. Rendering uses the browser's built-in WebGL API; there are no third-party runtime dependencies.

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

The prototype is desktop-first. Combat, inventory, and survival systems are not part of Phase 1.
