# CCD App Store

The app registry for **CCD** — the [Agent CLI Hub](https://github.com/JaekunE2/agent-cli-hub) (`ccd`). Every app here is
an **add-on for CCD**, never a standalone product: it declares the CCD version (and any CCD plugins) it needs, opens
inside the hub, and uses the hub's own services instead of shipping its own:

| needs | uses |
|---|---|
| a screen | a hub view / sidebar entry, or its web page served **under the hub's URL and token** (`/app-<id>/<token>/`) |
| commands | `ccd <command>` from its hub plugin, and `ccd apps …` to manage it |
| a GPU | the hub's GPU queue (`ccd gpu run`) |
| an LLM | `ccd llm` / `ccd gpt` |
| timers, approvals | the hub's timers and approval requests (the control bot buttons) |
| settings | the hub's app settings, filled in at install time |
| start / stop | the hub's app actions; the hub starts a stopped web app when you open it |

Apps are not stored here: each author publishes an app in **their own GitHub repository**. This repository keeps
only the list (`docs/catalog.json`), the store website (`docs/`, GitHub Pages) and the checks that add new apps.

```
docs/catalog.json        the registry (what every hub reads)
docs/index.html …        the store website: browse, app pages, "register your app"
.github/ISSUE_TEMPLATE/register-app.yml   the registration form
.github/workflows/register.yml            issue → validate → pull request that adds the app
scripts/validate.js      the check (also runs locally: node scripts/validate.js <repo | folder>)
scripts/add-entry.js     merges a validated entry into the catalog
scripts/local-catalog.js catalog.local.json for trying unpublished app repos (gitignored)
```

## Install an app (users; CCD installed)

```
ccd apps source add https://jaekune2.github.io/ccd-app-store/catalog.json   # once: this registry
ccd apps search 3d
ccd apps info "P3D Studio"                    # source, version, SHA-256, what it installs and runs, its settings
ccd apps install "P3D Studio" --set P3D_DATA_DIR=<your data folder>
ccd apps ls | update <app> | remove <app> | open <app>
ccd apps install https://github.com/owner/app # straight from an app repository
```

Or in the hub: **Apps → 앱 스토어** (browse, app pages, 내 앱, 앱 등록; **소스** to add this registry).

1. Before anything runs, the hub shows the **source repository, version/tag (or commit), SHA-256**, the CCD version
   it **requires**, the **settings** it needs and **what it installs or runs**: setup/stop/uninstall scripts,
   commands, ports, folders, hosts, and any hub plugin (server routes, sidebar views, `ccd` commands).
2. Fill in the settings and press **Install** (or pass `--set`). Settings stay in your hub's app registry; they never
   go into the package or back to the repository. Apps whose requirement your hub does not meet are hidden and refused.

Installed apps live in the hub's data folder (`hub/data/store-apps/package-*/`) and their commands run there.
**내 앱** (My apps) opens, updates, stops, changes settings of, or uninstalls them. Uninstall runs the app's
`uninstall.ps1`, removes its hub plugin and its folder; data folders you chose in the settings are kept.

## Safety model

- Nothing runs until you press Install. Setup scripts run **inside the app's own folder**, with the settings you entered.
- The hub downloads the release ZIP, checks GitHub's SHA-256 (and the registry's `sha256` when listed), and refuses a
  release that changed between review and install. Local packages show their git commit and whether they have
  uncommitted changes.
- "Verified" means the registry check passed (manifest, release ZIP, SHA-256, no obvious private data). It is **not
  a code review**: read what an app runs before installing it, as the install page shows.
- An app that carries a **hub plugin** extends the hub itself (routes behind the hub token, UI, `ccd` commands). It
  is copied to `hub/local/plugins/<id>/` and loads on the next hub restart; uninstalling removes it. Treat it like
  installing an editor extension.

## Private apps

An app does not have to be public. Keep it in a private GitHub repository and list it in a catalog file that only
your hubs read, for example `hub/local/app-catalog.private.json` (the `hub/local` folder is never committed):

```json
{ "registry": { "name": "My private apps" },
  "apps": [{ "id": "my-app", "name": "My App", "repo": "https://github.com/me/my-private-app", "asset": "my-app.zip", "private": true }] }
```

`ccd apps source add <that file>` (or Apps → 앱 스토어 → 소스). For `"private": true` entries the hub reads the release and
downloads the ZIP with **your own** GitHub token — `CCD_GITHUB_TOKEN` / `GITHUB_TOKEN`, `hub/secrets/github-token.txt`,
or the `gh auth login` session — sent only to `api.github.com`. A local folder works as well (`"repo"` set to the folder path).
Private apps never appear in this registry.

## Publish an app (authors)

1. Make a repository with `app.json` at the top (format below), an `icon.svg`/`icon.png`, 1-3 images in
   `screenshots/`, a `README.md` (shown on the app page) and a `CHANGELOG.md` (its first `## ` section is shown as
   "what's new").
2. Add `.github/workflows/release.yml` (copy it from any of the reference apps) and push a tag `v1.0.0`: it attaches
   `<id>.zip` to the release. GitHub records the ZIP's SHA-256.
3. Try it locally first: `node scripts/validate.js <folder of your app>`, then add the folder as a source in your hub.
4. Register: use **앱 등록** on the website or in the hub (it checks the repo, then opens the prefilled issue), or open
   a *Register an app* issue here. The Action validates the release and opens a pull request; a maintainer merges it.

