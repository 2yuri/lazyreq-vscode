import * as vscode from "vscode";

export const METHODS = [
  "GET",
  "POST",
  "PUT",
  "DELETE",
  "PATCH",
  "HEAD",
  "OPTIONS",
];

export interface FunctionDoc {
  name: string;
  signature: string;
  doc: string;
  snippet: string;
}

export const FUNCTIONS: FunctionDoc[] = [
  {
    name: "uuid",
    signature: "$uuid()",
    doc: "A random UUID v4. Each occurrence generates a different value.",
    snippet: "\\$uuid()",
  },
  {
    name: "fuzz_str",
    signature: "$fuzz_str(len)",
    doc: "A random alphanumeric string of the given length.",
    snippet: "\\$fuzz_str(${1:12})",
  },
  {
    name: "fuzz_int",
    signature: "$fuzz_int(min, max)",
    doc: "A random integer between min and max (inclusive).",
    snippet: "\\$fuzz_int(${1:0}, ${2:100})",
  },
  {
    name: "hmac",
    signature: "$hmac(data, key, algo?, encoding?)",
    doc: "HMAC of `data` with `key`. algo: `sha1` | `sha256` | `sha512` (default sha256); encoding: `hex` | `base64` (default base64). Use `$body` as data to sign the request body.",
    snippet: "\\$hmac(${1:\\$body}, ${2:\\$secret})",
  },
];

export const COMMON_HEADERS = [
  "Content-Type",
  "Authorization",
  "Accept",
  "X-Request-Id",
  "X-Api-Key",
  "X-Signature",
  "User-Agent",
  "Cookie",
  "Cache-Control",
];

export const CONTENT_TYPES = [
  "application/json",
  "multipart/form-data",
  "application/x-www-form-urlencoded",
  "text/plain",
  "application/xml",
];

const TOKEN_RE =
  /\$\$|\$([A-Za-z_][A-Za-z0-9_]*)((?:\.[A-Za-z0-9_]+)*)(\([^)]*\))?/g;

export const TOKEN_WORD_RE =
  /\$\$|\$[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)*(?:\([^)]*\))?/;

export type Section = "VARS" | "HOOKS" | "REQUEST";

export type LineKind =
  | "blank"
  | "comment"
  | "section"
  | "var"
  | "hook"
  | "id"
  | "description"
  | "method"
  | "header"
  | "multipart"
  | "body"
  | "invalid";

export interface VarDef {
  name: string;
  value: string;
  line: number;
}

export interface HookDef {
  name: string;
  reqId: string | null;
  ttl: number | null;
  line: number;
  raw: string;
}

export interface RequestDef {
  id: string;
  line: number;
  method: string | null;
  url: string | null;
  description: string | null;
  endLine: number;
}

interface Problem {
  line: number;
  message: string;
  severity: vscode.DiagnosticSeverity;
}

/** Mirrors the CLI parser in lazyreq's from_file, tracking positions. */
export class LreqModel {
  vars = new Map<string, VarDef>();
  hooks = new Map<string, HookDef>();
  requests = new Map<string, RequestDef>();
  order: string[] = [];
  kinds: LineKind[] = [];
  sections: Section[] = [];
  problems: Problem[] = [];

