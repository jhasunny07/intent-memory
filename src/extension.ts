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

/**
 * 🔒 MIGRATION + SAFETY
 * Converts old stored formats into the new versioned format
 */
function normalizeAnchor(raw: any): DecisionAnchor | null {
  if (!raw) return null;

  // Already correct format
  if (Array.isArray(raw.versions)) {
    return raw as DecisionAnchor;
  }

  // OLD FORMAT MIGRATION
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

  const position = editor.selection.active;

  function find(list: vscode.DocumentSymbol[]): vscode.DocumentSymbol | null {
    for (const s of list) {
      if (s.range.contains(position)) {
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

          lenses.push(
            new vscode.CodeLens(symbol.range, {
              title: `💡 Intent (v${anchor.versions.length}) • ${latest.risk.toUpperCase()}: ${latest.text}`,
              command: ''
            })
          );
        }

        if (symbol.children && symbol.children.length > 0) {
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
  console.log('intent-memory activated');

  // Register CodeLens
  const codeLensProvider = new IntentCodeLensProvider(context);
  context.subscriptions.push(
    vscode.languages.registerCodeLensProvider(
      { scheme: 'file' },
      codeLensProvider
    )
  );

  // Register Command
  const addIntentCommand = vscode.commands.registerCommand(
    'intentMemory.add',
    async () => {
      const symbol = await getSymbolAtCursor();
      if (!symbol) {
        vscode.window.showWarningMessage('No code symbol found');
        return;
      }

      const intentText = await vscode.window.showInputBox({
        prompt: `Why does "${symbol.name}" exist?`
      });
      if (!intentText) return;

      const risk = await vscode.window.showQuickPick(
        ['low', 'medium', 'high'],
        { placeHolder: 'Select risk level' }
      );
      if (!risk) return;

      const repoId = vscode.workspace.name ?? 'unknown-repo';
      const fingerprint = createSymbolFingerprint(repoId, symbol);
      const key = `intentMemory.${repoId}.${fingerprint}`;

      const rawExisting = context.globalState.get<any>(key);
      const existing = normalizeAnchor(rawExisting);

      const newVersion: IntentVersion = {
        text: intentText,
        risk: risk as 'low' | 'medium' | 'high',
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
    }
  );

  context.subscriptions.push(addIntentCommand);
}

export function deactivate() {}