Share without the registry: anyone can add your repository URL as a source in their hub.

## Apps that add features to CCD: Plugin API v1

An app may carry a **hub plugin** (`"hubPlugin": "plugin"`) that adds server routes, a sidebar view, `ccd`
commands or hooks to CCD. To keep every hub stable when several such apps are installed, a store plugin is written
against a versioned API and may use only its documented hook points:

```json
// plugin/plugin.json
{ "id": "my-app", "name": "My app", "apiVersion": 1, "requires": { "ccd": ">=1.0.0" },
  "server": "server.js", "cli": "cli.js", "scripts": ["ui.js"],
  "commands": ["myapp"], "legacyApi": [], "routes": ["/api/plugins/my-app/..."] }
```

| hook point | rule |
|---|---|
| server routes | `/api/plugins/<id>/…` (after the hub token check) and `/plugins/<id>/…` only — `api.routeBase`; core, upstream and other plugins' routes are unreachable |
| sidebar / views | browser scripts: `HubPlugins.register({ id: '<id>', nav, views })`; CSS selectors start with `.<id>` / `#<id>` / `[data-plugin="<id>"]` |
| commands | `ccd <id> …` and declared aliases; never a core command or another app's |
| hooks | `remoteUrls`, `calendarSources`, `gpuRunCheck`, `gpuRunRemote`, `gptFallback` |
| settings / data | `api.settings` (the app's install settings), `api.dataDir` = `hub/data/plugins/<id>` |
| English text | the plugin's own `i18n/en.json` (Korean → English) |
| lifecycle | `setup.ps1` (install, upgrade), `start` / `stop` actions, `stop.ps1`, `uninstall.ps1`; `renamedSettings` migrates settings on upgrade |

The hub refuses an app whose `requires.ccd` or plugin `apiVersion` it does not support (store and loader both say
why), contains faults (a plugin that fails to load is reported and skipped; one whose routes keep throwing is switched
off; the hub keeps running), and removes the plugin with its app. Hook changes keep the old form for one minor version
(`legacyApi` route prefixes work the same way) with a deprecation warning. No patching or editing of CCD's own files.

Before registering, run CCD's contract test on your app:

```
cd <ccd>/hub
CCD_APP_DIRS="<folder of your app>" node --test tests/plugin-api.test.js
```

## Package format (`app.json`)

| key | meaning |
|---|---|
| `id`, `name`, `version`, `description`, `usage`, `purpose` | identity and the texts the hub shows |
| `requires` | **required**: `{ "ccd": ">=1.0.0", "plugins": ["web-apps"] }` — the CCD version range and hub plugins the app needs |
| `type` | `url` (a local web app the hub serves under its URL and token: `entryUrl` on loopback), `report` (HTML/JSON outputs: `outputs`), `command` |
| `entryUrl` | for `url` apps; `{{SETTING}}` is replaced by the setting's value, e.g. `http://127.0.0.1:{{PORT}}/` |
| `settings` | `[{ key, label, type: text\|path\|url\|number\|bool\|secret, default, required, description }]` — machine- or person-specific values the user fills in at install time; commands get them as environment variables. Defaults may use `{{APP_DIR}}` / `{{HUB_DIR}}`. |
| `actions` | buttons: `{ id, label, kind: command\|agent\|pipeline, cmd, prompt, timeoutSec }`; commands run in the app folder. An action `stop` is offered in *My apps*. |
| `hubPlugin` | a folder in the package holding a hub plugin written for Plugin API v1 (above): `plugin.json` + `server.js` / `cli.js` / browser scripts. The hub copies it to `hub/local/plugins/<id>/` with `settings.json` (the app's settings). `plugin.json` `routes` (documentation) and `provides` (e.g. `{"researchHarness": "${HARNESS_DIR}"}`) are shown on the app page. |
| `setupTimeoutSec` | time allowed for `setup.ps1` (default 300) |
| `keepOnUpdate`, `renamedSettings` | folders carried into the new version; settings renamed by an upgrade (`{ "OLD": "NEW" }`) |
| `store` | `{ tagline, category, icon, screenshots }` for the store pages |

Lifecycle scripts (all optional, run with the settings as environment variables plus `HUB_DIR`, `HUB_APP_ID`,
`HUB_APP_DIR`): `setup.ps1` (on install and update), `stop.ps1` (before an update), `uninstall.ps1` (before removal).

An update installs the new release into a fresh folder and removes the old one. Folders listed in
`"keepOnUpdate": [".venv", "data"]` are moved over first (keep environments and app-local state there); data the
user must never lose belongs in a folder chosen in the settings, outside the app folder.

Categories: `연구·자동화` (research & automation), `3D·디지털트윈` (3D & digital twins), `연동·서버` (integrations &
servers), `생산성·관리` (productivity).

## Catalog entry (`docs/catalog.json`)

`{ id, name, author, tagline, description, category, tags, repo, asset, ref, sha256, icon, screenshots, updated,
added, installs?, featured?, requires, verified, draft? }`. `draft: true` hides an entry from hubs (listed before its first
release). `installs` is shown only when the registry actually has a number; there are no ratings.

## Reference apps

P3D Studio (3D viewer and point-cloud editor), Autonomous Research (research harness), File Cleanup (two-stage trash
with approvals), Call Digest (call recordings to a daily digest). They were listed as drafts until their repositories were
published.

## License

MIT (see LICENSE). Each listed app has its own license in its repository.
