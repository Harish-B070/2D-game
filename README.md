# Ruins Mapping

A static, canvas-based exploration game built with HTML, CSS, JavaScript, and the Web Audio API. It has no build step or external runtime dependencies.

## Run locally

Open `index.html` in a modern browser, or serve this folder with any static file server.

## Deploy with GitHub Pages

1. Push the repository to GitHub.
2. Open the repository's **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**.
4. Select the `main` branch and `/(root)` folder, then save.
5. Wait for the Pages deployment to finish. The site URL is shown on the Pages settings screen and normally follows `https://<owner>.github.io/<repository>/`.

The entry page and its CSS/JavaScript use relative paths, so the game works from a repository subpath without a build or path configuration.

## Controls

- Move: WASD or arrow keys
- Scan nearby tiles: Space
- Use a pressure-plate switch: E
- Clear a planned route: C
- Plan a route: right-click and drag on the map
- On-screen movement/actions: enable **Touch Controls** in Settings

Settings, unlocked levels, achievements, scores, and in-progress saves are stored in the browser's local storage for the deployed site origin.
