const vscode = require('vscode');

function activate(context) {
  const runtime = new FabricRuntime(context);

  context.subscriptions.push(
    vscode.lm.registerTool('resolve_query', new ResolveQueryTool(runtime)),
    vscode.lm.registerTool('plan_query', new PlanQueryTool(runtime)),
    vscode.lm.registerTool('execute_plan', new ExecutePlanTool(runtime)),
    vscode.lm.registerTool('get_session_state', new GetSessionStateTool(runtime)),
    vscode.lm.registerTool('clear_session', new ClearSessionTool(runtime)),
    vscode.commands.registerCommand('mcpFabric.startDemoServices', () => runtime.runWorkspaceCommand('MCP Fabric Demo Services', 'npm run demo:start-services')),
    vscode.commands.registerCommand('mcpFabric.generateCatalogs', () => runtime.runWorkspaceCommand('MCP Fabric Generate Catalogs', 'npm run demo:generate')),
    vscode.commands.registerCommand('mcpFabric.startFabricHttp', () => runtime.runWorkspaceCommand('MCP Fabric HTTP Runtime', 'npm run demo:start-fabric-http')),
    vscode.commands.registerCommand('mcpFabric.showDemoPrompts', () => runtime.showDemoPrompts()),
    vscode.commands.registerCommand('mcpFabric.checkConnectivity', async () => {
      try {
        const status = await runtime.checkConnectivity();
        await runtime.showJsonDocument('mcp-fabric-connectivity.json', status);
      } catch (error) {
        vscode.window.showErrorMessage(formatError(error));
      }
    })
  );
}

function deactivate() {}

class FabricRuntime {
  constructor(context) {
    this.context = context;
    this.output = vscode.window.createOutputChannel('MCP Fabric Tools');
  }

  getWorkspaceRoot() {
    const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
    if (!folder) {
      throw new Error('Open the MCP Fabric workspace folder first.');
    }
    return folder.uri.fsPath;
  }

  getConfig() {
    const root = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
    return vscode.workspace.getConfiguration('mcpFabricTools', root ? root.uri : undefined);
  }

  getDefaultSessionId() {
    return this.getConfig().get('defaultSessionId', 'demo-1');
  }

  getFabricServerUrl() {
    return this.getConfig().get('fabricServerUrl', 'http://127.0.0.1:3333/mcp');
  }

  getHealthUrl() {
    return this.getConfig().get('healthUrl', 'http://127.0.0.1:3333/healthz');
  }

