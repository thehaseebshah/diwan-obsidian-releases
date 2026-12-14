# Diwan

Diwan is an Obsidian plug-in for encrypted vault sync through Cloudflare R2. It also includes Rozgo date suggestions and a Recent Files sidebar.

## Set up a new device

1. [Install Obsidian](https://obsidian.md/download) on a trusted computer or Android device.
2. [Download Knowledge.zip](https://github.com/thehaseebshah/diwan-obsidian-releases/releases/latest/download/Knowledge.zip) and extract it to a new location. Keep the hidden `.obsidian` folder. Never extract over an existing vault.
3. In Obsidian, choose **Open folder as vault** and select the extracted **Knowledge** folder containing `.obsidian`. Trust the vault if you recognise the source. Check that **Diwan** is enabled under **Settings → Community plugins**.
4. Open **Settings → Diwan → Sign in with GitHub** for the hosted vault. For your own R2 bucket, choose **Use a setup link** from a connected device. Leave Obsidian open until the initial download finishes.

The archive contains only Diwan and its enablement list. Signing in downloads a local copy of your notes. This installation does not automatically update. For manual updates, close Obsidian and replace only `main.js`, `manifest.json`, and `styles.css` in `.obsidian/plugins/diwan-livesync-r2/` with the [latest release files](https://github.com/thehaseebshah/diwan-obsidian-releases/releases/latest). Existing BRAT users can continue tracking this repository.

## Release packaging

Publish a GitHub release with the three plug-in assets and a tag matching the manifest version. The **Package Knowledge vault** workflow attaches `Knowledge.zip`. For a missing archive, run the workflow manually with the release tag. If another workflow publishes using GitHub's built-in `GITHUB_TOKEN`, it must explicitly dispatch this workflow after uploading the assets because GitHub suppresses downstream release events for that token.

## Source

The source for the Obsidian plug-in is in [source](source/). Build it with Node 22 by running `npm ci` and then `npm run build` from that directory. The install files are `main.js`, `manifest.json`, and `styles.css`. Each GitHub release is tagged against its source snapshot.

The combined plug-in is available under [GPLv3](LICENSE). See the [original MIT notice](LICENSE-DIWAN-MIT), the [Recent Files attribution](source/vendor/recent-files/README.md), and the [Rozgo notice](ROZGO-LICENSE). The [Rozgo editor source](third-party/rozgo-editor-source.tar.gz) corresponds to the bundled resolver.
