# MCP Fabric VS Code Tools

This extension exposes the MCP Fabric demo as **VS Code extension tools** so you can use it in Chat even when custom MCP servers are blocked by policy.

## What it does

It provides these tools in VS Code Chat:

- `#resolve_query`
- `#plan_query`
- `#execute_plan`
- `#get_session_state`
- `#clear_session`

Internally, these tools call the local MCP Fabric HTTP runtime at `http://127.0.0.1:3333/mcp` and return the full structured trace from that runtime.

## Prerequisites

Open the **repo root** in one VS Code window when you want to run the demo services and Fabric runtime.

Your environment already needs:

- VS Code 1.109+
- GitHub Copilot enabled
- `chat.extensionTools.enabled = true`

## Fast start

### 1. Start the demo backend services

From the repo root:

```bash
npm install
npm run demo:start-services
```

### 2. Generate catalogs

From the repo root:

```bash
npm run demo:generate
```

### 3. Start the local Fabric HTTP runtime

From the repo root:

```bash
npm run demo:start-fabric-http
```

### 4. Run the extension in VS Code

Open **this folder** (`apps/vscode-extension`) in VS Code and press `F5`.

That launches the **Extension Development Host**.

### 5. Use the tools in Chat

In the Extension Development Host Chat, try:

```text
Use #resolve_query. Find trades for counterparty CP-001. Show the action plan, selected resources, selected tools, payload construction, API execution trace, and final synthesized answer.
```

Other good prompts:

```text
Use #resolve_query. Show JPMC broker outstanding for USD, then enrich the top issuer and top investor with reference data.
```

```text
Use #plan_query. Compare broker USD outstanding with DTCC intraday USD obligations and explain the aggregation plan before execution.
```

```text
Use #get_session_state. Show what is currently remembered for session demo-1.
```

## Helpful commands

- `MCP Fabric: Start Demo Services`
- `MCP Fabric: Generate Catalogs`
- `MCP Fabric: Start Fabric HTTP`
- `MCP Fabric: Show Demo Prompts`
- `MCP Fabric: Check Connectivity`

## Notes

- This extension does **not** depend on VS Code MCP registration.
- It uses **extension tools**, which are separate from MCP tools.
- The underlying Fabric runtime still provides the planning, execution trace, memory, entity chaining, and synthesis logic.
