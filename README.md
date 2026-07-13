<p align="center">
  <img src="logo.png" alt="lazyreq" width="120" />
</p>

<h1 align="center">Lazyreq for VS Code & Cursor</h1>

Run HTTP requests straight from `.lreq` files — the plain-text API collection format of the [lazyreq CLI](https://github.com/2yuri/lazyreq).

## Features

- **▶ Run Request** — a CodeLens above every request; the response streams into the "LReq Runner" output panel.
- **$ Copy as curl** — generates the equivalent `curl` command (variables, auth hooks and signatures fully resolved) and copies it to your clipboard.
- **LazyReq sidebar** — an activity-bar tab listing every `.lreq` file in your workspace with its requests (showing each request's `DESCRIPTION:` when present); run or copy-as-curl straight from the tree, click to jump to the definition.
- **Import from curl** — the ⤓ button on the sidebar (or "LazyReq: Import from curl" in the command palette) turns a pasted curl command into a request block, appended to your open `.lreq` file.
- **CLI auto-install & updates** — if the `lazyreq` CLI is missing or a newer release exists, the extension offers to download the right binary for your platform from GitHub releases and configures `lazyreq.path` automatically ("LazyReq: Install / Update CLI" to trigger manually; automatic checks run once a day).
- **IntelliSense** — completions for `$variables`, hooks, built-in functions, `$req.` targets, methods, header names and `file://`/`download://` prefixes; hover docs showing variable values and hook definitions; go-to-definition from `$hook` to its request; outline/breadcrumb symbols per request.
- **Diagnostics as you type** — unknown variables/hooks/functions, malformed `H:`/`M:` lines, duplicate ids and missing method lines are underlined with the same rules the CLI enforces (bodies stay lenient, exactly like at run time).
- **Syntax highlighting** for the whole `.lreq` format: sections, methods, variables, `$uuid()` / `$fuzz_str()` / `$fuzz_int()` / `$hmac()` function calls and `$$` escapes.

```lreq
VARS
  baseURL = http://localhost:8080

HOOKS
  login = $req.login 30

ID: login                        ◀ ▶ Run Request | $ Copy as curl
POST $baseURL/login
H: Content-Type = application/json
{ "email": "hello@yuri.dev", "password": "hunter2" }

ID: me                           ◀ ▶ Run Request | $ Copy as curl
GET $baseURL/users/me
H: Authorization = Bearer $login.token
```

## Requirements

The extension runs the [`lazyreq`](https://github.com/2yuri/lazyreq) CLI:

1. Install it — download a binary from the [releases page](https://github.com/2yuri/lazyreq/releases) or `cargo install --git https://github.com/2yuri/lazyreq`.
2. Make sure it's on your `PATH`, **or** set the `lazyreq.path` setting to the binary's absolute path.

## Installing the extension

- **VS Code**: search for "lazyreq" in the Extensions panel ([Marketplace](https://marketplace.visualstudio.com/items?itemName=Lazyreq.lazyreq)).
- **Cursor / VSCodium / Windsurf**: search for "lazyreq" on their marketplace (Open VSX), or download the `.vsix` from releases and use `Extensions → ⋯ → Install from VSIX`.

## Settings

| Setting | Default | Description |
|---|---|---|
| `lazyreq.path` | `lazyreq` | Path to the lazyreq binary. Set an absolute path if the binary isn't on the `PATH` your editor sees. |

## Development

```sh
pnpm install
pnpm run watch          # compile on save; press F5 to launch the extension host
pnpm run lint
pnpm run deploy         # package a .vsix
```

Publishing goes to both marketplaces: `pnpm run publish:vscode` (VS Code Marketplace, needs a `vsce` PAT) and `pnpm run publish:openvsx` (Open VSX, needs an [open-vsx.org](https://open-vsx.org) token).

## License

[MIT](LICENSE)