  static parse(doc: vscode.TextDocument): LreqModel {
    const m = new LreqModel();
    let section: Section = "VARS";
    let currentId: string | null = null;

    for (let i = 0; i < doc.lineCount; i++) {
      const line = doc.lineAt(i).text.trim();
      let kind: LineKind = "blank";

      if (!line) {
        kind = "blank";
      } else if (line.startsWith("#")) {
        kind = "comment";
      } else if (line === "VARS") {
        section = "VARS";
        kind = "section";
      } else if (line === "HOOKS") {
        section = "HOOKS";
        kind = "section";
      } else if (line.startsWith("ID:")) {
        section = "REQUEST";
        kind = "id";
        const id = line.slice(3).trim();
        if (!id) {
          m.problems.push({
            line: i,
            message: "Requests need an id, e.g. `ID: login`",
            severity: vscode.DiagnosticSeverity.Error,
          });
          currentId = null;
        } else if (m.requests.has(id)) {
          m.problems.push({
            line: i,
            message: `Duplicate request id \`${id}\``,
            severity: vscode.DiagnosticSeverity.Error,
          });
          currentId = id;
        } else {
          m.requests.set(id, {
            id,
            line: i,
            method: null,
            url: null,
            description: null,
            endLine: i,
          });
          m.order.push(id);
          currentId = id;
        }
      } else if (section === "VARS") {
        const kv = splitKeyValue(line);
        if (kv) {
          kind = "var";
          m.vars.set(kv.key, { name: kv.key, value: kv.value, line: i });
        } else {
          kind = "invalid";
          m.problems.push({
            line: i,
            message: "Variables use `name = value`",
            severity: vscode.DiagnosticSeverity.Error,
          });
        }
      } else if (section === "HOOKS") {
        const kv = splitKeyValue(line);
        if (kv) {
          kind = "hook";
          const match = /^\$req\.([\w-]+)(?:\s+(\d+))?$/.exec(kv.value);
          m.hooks.set(kv.key, {
            name: kv.key,
            reqId: match ? match[1] : null,
            ttl: match && match[2] ? parseInt(match[2], 10) : null,
            line: i,
            raw: kv.value,
          });
          if (!match) {
            m.problems.push({
              line: i,
              message:
                "Hooks use `name = $req.<request-id> [cache-seconds]`",
              severity: vscode.DiagnosticSeverity.Error,
            });
          }
        } else {
          kind = "invalid";
          m.problems.push({
            line: i,
            message: "Hooks use `name = $req.<request-id> [cache-seconds]`",
            severity: vscode.DiagnosticSeverity.Error,
          });
        }
      } else {
        // section === "REQUEST"
        const req = currentId ? m.requests.get(currentId) : undefined;
        if (line.startsWith("DESCRIPTION:")) {
          kind = "description";
          if (req) {
            req.description = line.slice("DESCRIPTION:".length).trim();
          }
        } else if (line.startsWith("H:")) {
          kind = splitKeyValue(line.slice(2)) ? "header" : "invalid";
          if (kind === "invalid") {
            m.problems.push({
              line: i,
              message: "Headers use `H: Name = value`",
              severity: vscode.DiagnosticSeverity.Error,
            });
          }
        } else if (line.startsWith("M:")) {
          kind = splitKeyValue(line.slice(2)) ? "multipart" : "invalid";
          if (kind === "invalid") {
            m.problems.push({
              line: i,
              message: "Multipart fields use `M: name = value`",
              severity: vscode.DiagnosticSeverity.Error,
            });
          }
        } else if (METHODS.some((x) => line.startsWith(x))) {
          const parts = line.split(/\s+/);
          if (parts.length === 2) {
            kind = "method";
            if (req) {
              req.method = parts[0];
              req.url = parts[1];
            }
          } else {
            kind = "invalid";
            m.problems.push({
              line: i,
              message:
                "Request lines use `METHOD url`, e.g. `GET $baseURL/users`",
              severity: vscode.DiagnosticSeverity.Error,
            });
          }
        } else {
          kind = "body";
          if (req && !req.method) {
            m.problems.push({
              line: i,
              message: `Request \`${req.id}\` needs a \`METHOD url\` line before its body`,
              severity: vscode.DiagnosticSeverity.Error,
            });
          }
        }
        if (req) {
          req.endLine = i;
        }
      }

      m.kinds.push(kind);
      m.sections.push(section);
    }

    return m;
  }
}

/** Same rule as the CLI: split on the first `=`, key must be a bare word. */
function splitKeyValue(
  text: string
): { key: string; value: string; keyStart: number } | null {
  const idx = text.indexOf("=");
  if (idx < 0) {
    return null;
  }
  const rawKey = text.slice(0, idx);
  const key = rawKey.trim();
  if (!key || !/^[A-Za-z0-9_-]+$/.test(key)) {
    return null;
  }
  return { key, value: text.slice(idx + 1).trim(), keyStart: 0 };
}

function isKnownName(model: LreqModel, name: string): boolean {
  return (
    name === "env" ||
    name === "body" ||
    model.vars.has(name) ||
    model.hooks.has(name)
  );
}

export function computeDiagnostics(
  doc: vscode.TextDocument
): vscode.Diagnostic[] {
  const model = LreqModel.parse(doc);
  const diags: vscode.Diagnostic[] = [];

  for (const p of model.problems) {
    diags.push(
      new vscode.Diagnostic(
        doc.lineAt(p.line).range,
        p.message,
        p.severity
      )
    );
  }

  for (let i = 0; i < doc.lineCount; i++) {
    const kind = model.kinds[i];
    const text = doc.lineAt(i).text;

    // Bodies are lenient (unknown $tokens pass through at run time), so
    // only strict contexts are checked — same rules as the CLI.
    if (kind === "method" || kind === "header" || kind === "multipart") {
      checkTokens(model, text, i, diags);
    } else if (kind === "hook") {
      const hook = [...model.hooks.values()].find((h) => h.line === i);
      if (hook?.reqId && !model.requests.has(hook.reqId)) {
        diags.push(
          new vscode.Diagnostic(
            doc.lineAt(i).range,
            `Hook references unknown request \`${hook.reqId}\``,
            vscode.DiagnosticSeverity.Warning
          )
        );
      }
    }
  }

  return diags;
}

