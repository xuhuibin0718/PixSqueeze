import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs/promises';
import { compressImage, isSupportedImage, formatBytes } from './compress';

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('pixSqueeze.compressFile', async (uri?: vscode.Uri, uris?: vscode.Uri[]) => {
      const targets = resolveUris(uri, uris);
      if (targets.length === 0) {
        void vscode.window.showWarningMessage('请先在资源管理器中选择图片文件。');
        return;
      }
      await runCompress(targets.filter((u) => isSupportedImage(u.fsPath)));
    }),
    vscode.commands.registerCommand('pixSqueeze.compressFolder', async (uri?: vscode.Uri) => {
      if (!uri) {
        void vscode.window.showWarningMessage('请先在资源管理器中选择文件夹。');
        return;
      }
      const files = await collectImages(uri.fsPath);
      if (files.length === 0) {
        void vscode.window.showInformationMessage('该文件夹下没有可压缩的图片（png / jpg / jpeg / webp）。');
        return;
      }
      await runCompress(files.map((f) => vscode.Uri.file(f)));
    }),
  );
}

export function deactivate(): void {}

function resolveUris(uri?: vscode.Uri, uris?: vscode.Uri[]): vscode.Uri[] {
  if (uris && uris.length > 0) {
    return uris;
  }
  if (uri) {
    return [uri];
  }
  const editor = vscode.window.activeTextEditor;
  return editor ? [editor.document.uri] : [];
}

async function collectImages(dir: string): Promise<string[]> {
  const results: string[] = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name.startsWith('.')) {
      continue;
    }
    if (entry.isDirectory()) {
      results.push(...(await collectImages(full)));
    } else if (entry.isFile() && isSupportedImage(full)) {
      results.push(full);
    }
  }
  return results;
}

async function runCompress(uris: vscode.Uri[]): Promise<void> {
  if (uris.length === 0) {
    void vscode.window.showWarningMessage('没有可压缩的图片文件。');
    return;
  }

  const config = vscode.workspace.getConfiguration('pixSqueeze');
  const quality = config.get<number>('quality', 80);
  const pngEffort = config.get<number>('pngEffort', 10);
  const pngDither = config.get<number>('pngDither', 0);
  const overwrite = config.get<boolean>('overwrite', true);
  const skipIfLarger = config.get<boolean>('skipIfLarger', true);

  let saved = 0;
  let ok = 0;
  let skipped = 0;
  let failed = 0;
  const errors: string[] = [];

  await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: 'PixSqueeze',
      cancellable: true,
    },
    async (progress, token) => {
      const total = uris.length;
      for (let i = 0; i < total; i++) {
        if (token.isCancellationRequested) {
          break;
        }
        const filePath = uris[i].fsPath;
        const name = path.basename(filePath);
        progress.report({
          message: `(${i + 1}/${total}) ${name}`,
          increment: (1 / total) * 100,
        });

        try {
          const result = await compressImage(filePath, {
            quality,
            pngEffort,
            pngDither,
            overwrite,
            skipIfLarger,
          });
          if (result.skipped) {
            skipped += 1;
          } else {
            ok += 1;
            saved += result.savedBytes;
          }
        } catch (err) {
          failed += 1;
          const msg = err instanceof Error ? err.message : String(err);
          errors.push(`${name}: ${msg}`);
        }
      }
    },
  );

  const parts = [
    `完成：成功 ${ok}`,
    skipped > 0 ? `跳过 ${skipped}` : null,
    failed > 0 ? `失败 ${failed}` : null,
    saved > 0 ? `共节省 ${formatBytes(saved)}` : null,
  ].filter(Boolean);

  if (failed > 0) {
    void vscode.window.showWarningMessage(`${parts.join('，')}\n${errors.slice(0, 3).join('\n')}`);
  } else {
    void vscode.window.showInformationMessage(parts.join('，'));
  }
}
