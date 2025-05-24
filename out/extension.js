"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.activate = activate;
exports.deactivate = deactivate;
const vscode = __importStar(require("vscode"));
const child_process_1 = require("child_process");
function activate(context) {
    context.subscriptions.push(vscode.languages.registerCodeLensProvider({ language: "lazyreq" }, new LreqCodeLensProvider()));
    context.subscriptions.push(vscode.commands.registerCommand("lazyreq.runRequest", (id, filename) => {
        vscode.window.showInformationMessage(`Running request for ID: ${id}`);
        const terminalName = "LReq Runner";
        const output = vscode.window.createOutputChannel("LReq Runner");
        output.clear();
        output.show();
        // TODO: handle multiple operational systems
        const child = (0, child_process_1.spawn)("lazyreq", [filename, id]);
        output.appendLine(`Running Lazyreq for ID: ${id}`);
        output.append("\n");
        child.stdout.on("data", (data) => {
            output.append(data.toString());
        });
        child.stderr.on("data", (data) => {
            output.appendLine(`❌ stderr: ${data.toString()}`);
        });
    }));
}
function deactivate() { }
class LreqCodeLensProvider {
    onDidChangeCodeLenses;
    provideCodeLenses(document) {
        if (!document.uri.fsPath.endsWith(".lreq")) {
            return [];
        }
        const lenses = [];
        const regex = /^ID:\s*([\w-]+)/gm;
        let match;
        while ((match = regex.exec(document.getText())) !== null) {
            const line = document.lineAt(document.positionAt(match.index).line);
            const range = new vscode.Range(line.range.start, line.range.end);
            lenses.push(new vscode.CodeLens(range, {
                title: "▶ Run Request",
                command: "lazyreq.runRequest",
                arguments: [match[1], document.uri.fsPath],
            }));
        }
        return lenses;
    }
}
//# sourceMappingURL=extension.js.map