function checkTokens(
  model: LreqModel,
  text: string,
  line: number,
  diags: vscode.Diagnostic[]
): void {
  for (const match of text.matchAll(TOKEN_RE)) {
    if (match[0] === "$$" || match.index === undefined) {
      continue;
    }
    const name = match[1];
    const range = new vscode.Range(
      line,
      match.index,
      line,
      match.index + match[0].length
    );

    if (match[3]) {
      // function call
      if (!FUNCTIONS.some((f) => f.name === name)) {
        diags.push(
          new vscode.Diagnostic(
            range,
            `Unknown function \`$${name}()\` — available: $uuid, $fuzz_str, $fuzz_int, $hmac`,
            vscode.DiagnosticSeverity.Error
          )
        );
      }
    } else if (name === "env") {
      if (!match[2]) {
        diags.push(
          new vscode.Diagnostic(
            range,
            "`$env` needs a variable name, e.g. `$env.API_TOKEN`",
            vscode.DiagnosticSeverity.Warning
          )
        );
      }
    } else if (!isKnownName(model, name)) {
      diags.push(
        new vscode.Diagnostic(
          range,
          `Unknown variable or hook \`$${name}\` (use \`$$${name}\` for a literal $)`,
          vscode.DiagnosticSeverity.Warning
        )
      );
    }
  }
}

export class LreqCompletionProvider implements vscode.CompletionItemProvider {
  provideCompletionItems(
    doc: vscode.TextDocument,
    pos: vscode.Position
  ): vscode.CompletionItem[] {
    const model = LreqModel.parse(doc);
    const prefix = doc.lineAt(pos.line).text.slice(0, pos.character);
    const section = model.sections[pos.line] ?? "VARS";

    // Completing a $token anywhere
    const token = /\$[\w.]*$/.exec(prefix);
    if (token && !prefix.endsWith("$$")) {
      const range = new vscode.Range(
        pos.line,
        token.index,
        pos.line,
        pos.character
      );
      return this.tokenItems(model, section, range);
    }

    // Header names: `H: Auth…`
    const headerName = /^\s*H:\s*[\w-]*$/.exec(prefix);
    if (headerName) {
      return COMMON_HEADERS.map((h, i) => {
        const item = new vscode.CompletionItem(
          h,
          vscode.CompletionItemKind.Field
        );
        item.insertText = `${h} = `;
        item.sortText = String(i).padStart(2, "0");
        return item;
      });
    }

    // Header values with well-known completions
    if (/^\s*H:\s*Content-Type\s*=\s*[\w/-]*$/i.test(prefix)) {
      return CONTENT_TYPES.map(
        (t) => new vscode.CompletionItem(t, vscode.CompletionItemKind.Value)
      );
    }
    if (/^\s*H:\s*Authorization\s*=\s*\w*$/i.test(prefix)) {
      const bearer = new vscode.CompletionItem(
        "Bearer …",
        vscode.CompletionItemKind.Value
      );
      bearer.insertText = new vscode.SnippetString("Bearer $0");
      return [bearer];
    }

    // Multipart values: file:// and download://
    if (/^\s*M:\s*[\w-]+\s*=\s*\w*$/.test(prefix)) {
      const file = new vscode.CompletionItem(
        "file://",
        vscode.CompletionItemKind.Value
      );
      file.insertText = new vscode.SnippetString("file://${1:./path}");
      file.documentation = "Upload a local file";
      const download = new vscode.CompletionItem(
        "download://",
        vscode.CompletionItemKind.Value
      );
      download.insertText = new vscode.SnippetString(
        "download://${1:https://example.com/file.png}"
      );
      download.documentation = "Fetch a URL at run time and upload the bytes";
      return [file, download];
    }

    // Start of line: sections, methods, request scaffolding
    if (/^\s*[A-Za-z]*$/.test(prefix)) {
      return this.lineStartItems(section);
    }

    return [];
  }

