# Security policy

## Supported versions

animeStudio is pre-1.0: only the latest commit on `master` receives fixes.

## Reporting a vulnerability

Please **do not open a public issue**. Report it privately through
[GitHub's private vulnerability reporting](https://github.com/denerFernandes/animeStudio/security/advisories/new)
with:

- what an attacker can do, and under which conditions (for example a crafted `*.toon.json` or
  `*.scene.json` loaded by an app, the `toon` CLI, the editor);
- the smallest document or steps that reproduce it;
- the commit you tested.

You will get an answer within 7 days. Once a fix is ready it is released and the advisory published,
crediting you unless you prefer otherwise.

## Scope

Documents are data: loading an untrusted character or scene must never run code, read or write files
outside what the caller asked for, or hang the process. SVG art from documents is rendered as
markup, so apps that display documents from untrusted sources should sanitize the SVG they insert
into a page.
