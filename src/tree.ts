import * as vscode from "vscode";
import * as path from "path";
import { LreqModel, RequestDef } from "./language";

export class FileNode extends vscode.TreeItem {
  constructor(public readonly uri: vscode.Uri) {
    super(
      path.basename(uri.fsPath),
      vscode.TreeItemCollapsibleState.Expanded
    );
    const folder = vscode.workspace.asRelativePath(
      path.dirname(uri.fsPath),
      false
    );
    this.description = folder === "." ? "" : folder;
    this.resourceUri = uri;
    this.contextValue = "lreqFile";
    this.iconPath = vscode.ThemeIcon.File;
  }
}

export class RequestNode extends vscode.TreeItem {
  constructor(
    public readonly fileUri: vscode.Uri,
    public readonly request: RequestDef
  ) {
    super(request.id, vscode.TreeItemCollapsibleState.None);
    const methodAndUrl = request.method
      ? `${request.method} ${request.url ?? ""}`
      : "";
    // Prefer the DESCRIPTION: line in the tree; method + URL stay in the tooltip.
    this.description = request.description || methodAndUrl;
    this.contextValue = "lreqRequest";
    this.iconPath = new vscode.ThemeIcon("zap");
    const tooltip = new vscode.MarkdownString();
    tooltip.appendCodeblock(methodAndUrl || request.id, "lreq");
    if (request.description) {
      tooltip.appendMarkdown(request.description);
    }
    this.tooltip = tooltip;
    this.command = {
      command: "vscode.open",
      title: "Open request",
      arguments: [
        fileUri,
        {
          selection: new vscode.Range(request.line, 0, request.line, 0),
        } satisfies vscode.TextDocumentShowOptions,
      ],
    };
  }
}

export type LreqNode = FileNode | RequestNode;

export class LreqTreeProvider implements vscode.TreeDataProvider<LreqNode> {
  private _onDidChangeTreeData = new vscode.EventEmitter<
    LreqNode | undefined | void
  >();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(node: LreqNode): vscode.TreeItem {
    return node;
  }

  async getChildren(node?: LreqNode): Promise<LreqNode[]> {
    if (!node) {
      const uris = await vscode.workspace.findFiles(
        "**/*.lreq",
        "**/node_modules/**"
      );
      uris.sort((a, b) => a.fsPath.localeCompare(b.fsPath));
      return uris.map((uri) => new FileNode(uri));
    }

    if (node instanceof FileNode) {
      const doc = await vscode.workspace.openTextDocument(node.uri);
      const model = LreqModel.parse(doc);
      return model.order.map(
        (id) => new RequestNode(node.uri, model.requests.get(id)!)
      );
    }

    return [];
  }
}
