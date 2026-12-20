# Rambling Walker

[Open Rambling Walker on GitHub Pages](https://danthornendr.github.io/Rambling-Walker/)

This mobile walking tracker is a modern reimplementation of the original 2013 Rambling Walker application by Daniel John Thorne (DanThorneNDR). **GitHub Pages is the only supported public entry point.** The React app runs entirely in the browser. There is no API, login, database, or cloud sync.

## Walking with the map

- On **Discover**, use the arrows to rotate the 3D hiker without requesting location access. Choose **Customise** to change the avatar's gender, skin tone, hair, hat, jacket, trousers and boots. Changes apply to the preview and map marker and are saved in this browser. **Reset hiker** restores the original appearance.
- Choose **Map → My location** for one GPS fix without recording. The blue oval under the hiker marks the last known position.
- During movement the map hiker faces the direction of travel when GPS supplies a valid heading. Otherwise it uses a fixed pose, not a compass bearing. Animation stops on signal errors, accuracy worse than 100 metres or five seconds without a new fix.
- Choose **Track → Start walk** and allow location access. The hiker moves with GPS updates and swings its arms and legs when movement is detected. The device's reduced motion preference disables the animation.
- Pause to stop recording, resume to continue, or finish and save the walk. Keep the app open: browsers can suspend GPS in the background. An interrupted walk with a saved GPS fix reopens paused.
- Use **History** to view, delete, share, import GPX, or export GPX or GeoJSON. Export before clearing site data or changing devices.

Walks, drafts, favourites, notes and theme are stored in this browser. Anyone using the same browser profile can access them. Other sites on the same GitHub Pages origin share browser storage. Tracks are not uploaded; sharing or exporting can disclose precise locations. OpenStreetMap receives requests for tiles covering the visible area. The app shell can reopen offline after installation, but map tiles require internet access. Follow the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/).

Search **Find a trail** for **Wales** or a starting place, then filter by area, difficulty or distance. **View details** opens an area map and a link to the official guide from Eryri National Park, the National Trust or Ceredigion County Council. Distances, grades and times come from those guides where published. Constitution Hill has no listed grade or time. Ullswater remains an example awaiting verified data.

Search by local sight or facility name, or select several **Facilities** to require all of them. **Clear facilities** keeps your other filters. **View details** lists what to see and where to find facilities. Listings are bundled with the app, not live availability; check opening times and transport before leaving. The animated card landscapes and guide transitions respect reduced motion.

The Welsh maps show the surrounding area, not a verified track or start marker. Check the official guide, weather and access before leaving. GPS and maps can be inaccurate and are not a substitute for suitable navigation equipment.

## Historical files

[`archive/2013/`](archive/2013/) preserves the original PNG artwork, editable GIMP files, PHP and JavaScript, editor backups and sample data. The header uses `applogo.png` and the home page landscape uses `background_banner.png`. Vite bundles these two images without publishing the rest of the archive to Pages.

The archived stylesheets (`base.css`, `mobile.css` and `computer.css`) retain the author credit with contact emails removed. The landscape reuses the original banner green (`#78a760`) from `base.css`. The app does not load the old stylesheets because they target the original page layout and reference missing images.

The old map code depends on Google Maps and local services. The `.json` files are empty or contain JavaScript expressions, not verified routes. Keep them as references rather than importing them into the tracker.

## Publishing

1. In **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**. Use the default Pages domain and HTTPS.
2. Merge to `main` or run **CI** manually on `main`. The workflow builds, tests and audits the app, then publishes only `dist/` to the `github-pages` environment. Pull requests do not deploy.
3. Open the Pages URL above and grant location access when prompted. Production builds redirect other origins to that URL. This is a navigation guard, not access control over public source files.

## Contributor checks

Use Node.js 24 and run `npm ci`, `npm test`, `npm run build` and `npm audit`. `npm run dev` is for local development only. Vite uses the `/Rambling-Walker/` project path in development and production. If the repository is renamed, update the base in `vite.config.ts`, the Pages URL in `src/client/main.tsx` and this README together.
