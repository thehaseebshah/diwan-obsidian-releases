# Diwan

Diwan is an Obsidian plug-in for encrypted vault sync through Cloudflare R2. It also includes Rozgo date suggestions and a Recent Files sidebar.

To install Diwan or receive updates on Android and desktop, add `thehaseebshah/diwan-obsidian-releases` to BRAT and track the latest release. Enable updates at startup in BRAT.

## Source

The source for the Obsidian plug-in is in [source](source/). Build it with Node 22 by running `npm ci` and then `npm run build` from that directory. The install files are `main.js`, `manifest.json`, and `styles.css`. Each GitHub release is tagged against its source snapshot.

The combined plug-in is available under [GPLv3](LICENSE). See the [original MIT notice](LICENSE-DIWAN-MIT), the [Recent Files attribution](source/vendor/recent-files/README.md), and the [Rozgo notice](ROZGO-LICENSE). The [Rozgo editor source](third-party/rozgo-editor-source.tar.gz) corresponds to the bundled resolver.
