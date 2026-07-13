# Lazyreq

## Features

With Lazyreq, you can easily create and run HTTP requests in your VS Code editor.

- Simplify your HTTP requests by using variables and hooks.
- Run your requests with a single click.
- Copy any request as a ready-to-paste `curl` command.
- Save your requests as .lreq files.
- Built-in functions in your requests: `$uuid()`, `$fuzz_str(len)`, `$fuzz_int(min, max)` and `$hmac(data, key)` for signing bodies.

## Requirements

The extension runs the [`lazyreq`](https://github.com/2yuri/lazyreq) CLI. Install it and make sure it is on your `PATH`, or point the `lazyreq.path` setting at the binary.

## Cursor / VSCodium / Windsurf

The extension works unchanged in Cursor and other VS Code forks — install it from the Open VSX marketplace (search for "lazyreq"), or download the `.vsix` from the releases page and use "Install from VSIX".

## Settings

- `lazyreq.path` — path to the lazyreq binary (defaults to `lazyreq` on your `PATH`).
