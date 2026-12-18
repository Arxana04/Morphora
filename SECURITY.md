# Security policy

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

Report privately through GitHub: **Security → Report a vulnerability** on
[Arxana04/Morphora](https://github.com/Arxana04/Morphora/security/advisories/new).
Include what you found, how to reproduce it, and the impact you expect.

You can expect an acknowledgement within 3 working days and a status update
within 10. Once a fix ships we credit reporters who want credit.

## Supported versions

Only the latest `main` branch and the deployed site receive security fixes.

## What is in scope

| Area | What we protect |
| --- | --- |
| Asset loading | Registry and GLB inputs are validated: safe URLs only, size / triangle / texture limits, no external resources in imported models. |
| Saved characters | Configs from IndexedDB and JSON imports are schema-validated and sanitised before use. |
| AI bridge (`packages/morphora-mcp`) | Runs only on the local dev/preview server. Agent endpoints need a per-session random token stored in `.morphora/agent.json` (mode 0600, git-ignored); browser endpoints accept same-origin requests only. The static site has no bridge. |
| MCP server | Reads only files the agent names explicitly, checks their type by content, and writes exports only to explicit absolute paths without overwriting by default. |

Out of scope: issues that need an attacker to already control your machine or
your browser profile, and denial of service against your own local dev server.
