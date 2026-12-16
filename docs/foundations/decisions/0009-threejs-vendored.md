# 0009 three.js, vendored and pinned, no bundler

Date: 2026-12-13 · Status: Accepted

## Context
The client is static files for judges to open quickly. A bundler and npm tree add a supply chain to review (**P-supply**) and a build step that can break.

## Decision
Vendor one pinned three.js release with its MIT licence under `client/vendor/three/`, load it through an importmap, write the client as plain ES modules.

## Consequences
No tree-shaking; three.js is about 0.2 MB gzipped, inside budget. Upgrading is a deliberate copy and a version file change.

## What would change it
Client code large enough that load time suffers without bundling.
