import * as vscode from "vscode";
import { spawn } from "child_process";

const output = vscode.window.createOutputChannel("LReq Runner");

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
  const child = spawn(lazyreqBinary(), args, { shell: process.platform === "win32" });

  let stdout = "";
  let stderr = "";

  child.on("error", (err: NodeJS.ErrnoException) => {
    if (err.code === "ENOENT") {
      vscode.window.showErrorMessage(
        `lazyreq binary not found. Install it (github.com/2yuri/lazyreq) or set "lazyreq.path" in your settings.`
      );
    } else {
      vscode.window.showErrorMessage(`Failed to run lazyreq: ${err.message}`);
    }
  });

  child.stdout.on("data", (data) => (stdout += data.toString()));
  child.stderr.on("data", (data) => (stderr += data.toString()));
  child.on("close", (code) => onDone(code ?? 1, stdout, stderr));
}

export function activate(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    vscode.languages.registerCodeLensProvider(
      { language: "lazyreq" },
      new LreqCodeLensProvider()
    )
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(
      "lazyreq.runRequest",
      (id: string, filename: string) => {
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
    vscode.commands.registerCommand(
      "lazyreq.copyAsCurl",
      (id: string, filename: string) => {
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
