# Ontolaw MCP

**Compare 2 to 12 jurisdictions at once, inside the chat you already use, and walk away with a cross-border decision you can act on.**

Ask in plain language in **ChatGPT, Claude, Cursor, VS Code, Claude Code, or Codex CLI**. Ontolaw lines up official statutes, tax treaties, licensing paths, and filing duties side by side and returns:

- **Pareto-optimal cross-border structures** for 2 to 12 jurisdictions, ranked, with the optimality proof
- **Official statutory fee totals** for a route, with anything still unconfirmed left unpriced instead of guessed
- **Bilateral tax treaty rules**: withholding, permanent establishment (PE), controlled foreign company (CFC), and economic substance
- **Profit allocation across jurisdictions**, noting excluded jurisdictions when a figure is not exact
- **P10 / P50 / P90 net-present-value sensitivity bands**, marked unavailable when not computed
- **Every figure backed by official source citations**, never inventing unverified numbers

Each answer comes back as **Decision, SOP, Contact, and Finance**, with a concrete next step that names an owner and a stop. No spreadsheets across a dozen government websites, no stitching treaty PDFs together by hand.

> **Try it free:** `ontolaw_pareto_optimize` and `ontolaw_treaty_lookup` are **free read-only tools (not charged)**. Start with one of the copy-paste prompts below.

**Not legal or tax advice.** Ontolaw does not replace a licensed lawyer or tax adviser. Statutes, tax rates, treaty positions, and fees follow the official page retrieved for that run and may have changed. Check the source and its date before you rely on a figure.

