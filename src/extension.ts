import * as vscode from 'vscode';
import * as crypto from 'crypto';

/* ======================
   Types
====================== */

interface IntentVersion {
  text: string;
  risk: 'low' | 'medium' | 'high';
  createdAt: number;
}

interface DecisionAnchor {
  fingerprint: string;
  symbolName: string;
  versions: IntentVersion[];
}

/* ======================
   Helpers
====================== */

function createSymbolFingerprint(
  repoId: string,
  symbol: vscode.DocumentSymbol
): string {
  const raw = [
    repoId,
    symbol.kind,
    symbol.name,
    symbol.range.start.line,
    symbol.range.end.line
  ].join('|');

  return crypto.createHash('sha256').update(raw).digest('hex');
}

function normalizeAnchor(raw: any): DecisionAnchor | null {
  if (!raw) return null;

  if (Array.isArray(raw.versions)) {
    return raw as DecisionAnchor;
  }

  return {
    fingerprint: raw.fingerprint,
    symbolName: raw.symbolName,
    versions: [
      {
        text: raw.intent ?? 'Unknown intent',
        risk: 'medium',
        createdAt: raw.createdAt ?? Date.now()
      }
    ]
  };
}

async function getSymbolAtCursor(): Promise<vscode.DocumentSymbol | null> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) return null;

  const symbols =
    (await vscode.commands.executeCommand<vscode.DocumentSymbol[]>(
      'vscode.executeDocumentSymbolProvider',
      editor.document.uri
    )) ?? [];

  const pos = editor.selection.active;

  function find(list: vscode.DocumentSymbol[]): vscode.DocumentSymbol | null {
    for (const s of list) {
      if (s.range.contains(pos)) {
        return find(s.children) ?? s;
      }
    }
    return null;
  }

  return find(symbols);
}

/* ======================
   CodeLens Provider
====================== */

class IntentCodeLensProvider implements vscode.CodeLensProvider {
  constructor(private context: vscode.ExtensionContext) {}

  async provideCodeLenses(
    document: vscode.TextDocument
  ): Promise<vscode.CodeLens[]> {
    const symbols =
      (await vscode.commands.executeCommand<vscode.DocumentSymbol[]>(
        'vscode.executeDocumentSymbolProvider',
        document.uri
      )) ?? [];

    const repoId = vscode.workspace.name ?? 'unknown-repo';
    const lenses: vscode.CodeLens[] = [];

    const walk = (list: vscode.DocumentSymbol[]) => {
      for (const symbol of list) {
        const fingerprint = createSymbolFingerprint(repoId, symbol);
        const key = `intentMemory.${repoId}.${fingerprint}`;

        const raw = this.context.globalState.get<any>(key);
        const anchor = normalizeAnchor(raw);

        if (anchor && anchor.versions.length > 0) {
          const latest = anchor.versions[anchor.versions.length - 1];
          const version = anchor.versions.length;

          // Main intent lens
          lenses.push(
            new vscode.CodeLens(symbol.range, {
              title: `💡 Intent (v${version}) • ${latest.risk.toUpperCase()}: ${latest.text}`,
              command: ''
            })
          );

          // History lens (separate range!)
          const historyRange = new vscode.Range(
            symbol.range.start,
            symbol.range.start
          );

          lenses.push(
            new vscode.CodeLens(historyRange, {
              title: `🕒 View Intent History`,
              command: 'intentMemory.viewHistory'
            })
          );
        }

        if (symbol.children?.length) {
          walk(symbol.children);
        }
      }
    };

    walk(symbols);
    return lenses;
  }
}

/* ======================
   Activate
====================== */

export function activate(context: vscode.ExtensionContext) {
  // Register CodeLens
  context.subscriptions.push(
    vscode.languages.registerCodeLensProvider(
      { scheme: 'file' },
      new IntentCodeLensProvider(context)
    )
  );

  // Add Intent
  context.subscriptions.push(
    vscode.commands.registerCommand('intentMemory.add', async () => {
      const symbol = await getSymbolAtCursor();
      if (!symbol) {
        vscode.window.showWarningMessage('No symbol found');
        return;
      }

      const text = await vscode.window.showInputBox({
        prompt: `Why does "${symbol.name}" exist?`
      });
      if (!text) return;

      const risk = await vscode.window.showQuickPick(
        ['low', 'medium', 'high'],
        { placeHolder: 'Select risk level' }
      );
      if (!risk) return;

      const repoId = vscode.workspace.name ?? 'unknown-repo';
      const fingerprint = createSymbolFingerprint(repoId, symbol);
      const key = `intentMemory.${repoId}.${fingerprint}`;

      const existing = normalizeAnchor(
        context.globalState.get<any>(key)
      );

      const newVersion: IntentVersion = {
        text,
        risk: risk as any,
        createdAt: Date.now()
      };

      const anchor: DecisionAnchor = existing
        ? {
            fingerprint,
            symbolName: symbol.name,
            versions: [...existing.versions, newVersion]
          }
        : {
            fingerprint,
            symbolName: symbol.name,
            versions: [newVersion]
          };

      await context.globalState.update(key, anchor);

      vscode.window.showInformationMessage(
        `Intent saved (v${anchor.versions.length}) for ${symbol.name}`
      );
    })
  );

  // View History
  context.subscriptions.push(
    vscode.commands.registerCommand(
      'intentMemory.viewHistory',
      async () => {
        const symbol = await getSymbolAtCursor();
        if (!symbol) return;

        const repoId = vscode.workspace.name ?? 'unknown-repo';
        const fingerprint = createSymbolFingerprint(repoId, symbol);
        const key = `intentMemory.${repoId}.${fingerprint}`;

        const anchor = normalizeAnchor(
          context.globalState.get<any>(key)
        );

        if (!anchor || anchor.versions.length === 0) {
          vscode.window.showInformationMessage('No intent history');
          return;
        }

        const items = anchor.versions
          .map((v, i) => ({
            label: `v${i + 1} • ${v.risk.toUpperCase()}`,
            description: v.text,
            detail: new Date(v.createdAt).toLocaleString()
          }))
          .reverse();

        await vscode.window.showQuickPick(items, {
          title: `Intent History — ${symbol.name}`
        });
      }
    )
  );
}

export function deactivate() {}
