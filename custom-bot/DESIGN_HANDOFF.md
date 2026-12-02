# NovaLab Design-Handoff (aktualisiert)

Das produktive React-Frontend unter `src/` nutzt jetzt `NovaDesign.tsx`, die NovaLab-Neon-Erweiterung in `src/style.css` und 24 modulbezogene SVG-Banner plus Logo in `public/art/`. Die alte `docs/`-Vorschau bleibt als historische Referenz. GitHub Pages muss den Vite-Build per GitHub Actions veröffentlichen, nicht `/docs`.

Die Grafiken sind eigenständige SVG-Interpretationen der generierten Designbilder; keine pixelgenaue Raster-Reproduktion. Das frühere Original-Banner-Paket ist nicht in dieses Repository übertragen worden. Keine echten Videoclips; Animationen per CSS mit reduced-motion-Unterstützung. Mobile Schnellnavigation und responsiver Editor sind implementiert; eine echte visuelle Browserabnahme steht noch aus. Das Dashboard bleibt hinter der echten Discord-/Supabase-Berechtigung, es existiert kein Auth-Bypass zum Anzeigen von privaten Daten.
