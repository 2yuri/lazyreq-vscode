# Change Log

All notable changes to the "Lazyreq" extension will be documented in this file.

Check [Keep a Changelog](http://keepachangelog.com/) for recommendations on how to structure this file.

## [0.1.0]

- New "$ Copy as curl" CodeLens on every request — copies the generated curl command to the clipboard and shows it in the output panel
- New `lazyreq.path` setting to point at the lazyreq binary; friendly error when the binary is missing
- Works in Cursor / VSCodium / Windsurf (minimum VS Code engine lowered to 1.75, published to Open VSX)
- Syntax highlighting for built-in functions (`$uuid`, `$fuzz_str`, `$fuzz_int`, `$hmac`), `HEAD`/`OPTIONS` methods and `$$` escapes
- CLI errors now surface in the output panel

## [0.0.6]

- Initial release
