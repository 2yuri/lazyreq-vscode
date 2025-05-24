import * as vscode from "vscode";
import { spawn } from "child_process";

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
        vscode.window.showInformationMessage(`Running request for ID: ${id}`);

        const terminalName = "LReq Runner";

        const output = vscode.window.createOutputChannel("LReq Runner");
        output.clear();
        output.show();

        // TODO: handle multiple operational systems
        const child = spawn("lazyreq", [filename, id]);

        output.appendLine(`Running Lazyreq for ID: ${id}`);
        output.append("\n");

        child.stdout.on("data", (data) => {
          output.append(data.toString());
        });

        child.stderr.on("data", (data) => {
          output.appendLine(`❌ stderr: ${data.toString()}`);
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
        })
      );
    }

    return lenses;
  }
}
