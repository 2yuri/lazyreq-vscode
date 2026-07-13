import * as vscode from "vscode";
import { spawn } from "child_process";
import {
  computeDiagnostics,
  LreqCompletionProvider,
  LreqDefinitionProvider,
  LreqHoverProvider,
  LreqSymbolProvider,
} from "./language";
import { LreqTreeProvider, RequestNode } from "./tree";
import { checkCli } from "./updater";

const output = vscode.window.createOutputChannel("LReq Runner");
const SELECTOR = { language: "lazyreq" };

function lazyreqBinary(): string {
  return (
    vscode.workspace.getConfiguration("lazyreq").get<string>("path") ||
    "lazyreq"
  );
}

function runLazyreq(
  args: string[],
  onDone: (code: number, stdout: string, stderr: string) => void
) {
  const child = spawn(lazyreqBinary(), args, {
    shell: process.platform === "win32",
  });

  let stdout = "";
  let stderr = "";

  child.on("error", (err: NodeJS.ErrnoException) => {
    if (err.code === "ENOENT") {
      vscode.window
        .showErrorMessage(
          `lazyreq binary not found. Install it now, or set "lazyreq.path" in your settings.`,
          "Install lazyreq"
        )
        .then((choice) => {
          if (choice === "Install lazyreq") {
            vscode.commands.executeCommand("lazyreq.installCli");
          }
        });
    } else {
      vscode.window.showErrorMessage(`Failed to run lazyreq: ${err.message}`);
    }
  });

  child.stdout.on("data", (data) => (stdout += data.toString()));
  child.stderr.on("data", (data) => (stderr += data.toString()));
  child.on("close", (code) => onDone(code ?? 1, stdout, stderr));
}

/**
 * Commands are invoked from CodeLenses with (id, filename) and from tree
 * items with a RequestNode — accept both.
 */
function resolveTarget(
  a: unknown,
  b: unknown
): { id: string; filename: string } | null {
  if (typeof a === "string" && typeof b === "string") {
    return { id: a, filename: b };
  }
  if (a instanceof RequestNode) {
    return { id: a.request.id, filename: a.fileUri.fsPath };
  }
  return null;
}