  private tokenItems(
    model: LreqModel,
    section: Section,
    range: vscode.Range
  ): vscode.CompletionItem[] {
    const items: vscode.CompletionItem[] = [];

    // In HOOKS values the only meaningful token is $req.<id>
    if (section === "HOOKS") {
      for (const id of model.order) {
        const req = model.requests.get(id);
        const item = new vscode.CompletionItem(
          `$req.${id}`,
          vscode.CompletionItemKind.Reference
        );
        // The replace range includes the typed `$`, so insert it back.
        item.insertText = `$req.${id}`;
        item.range = range;
        item.detail = req?.method ? `${req.method} ${req.url ?? ""}` : "";
        items.push(item);
      }
      return items;
    }

    for (const v of model.vars.values()) {
      const item = new vscode.CompletionItem(
        `$${v.name}`,
        vscode.CompletionItemKind.Variable
      );
      item.insertText = `$${v.name}`;
      item.range = range;
      item.detail = v.value;
      item.sortText = `0${v.name}`;
      items.push(item);
    }

    for (const h of model.hooks.values()) {
      const item = new vscode.CompletionItem(
        `$${h.name}`,
        vscode.CompletionItemKind.Event
      );
      item.insertText = new vscode.SnippetString(`\\$${h.name}.\${1:field}`);
      item.range = range;
      item.detail = `hook → runs \`${h.reqId ?? "?"}\`${
        h.ttl ? `, cached ${h.ttl}s` : ""
      }`;
      item.documentation =
        "Drills into the JSON response, e.g. `$" + h.name + ".token`";
      item.sortText = `1${h.name}`;
      items.push(item);
    }

    for (const f of FUNCTIONS) {
      const item = new vscode.CompletionItem(
        f.signature,
        vscode.CompletionItemKind.Function
      );
      item.insertText = new vscode.SnippetString(f.snippet);
      item.range = range;
      item.documentation = new vscode.MarkdownString(f.doc);
      item.sortText = `2${f.name}`;
      items.push(item);
    }

    const env = new vscode.CompletionItem(
      "$env.NAME",
      vscode.CompletionItemKind.Constant
    );
    env.insertText = new vscode.SnippetString("\\$env.${1:NAME}");
    env.range = range;
    env.documentation = "An environment variable, read at run time";
    env.sortText = "3env";
    items.push(env);

    const body = new vscode.CompletionItem(
      "$body",
      vscode.CompletionItemKind.Constant
    );
    body.insertText = "$body";
    body.range = range;
    body.documentation =
      "The final interpolated body of this request (URLs, headers and multipart values only) — pair with $hmac to sign it";
    body.sortText = "3body";
    items.push(body);

    return items;
  }

  private lineStartItems(section: Section): vscode.CompletionItem[] {
    const items: vscode.CompletionItem[] = [];

    if (section === "REQUEST") {
      for (const method of METHODS) {
        const item = new vscode.CompletionItem(
          method,
          vscode.CompletionItemKind.Keyword
        );
        item.insertText = new vscode.SnippetString(
          `${method} \${1:\\$baseURL/}`
        );
        item.sortText = `0${method}`;
        items.push(item);
      }

      const description = new vscode.CompletionItem(
        "DESCRIPTION:",
        vscode.CompletionItemKind.Snippet
      );
      description.insertText = new vscode.SnippetString(
        "DESCRIPTION: ${1:what this request does}"
      );
      description.documentation =
        "A human-readable description, shown in the LazyReq sidebar and --list";
      description.sortText = "1D";
      items.push(description);

      const header = new vscode.CompletionItem(
        "H: header",
        vscode.CompletionItemKind.Snippet
      );
      header.insertText = new vscode.SnippetString("H: ${1:Name} = ${2:value}");
      header.sortText = "1H";
      items.push(header);

      const multipart = new vscode.CompletionItem(
        "M: multipart field",
        vscode.CompletionItemKind.Snippet
      );
      multipart.insertText = new vscode.SnippetString(
        "M: ${1:name} = ${2:file://./path}"
      );
      multipart.sortText = "1M";
      items.push(multipart);
    }

    const request = new vscode.CompletionItem(
      "ID: new request",
      vscode.CompletionItemKind.Snippet
    );
    request.insertText = new vscode.SnippetString(
      "ID: ${1:name}\nDESCRIPTION: ${2:what this request does}\n${3:GET} ${4:\\$baseURL/${5:path}}\nH: Content-Type = application/json\n"
    );
    request.documentation = "A new request block";
    request.sortText = "2ID";
    items.push(request);

    for (const keyword of ["VARS", "HOOKS"]) {
      const item = new vscode.CompletionItem(
        keyword,
        vscode.CompletionItemKind.Module
      );
      item.sortText = `3${keyword}`;
      items.push(item);
    }

    return items;
  }
}