![Stay in the chat you already use, operational decision and playbook, the next step names an owner and a stop, trust](https://legalarbitrage.win/brand/npm-path.png)

## Start in under a minute

Two ways in. Both sign in with Google (OAuth 2.1).

**Remote MCP, nothing to install.** Paste this URL into your client's custom connector / MCP server settings:

```
https://legalarbitrage.win/mcp
```

**Local, one line.** Node.js 22 or newer, on macOS, Linux, or Windows:

```bash
npx -y @engineering-science/ontolaw
```

Then paste a prompt from the next section.

## Copy-paste prompts that show the value

- "Use Ontolaw: compare Ireland, Singapore, and Hong Kong as the holding company for software IP. Use official corporation tax rates and the Ireland-Hong Kong and Ireland-Singapore tax treaties. Do not propose a shell with no staff and no decisions."
- "Use Ontolaw: we want an Asia-Pacific headquarters in Singapore and some posts in Dubai. Which roles still need a working-time check, and which job titles do not decide the rule?"
- "Use Ontolaw: for digital-asset custody and exchange, compare the Singapore, Dubai, and EU licence paths. Do not describe the service as authorised before a licence exists."
- "Use Ontolaw: separate AI training fields from customer records for customers in the EU, Japan, and Singapore. Which records stay until a lawful transfer tool is in place?"
- "Use ontolaw_treaty_lookup for dividend withholding from IE to HK." *(free)*
- "Use ontolaw_pareto_optimize on SG, HK, and IE for dividend flows." *(free)*

## Setup details

### ChatGPT Web (remote MCP)

1. In ChatGPT Web, open **Plugins → Add → Add custom MCP server**.
2. Enter:
   - **Name**: `Ontolaw`
   - **MCP Server URL**: `https://legalarbitrage.win/mcp`
   - **Authentication**: `OAuth`
3. Leave **Client ID** blank. `https://legalarbitrage.win/.well-known/oauth-authorization-server` publishes an RFC 7591 dynamic client registration endpoint at `https://legalarbitrage.win/mcp/oauth/register` and CIMD (`client_id_metadata_document_supported: true`). ChatGPT registers automatically. Callback URLs such as `https://chatgpt.com/connector_platform_oauth_redirect` are accepted.
4. Confirm trust, click **Create**, and sign in with Google when prompted.

### Claude Desktop and Cursor (remote MCP)

Add a custom connector with URL `https://legalarbitrage.win/mcp` and OAuth. If your build still uses a local config file, use this `mcpServers` block:

```json
{
  "mcpServers": {
    "ontolaw": {
      "url": "https://legalarbitrage.win/mcp"
    }
  }
}
```

### Local install via `npx` (Claude Desktop, Cursor, VS Code, Claude Code, Codex CLI)

The first request opens your browser for Google sign-in (loopback OAuth 2.1 + PKCE with public client `ontolaw-mcp`). Keep the app open until the browser returns to it.

**Claude Desktop, Cursor, Windsurf, and other clients that read `mcpServers`**

```json
{
  "mcpServers": {
    "ontolaw": {
      "command": "npx",
      "args": ["-y", "@engineering-science/ontolaw"]
    }
  }
}
```

**VS Code** (`.vscode/mcp.json`)

```json
{
  "servers": {
    "ontolaw": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@engineering-science/ontolaw"]
    }
  }
}
```

**Claude Code**

```bash
claude mcp add ontolaw -- npx -y @engineering-science/ontolaw
```

**Codex CLI**

```bash
codex mcp add ontolaw -- npx -y @engineering-science/ontolaw
```

Save the config, restart the client, and open a chat.

## Tools

All four tools are read-only. `ontolaw_pareto_optimize` and `ontolaw_treaty_lookup` are **free (not charged)**. A goal brief or structure plan uses the same point rules as [legalarbitrage.win](https://legalarbitrage.win).

| Tool | What you get | Cost |
| --- | --- | --- |
| `ontolaw_pareto_optimize` | Pareto-optimal routes for 2 to 12 jurisdictions: rank, effective tax, statutory costs, the optimality proof, and official citation URLs. | **Free** |
| `ontolaw_treaty_lookup` | Bilateral withholding, permanent establishment, controlled foreign company, and economic substance rules for one pair of jurisdictions. | **Free** |
| `ontolaw_goal_brief` | Decision, SOP, Contact, and Finance for a goal. Answer follow-up questions to refine the next round. `ontologyMode` is `llm` (Ontolaw-AI-1) or `fallback` (Ontolaw-Basic-0.6). | Same point rules as the site |
| `ontolaw_global_structure_plan` | A cross-border company, residence, and nationality planning brief. Optional `structureFacts` records activity, current arrangement, cross-border business, regulated activity, contracts, revenue collections, staff, customer data, distinct workstreams, and whether a counterparty or funding line must stay separate. Each value is an enum such as `yes`, `no`, or `unknown` (activity also allows `software`, `business_services`, `mixed_software_services`, `outside_supported_scope`). | Same point rules as the site |

`ontolaw_global_structure_plan` and `ontolaw_pareto_optimize` can return:

- `paretoOptimalRoutes`: ranked routes with effective tax and official citations
- `treatyCorridors`: matched bilateral treaty and substance edges
- `multihopRoutes`: two-hop and three-hop routes
- `combinedOfficialTotal`: official statutory cash for a route when every hop has an exact fee, otherwise null
- `officialFeeSummary`: the summed official statutory total, with items still waiting on the user left unpriced
- `milpAllocation`: profit allocation across jurisdictions, noting excluded jurisdictions when a figure is not exact
- `sensitivityBands`: net-present-value sensitivity bands (P10, P50, P90), marked unavailable with null percentiles when not computed

`structureFacts` is an input on `ontolaw_global_structure_plan` only. The two free read-only tools do not take it.

Two analysis options match the site: **Ontolaw-AI-1** and **Ontolaw-Basic-0.6**. Plans and credits: [legalarbitrage.win/billing](https://legalarbitrage.win/billing).

## Sign-in and privacy

- Google sign-in with OAuth 2.1 and PKCE (S256). The client secret stays on the server.
- The access token is saved only on your computer, in `~/.ontolaw-mcp/session.json` with owner-only permissions. Delete that file to sign out.
- This package only connects to `https://legalarbitrage.win/mcp`.
- No runtime dependencies.

## MCP protocol

Implements the current MCP specification, revision **2026-07-28**: per-request protocol metadata, `server/discover`, and the standard Streamable HTTP request headers. Clients on earlier revisions (2025-11-25, 2025-06-18, 2025-03-26, 2024-11-05) that start with `initialize` keep working.

## Troubleshooting

- **The browser did not open.** The sign-in URL is printed to the client's MCP log. Open it yourself.
- **Sign-in again.** Delete `~/.ontolaw-mcp/session.json` and send a new request.
- **`npx` is not found.** Install Node.js 22 or newer from [nodejs.org](https://nodejs.org/).

## Links

- Site: [legalarbitrage.win](https://legalarbitrage.win)
- Founder: [Zereo Wu](https://zereo.me/)
- Plans: [legalarbitrage.win/billing](https://legalarbitrage.win/billing)
- Terms: [legalarbitrage.win/legal/terms](https://legalarbitrage.win/legal/terms)
- Privacy: [legalarbitrage.win/legal/privacy](https://legalarbitrage.win/legal/privacy)
- Contact: [contact@legalarbitrage.win](mailto:contact@legalarbitrage.win)

## License

[MIT](LICENSE)