  async callFabricTool(toolName, argumentsObject) {
    const requestBody = {
      jsonrpc: '2.0',
      id: `fabric-${Date.now()}`,
      method: 'tools/call',
      params: {
        name: toolName,
        arguments: argumentsObject || {}
      }
    };

    const url = this.getFabricServerUrl();
    let response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody)
      });
    } catch (error) {
      throw new Error(
        `Could not reach the Fabric runtime at ${url}. Start it with the command 'MCP Fabric: Start Fabric HTTP'. Original error: ${formatError(error)}`
      );
    }

    const text = await response.text();
    if (!response.ok) {
      throw new Error(`Fabric runtime returned HTTP ${response.status}: ${text}`);
    }

    let payload;
    try {
      payload = JSON.parse(text);
    } catch (error) {
      throw new Error(`Fabric runtime returned non-JSON content: ${text}`);
    }

    if (payload.error) {
      const message = payload.error && payload.error.message ? payload.error.message : JSON.stringify(payload.error);
      throw new Error(`Fabric runtime error: ${message}`);
    }

    const result = payload.result || {};
    const content = Array.isArray(result.content) ? result.content : [];
    const textPart = content.find((part) => part && part.type === 'text' && typeof part.text === 'string');
    if (textPart) {
      const parsed = tryParseJson(textPart.text);
      return parsed === undefined ? { rawText: textPart.text } : parsed;
    }

    return result;
  }

  async checkConnectivity() {
    const healthUrl = this.getHealthUrl();
    let health = null;
    try {
      const response = await fetch(healthUrl);
      health = await response.json();
    } catch (error) {
      health = {
        ok: false,
        url: healthUrl,
        error: formatError(error)
      };
    }

    let tools = null;
    try {
      tools = await this.callJsonRpcToolsList();
    } catch (error) {
      tools = {
        ok: false,
        error: formatError(error)
      };
    }

    return {
      checkedAt: new Date().toISOString(),
      fabricServerUrl: this.getFabricServerUrl(),
      healthUrl,
      health,
      tools
    };
  }

  async callJsonRpcToolsList() {
    const body = {
      jsonrpc: '2.0',
      id: `tools-${Date.now()}`,
      method: 'tools/list',
      params: {}
    };

    const response = await fetch(this.getFabricServerUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${text}`);
    }
    const payload = JSON.parse(text);
    return payload.result || payload;
  }

  async invoke(toolName, input, defaults) {
    const effectiveInput = Object.assign({}, defaults || {}, input || {});
    if ('sessionId' in effectiveInput && !effectiveInput.sessionId) {
      effectiveInput.sessionId = this.getDefaultSessionId();
    }
    return this.callFabricTool(toolName, effectiveInput);
  }

  async showJsonDocument(fileName, value) {
    const pretty = JSON.stringify(value, null, 2);
    const document = await vscode.workspace.openTextDocument({
      content: pretty,
      language: 'json'
    });
    await vscode.window.showTextDocument(document, { preview: false });
  }

  runWorkspaceCommand(title, command) {
    const cwd = this.getWorkspaceRoot();
    const terminal = vscode.window.createTerminal({
      name: title,
      cwd
    });
    terminal.show(true);
    terminal.sendText(command, true);
    this.output.appendLine(`[${new Date().toISOString()}] ${title}: ${command}`);
  }

  async showDemoPrompts() {
    const examples = [
      'Use #resolve_query. Find trades for counterparty CP-001. Show the action plan, selected resources, selected tools, payload construction, API execution trace, and final synthesized answer.',
      'Use #resolve_query. Show JPMC broker outstanding for USD, then enrich the top issuer and top investor with reference data.',
      'Use #resolve_query. Get trade T-1001, then check its counterparty limit, and explain whether settlement looks safe with evidence.',
      'Use #plan_query. Compare broker USD outstanding with DTCC intraday USD obligations and explain the aggregation plan before execution.',
      'Use #get_session_state. Show what is currently remembered for session demo-1.'
    ];
    const content = examples.map((item, index) => `${index + 1}. ${item}`).join('\n\n');
    const document = await vscode.workspace.openTextDocument({
      content,
      language: 'markdown'
    });
    await vscode.window.showTextDocument(document, { preview: false });
  }
}

class BaseProxyTool {
  constructor(runtime, fabricToolName, title, buildDefaults) {
    this.runtime = runtime;
    this.fabricToolName = fabricToolName;
    this.title = title;
    this.buildDefaults = buildDefaults || (() => ({}));
  }

  async prepareInvocation(options) {
    const shownInput = JSON.stringify(options.input || {}, null, 2);
    return {
      invocationMessage: this.title,
      confirmationMessages: {
        title: this.title,
        message: new vscode.MarkdownString(
          `Invoke **${this.fabricToolName}** with:

\`\`\`json
${shownInput}
\`\`\``
        )
      }
    };
  }

  async invoke(options) {
    const result = await this.runtime.invoke(this.fabricToolName, options.input, this.buildDefaults(this.runtime, options.input || {}));
    return new vscode.LanguageModelToolResult([
      new vscode.LanguageModelTextPart(JSON.stringify(result, null, this.runtime.getConfig().get('alwaysShowPrettyJson', true) ? 2 : 0))
    ]);
  }
}

class ResolveQueryTool extends BaseProxyTool {
  constructor(runtime) {
    super(runtime, 'fabric_resolve_query', 'Resolve business query', (rt, input) => ({
      sessionId: input.sessionId || rt.getDefaultSessionId(),
      autoExecute: true,
      maxCandidates: 4,
      reuseCached: true
    }));
  }
}

class PlanQueryTool extends BaseProxyTool {
  constructor(runtime) {
    super(runtime, 'fabric_plan_query', 'Plan business query', (rt, input) => ({
      sessionId: input.sessionId || rt.getDefaultSessionId(),
      maxCandidates: 4
    }));
  }
}

class ExecutePlanTool extends BaseProxyTool {
  constructor(runtime) {
    super(runtime, 'fabric_execute_plan', 'Execute saved plan', (rt, input) => ({
      sessionId: input.sessionId || rt.getDefaultSessionId(),
      reuseCached: true
    }));
  }
}

class GetSessionStateTool extends BaseProxyTool {
  constructor(runtime) {
    super(runtime, 'fabric_get_session_state', 'Get session state', (rt, input) => ({
      sessionId: input.sessionId || rt.getDefaultSessionId()
    }));
  }
}

class ClearSessionTool extends BaseProxyTool {
  constructor(runtime) {
    super(runtime, 'fabric_clear_session', 'Clear session memory', (rt, input) => ({
      sessionId: input.sessionId || rt.getDefaultSessionId()
    }));
  }
}

function tryParseJson(text) {
  if (typeof text !== 'string') {
    return undefined;
  }
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function formatError(error) {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

module.exports = {
  activate,
  deactivate
};