export class LreqHoverProvider implements vscode.HoverProvider {
  provideHover(
    doc: vscode.TextDocument,
    pos: vscode.Position
  ): vscode.Hover | null {
    const range = doc.getWordRangeAtPosition(pos, TOKEN_WORD_RE);
    if (!range) {
      return null;
    }
    const token = doc.getText(range);
    if (token === "$$") {
      return new vscode.Hover("Escaped literal `$`", range);
    }

    const model = LreqModel.parse(doc);
    const inner = token.slice(1);
    const name = inner.split(/[.(]/)[0];

    if (inner.includes("(")) {
      const fn = FUNCTIONS.find((f) => f.name === name);
      if (fn) {
        const md = new vscode.MarkdownString();
        md.appendCodeblock(fn.signature, "lreq");
        md.appendMarkdown(fn.doc);
        return new vscode.Hover(md, range);
      }
      return null;
    }

    if (name === "env") {
      return new vscode.Hover(
        new vscode.MarkdownString(
          `Environment variable \`${inner.slice(4) || "…"}\`, read at run time.`
        ),
        range
      );
    }

    if (name === "body") {
      return new vscode.Hover(
        new vscode.MarkdownString(
          "The final interpolated body of this request. Available in URLs, headers and multipart values — pair with `$hmac($body, key)` to sign it."
        ),
        range
      );
    }

    const variable = model.vars.get(name);
    if (variable) {
      const md = new vscode.MarkdownString();
      md.appendCodeblock(`${variable.name} = ${variable.value}`, "lreq");
      return new vscode.Hover(md, range);
    }

    const hook = model.hooks.get(name);
    if (hook) {
      const md = new vscode.MarkdownString();
      md.appendCodeblock(`${hook.name} = ${hook.raw}`, "lreq");
      md.appendMarkdown(
        `Hook: runs request \`${hook.reqId ?? "?"}\`` +
          (hook.ttl
            ? ` and caches the response for ${hook.ttl}s.`
            : " on every use (no cache).")
      );
      return new vscode.Hover(md, range);
    }

    return null;
  }
}

export class LreqDefinitionProvider implements vscode.DefinitionProvider {
  provideDefinition(
    doc: vscode.TextDocument,
    pos: vscode.Position
  ): vscode.Location[] {
    const range = doc.getWordRangeAtPosition(pos, TOKEN_WORD_RE);
    if (!range) {
      return [];
    }
    const token = doc.getText(range);
    const inner = token.slice(1);
    const name = inner.split(/[.(]/)[0];
    const model = LreqModel.parse(doc);
    const locations: vscode.Location[] = [];

    const push = (line: number) =>
      locations.push(new vscode.Location(doc.uri, doc.lineAt(line).range));

    if (name === "req") {
      // $req.<id> inside HOOKS
      const id = inner.split(".")[1];
      const req = id ? model.requests.get(id) : undefined;
      if (req) {
        push(req.line);
      }
      return locations;
    }

    const variable = model.vars.get(name);
    if (variable) {
      push(variable.line);
    }

    const hook = model.hooks.get(name);
    if (hook) {
      push(hook.line);
      const req = hook.reqId ? model.requests.get(hook.reqId) : undefined;
      if (req) {
        push(req.line);
      }
    }

    return locations;
  }
}

export class LreqSymbolProvider implements vscode.DocumentSymbolProvider {
  provideDocumentSymbols(doc: vscode.TextDocument): vscode.DocumentSymbol[] {
    const model = LreqModel.parse(doc);
    const symbols: vscode.DocumentSymbol[] = [];

    for (const id of model.order) {
      const req = model.requests.get(id);
      if (!req) {
        continue;
      }
      const range = new vscode.Range(
        req.line,
        0,
        req.endLine,
        doc.lineAt(req.endLine).text.length
      );
      symbols.push(
        new vscode.DocumentSymbol(
          id,
          req.description ||
            (req.method ? `${req.method} ${req.url ?? ""}` : ""),
          vscode.SymbolKind.Function,
          range,
          doc.lineAt(req.line).range
        )
      );
    }

    return symbols;
  }
}