export function activate(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    vscode.languages.registerCodeLensProvider(
      SELECTOR,
      new LreqCodeLensProvider()
    ),
    vscode.languages.registerCompletionItemProvider(
      SELECTOR,
      new LreqCompletionProvider(),
      "$",
      ".",
      ":",
      " "
    ),
    vscode.languages.registerHoverProvider(SELECTOR, new LreqHoverProvider()),
    vscode.languages.registerDefinitionProvider(
      SELECTOR,
      new LreqDefinitionProvider()
    ),
    vscode.languages.registerDocumentSymbolProvider(
      SELECTOR,
      new LreqSymbolProvider()
    )
  );

  const diagnostics = vscode.languages.createDiagnosticCollection("lazyreq");
  context.subscriptions.push(diagnostics);

  const refreshDiagnostics = (doc: vscode.TextDocument) => {
    if (doc.languageId === "lazyreq") {
      diagnostics.set(doc.uri, computeDiagnostics(doc));
    }
  };

  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument(refreshDiagnostics),
    vscode.workspace.onDidChangeTextDocument((e) =>
      refreshDiagnostics(e.document)
    ),
    vscode.workspace.onDidCloseTextDocument((doc) =>
      diagnostics.delete(doc.uri)
    )
  );
  vscode.workspace.textDocuments.forEach(refreshDiagnostics);

  const tree = new LreqTreeProvider();
  context.subscriptions.push(
    vscode.window.createTreeView("lazyreqRequests", {
      treeDataProvider: tree,
      showCollapseAll: true,
    }),
    vscode.commands.registerCommand("lazyreq.refreshTree", () =>
      tree.refresh()
    )
  );

  const watcher = vscode.workspace.createFileSystemWatcher("**/*.lreq");
  context.subscriptions.push(
    watcher,
    watcher.onDidCreate(() => tree.refresh()),
    watcher.onDidDelete(() => tree.refresh()),
    watcher.onDidChange(() => tree.refresh())
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(
      "lazyreq.runRequest",
      (a?: unknown, b?: unknown) => {
        const target = resolveTarget(a, b);
        if (!target) {
          return;
        }
        const { id, filename } = target;
        output.clear();
        output.show(true);
        output.appendLine(`Running request: ${id}\n`);

        runLazyreq([filename, id], (code, stdout, stderr) => {
          if (stdout) {
            output.append(stdout);
          }
          if (stderr) {
            output.append(stderr);
          }
          if (code !== 0 && !stderr && !stdout) {
            output.appendLine(`lazyreq exited with code ${code}`);
          }
        });
      }
    )
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("lazyreq.installCli", () =>
      checkCli(context, true)
    )
  );
  // Non-blocking daily check: alerts when the CLI is missing or outdated.
  void checkCli(context, false);

  context.subscriptions.push(
    vscode.commands.registerCommand("lazyreq.importCurl", async () => {
      const curl = await vscode.window.showInputBox({
        title: "LazyReq: Import from curl",
        prompt: "Paste a curl command — it becomes a request block",
        placeHolder: `curl https://api.example.com/users -H "Authorization: Bearer …"`,
        ignoreFocusOut: true,
      });
      if (!curl?.trim()) {
        return;
      }

      runLazyreq(["import", curl], async (code, stdout, stderr) => {
        if (code !== 0) {
          vscode.window.showErrorMessage(
            `Import failed: ${(stderr || stdout).replace(/^error:\s*/, "").trim()}`
          );
          return;
        }

        const block = stdout.trimEnd() + "\n";
        const editor = vscode.window.activeTextEditor;

        if (editor && editor.document.languageId === "lazyreq") {
          // Append to the current collection.
          const doc = editor.document;
          const end = doc.lineAt(doc.lineCount - 1).range.end;
          const separator = doc.getText().trim().length > 0 ? "\n\n" : "";
          await editor.edit((edit) => edit.insert(end, separator + block));
          editor.revealRange(
            new vscode.Range(doc.lineCount - 1, 0, doc.lineCount - 1, 0)
          );
        } else {
          // No .lreq file open — show the block in a new untitled one.
          const doc = await vscode.workspace.openTextDocument({
            language: "lazyreq",
            content: block,
          });
          await vscode.window.showTextDocument(doc);
        }

        const id = /^ID:\s*(.+)$/m.exec(block)?.[1] ?? "request";
        vscode.window.showInformationMessage(`Imported request "${id}"`);
      });
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(
      "lazyreq.copyAsCurl",
      (a?: unknown, b?: unknown) => {
        const target = resolveTarget(a, b);
        if (!target) {
          return;
        }
        const { id, filename } = target;
        runLazyreq([filename, id, "--curl"], async (code, stdout, stderr) => {
          if (code !== 0) {
            output.clear();
            output.show(true);
            output.append(stderr || stdout);
            vscode.window.showErrorMessage(
              `Could not generate curl for "${id}" — see the LReq Runner output.`
            );
            return;
          }

          const curl = stdout.trim();
          await vscode.env.clipboard.writeText(curl);
          output.clear();
          output.appendLine(`curl for request: ${id}\n`);
          output.appendLine(curl);
          vscode.window.showInformationMessage(
            `curl command for "${id}" copied to clipboard`
          );
        });
      }
    )
  );
}

export function deactivate() {}

class LreqCodeLensProvider implements vscode.CodeLensProvider {
  onDidChangeCodeLenses?: vscode.Event<void>;

  provideCodeLenses(
    document: vscode.TextDocument
  ): vscode.ProviderResult<vscode.CodeLens[]> {
    if (!document.uri.fsPath.endsWith(".lreq")) {
      return [];
    }

    const lenses: vscode.CodeLens[] = [];

    const regex = /^ID:\s*([\w-]+)/gm;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(document.getText())) !== null) {
      const line = document.lineAt(document.positionAt(match.index).line);
      const range = new vscode.Range(line.range.start, line.range.end);
      lenses.push(
        new vscode.CodeLens(range, {
          title: "▶ Run Request",
          command: "lazyreq.runRequest",
          arguments: [match[1], document.uri.fsPath],
        }),
        new vscode.CodeLens(range, {
          title: "$ Copy as curl",
          command: "lazyreq.copyAsCurl",
          arguments: [match[1], document.uri.fsPath],
        })
      );
    }

    return lenses;
  }
}
