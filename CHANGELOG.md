# Change Log

All notable changes to the "Lazyreq" extension will be documented in this file.

Check [Keep a Changelog](http://keepachangelog.com/) for recommendations on how to structure this file.

## [0.1.1]

- CLI auto-install: detects a missing or outdated lazyreq binary, downloads the platform's artifact from GitHub releases into extension storage and points `lazyreq.path` at it ("LazyReq: Install / Update CLI")
- Sloth activity-bar icon 🦥

## [0.1.0]

- LazyReq sidebar: an activity-bar view of all `.lreq` files in the workspace and their requests — run, copy-as-curl, or jump to a request from the tree; shows each request's `DESCRIPTION:` line
- Import from curl: sidebar button / command palette entry that converts a pasted curl command into a request block in the open `.lreq` file
- IntelliSense: completions ($variables, hooks, functions, $req. targets, methods, headers, multipart prefixes), hovers, go-to-definition and document symbols
- Live diagnostics matching the CLI's parser (strict URLs/headers, lenient bodies)

- New "$ Copy as curl" CodeLens on every request — copies the generated curl command to the clipboard and shows it in the output panel
- New `lazyreq.path` setting to point at the lazyreq binary; friendly error when the binary is missing
- Works in Cursor / VSCodium / Windsurf (minimum VS Code engine lowered to 1.75, published to Open VSX)
- Syntax highlighting for built-in functions (`$uuid`, `$fuzz_str`, `$fuzz_int`, `$hmac`), `HEAD`/`OPTIONS` methods and `$$` escapes
- CLI errors now surface in the output panel

## [0.0.6]

- Initial release
