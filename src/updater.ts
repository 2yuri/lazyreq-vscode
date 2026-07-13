import * as vscode from "vscode";
import { spawn } from "child_process";
import * as https from "https";
import * as fs from "fs";
import * as path from "path";

const REPO = "2yuri/lazyreq";
const SKIP_KEY = "lazyreq.skipVersion";
const LAST_CHECK_KEY = "lazyreq.lastUpdateCheck";
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000; // once a day

interface Release {
  version: string;
  assetName: string;
  assetUrl: string;
}

function configuredBinary(): string {
  return (
    vscode.workspace.getConfiguration("lazyreq").get<string>("path") ||
    "lazyreq"
  );
}

/** `lazyreq --version` -> "0.2.0", or null when missing/too old to know. */
export function installedVersion(): Promise<string | null> {
  return new Promise((resolve) => {
    const child = spawn(configuredBinary(), ["--version"], {
      shell: process.platform === "win32",
    });
    let out = "";
    child.on("error", () => resolve(null));
    child.stdout.on("data", (d) => (out += d.toString()));
    child.on("close", (code) => {
      const match = /(\d+\.\d+\.\d+)/.exec(out);
      resolve(code === 0 && match ? match[1] : null);
    });
  });
}

function httpGet(url: string, redirects = 5): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    https
      .get(
        url,
        {
          headers: {
            "User-Agent": "lazyreq-vscode",
            Accept: "application/octet-stream, application/vnd.github+json",
          },
        },
        (res) => {
          if (
            res.statusCode &&
            res.statusCode >= 300 &&
            res.statusCode < 400 &&
            res.headers.location
          ) {
            res.resume();
            if (redirects <= 0) {
              reject(new Error("too many redirects"));
              return;
            }
            resolve(httpGet(res.headers.location, redirects - 1));
            return;
          }
          if (res.statusCode !== 200) {
            res.resume();
            reject(new Error(`HTTP ${res.statusCode} for ${url}`));
            return;
          }
          const chunks: Buffer[] = [];
          res.on("data", (c) => chunks.push(c));
          res.on("end", () => resolve(Buffer.concat(chunks)));
          res.on("error", reject);
        }
      )
      .on("error", reject);
  });
}

function assetForPlatform(): string | null {
  switch (process.platform) {
    case "darwin":
      return "lazyreq_Darwin_all.tar.gz";
    case "win32":
      return "lazyreq_Windows_x86_64.zip";
    case "linux":
      return process.arch === "arm64"
        ? "lazyreq_Linux_arm64.tar.gz"
        : "lazyreq_Linux_x86_64.tar.gz";
    default:
      return null;
  }
}

export async function latestRelease(): Promise<Release | null> {
  const assetName = assetForPlatform();
  if (!assetName) {
    return null;
  }

  const body = await httpGet(
    `https://api.github.com/repos/${REPO}/releases/latest`
  );
  const json = JSON.parse(body.toString()) as {
    tag_name?: string;
    assets?: { name: string; browser_download_url: string }[];
  };

  const version = /(\d+\.\d+\.\d+)/.exec(json.tag_name ?? "")?.[1];
  const asset = json.assets?.find((a) => a.name === assetName);
  if (!version || !asset) {
    return null;
  }

  return { version, assetName, assetUrl: asset.browser_download_url };
}

async function install(
  context: vscode.ExtensionContext,
  release: Release
): Promise<string> {
  const dir = context.globalStorageUri.fsPath;
  fs.mkdirSync(dir, { recursive: true });

  const archive = path.join(dir, release.assetName);
  fs.writeFileSync(archive, await httpGet(release.assetUrl));

  // bsdtar ships with macOS, Linux distros and Windows 10+, and extracts
  // both tar.gz and zip.
  await new Promise<void>((resolve, reject) => {
    const tar = spawn("tar", ["-xf", archive, "-C", dir]);
    tar.on("error", reject);
    tar.on("close", (code) =>
      code === 0 ? resolve() : reject(new Error(`tar exited with ${code}`))
    );
  });
  fs.rmSync(archive, { force: true });

  const binary = path.join(
    dir,
    process.platform === "win32" ? "lazyreq.exe" : "lazyreq"
  );
  if (!fs.existsSync(binary)) {
    throw new Error("archive did not contain the lazyreq binary");
  }
  if (process.platform !== "win32") {
    fs.chmodSync(binary, 0o755);
  }

  await vscode.workspace
    .getConfiguration("lazyreq")
    .update("path", binary, vscode.ConfigurationTarget.Global);

  return binary;
}

/**
 * Alerts when the lazyreq CLI is missing or older than the latest GitHub
 * release, and installs it into the extension's storage on request.
 * Automatic checks run at most once a day and respect "Skip this version".
 */
export async function checkCli(
  context: vscode.ExtensionContext,
  manual: boolean
): Promise<void> {
  if (!manual) {
    const last = context.globalState.get<number>(LAST_CHECK_KEY, 0);
    if (Date.now() - last < CHECK_INTERVAL_MS) {
      return;
    }
    await context.globalState.update(LAST_CHECK_KEY, Date.now());
  }

  let release: Release | null = null;
  try {
    release = await latestRelease();
  } catch (e) {
    if (manual) {
      vscode.window.showWarningMessage(
        `Could not check for lazyreq releases: ${(e as Error).message}`
      );
    }
    return;
  }

  const installed = await installedVersion();

  if (!release) {
    if (manual) {
      vscode.window.showInformationMessage(
        installed
          ? `lazyreq ${installed} is installed; no downloadable release found for this platform yet.`
          : "No lazyreq release found for this platform yet — see github.com/2yuri/lazyreq for install options."
      );
    }
    return;
  }

  if (installed === release.version) {
    if (manual) {
      vscode.window.showInformationMessage(
        `lazyreq ${installed} is up to date.`
      );
    }
    return;
  }

  if (
    !manual &&
    context.globalState.get<string>(SKIP_KEY) === release.version
  ) {
    return;
  }

  const message = installed
    ? `lazyreq ${release.version} is available (you have ${installed}).`
    : `The lazyreq CLI is not installed — the extension needs it to run requests.`;

  const choice = await vscode.window.showInformationMessage(
    message,
    "Download & Install",
    "Skip this version"
  );

  if (choice === "Skip this version") {
    await context.globalState.update(SKIP_KEY, release.version);
    return;
  }
  if (choice !== "Download & Install") {
    return;
  }

  try {
    const binary = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `Installing lazyreq ${release.version}…`,
      },
      () => install(context, release)
    );
    vscode.window.showInformationMessage(
      `lazyreq ${release.version} installed — "lazyreq.path" now points at ${binary}`
    );
  } catch (e) {
    vscode.window.showErrorMessage(
      `Installing lazyreq failed: ${(e as Error).message}`
    );
  }
}
