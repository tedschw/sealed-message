# Application flow diagram

Edit `application-flow.mmd`, then regenerate `../public/docs/application-flow.svg`. The README embeds the static SVG so it works without Mermaid support. The local preview serves it at <http://127.0.0.1:5173/docs/application-flow.svg> after `npm run build`.

To regenerate using the existing Playwright dependency and a local Chrome installation:

```sh
npm install --prefix /tmp/sealed-message-diagram-tools --ignore-scripts --no-audit --no-fund mermaid@12.4.1
MERMAID_BUNDLE=/tmp/sealed-message-diagram-tools/node_modules/mermaid/dist/mermaid.min.js node scripts/render-diagram.mjs
npm run build
```

Run these commands from `sealed-message/`. Set `CHROME_PATH` if Chrome is installed somewhere other than `/opt/google/chrome/chrome`. Mermaid is used only to generate the image; viewing it requires no scripts, plugins, network access, or extra application dependencies.
