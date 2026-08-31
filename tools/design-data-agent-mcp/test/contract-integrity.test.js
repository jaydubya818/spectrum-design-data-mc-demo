// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0.

import test from "ava";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "fs";
import { dirname, join } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import { createReadTools } from "../src/tools/read.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const skillPath = join(root, "skills", "design-data", "SKILL.md");
const readToolSource = readFileSync(join(root, "src", "tools", "read.js"), "utf-8");
const configSource = readFileSync(join(root, "src", "config.js"), "utf-8");

const approvedClaims = [
  {
    id: "describe-component-document",
    text: "Returns the component JSON document",
  },
  {
    id: "describe-component-relationships",
    text: "its companion\n`relationships/<id>.json` document as the `relationships` property",
  },
  {
    id: "describe-component-source",
    text: "read from `DESIGN_DATA_COMPONENTS` or the installed `@adobe/spectrum-design-data`\npackage",
  },
  {
    id: "describe-component-cascade-scope",
    text: "it does not come from `DESIGN_DATA_PATH` and is not changed by an active token\n cascade".replace("\n ", "\n"),
  },
  {
    id: "token-dataset-path",
    text: "`DESIGN_DATA_PATH` is the token directory used by token read, validation, and authoring\ntools",
  },
  {
    id: "dataset-root-anchor",
    text: "`DESIGN_DATA_ROOT` anchors relative MCP path overrides",
  },
];

function evaluateContract(skill) {
  const errors = approvedClaims
    .filter(({ text }) => !skill.includes(text))
    .map(({ id }) => `missing approved contract claim: ${id}`);

  const describe = createReadTools().find(
    ({ name }) => name === "describe_component",
  );
  if (!describe) errors.push("missing implemented tool: describe_component");
  if (describe && describe.inputSchema.required?.join(",") !== "id") {
    errors.push("describe_component must require only id");
  }
  if (describe && describe.inputSchema.additionalProperties !== false) {
    errors.push("describe_component must reject additional properties");
  }

  const implementationClaims = [
    ["component source", "const componentsDir = config.componentsDir", readToolSource],
    ["relationship source", "const relationshipsDir = config.relationshipsDir", readToolSource],
    ["relationship response", "component.relationships = JSON.parse", readToolSource],
    ["token dataset path", "process.env.DESIGN_DATA_PATH", configSource],
    ["component path override", "process.env.DESIGN_DATA_COMPONENTS", configSource],
    ["relative path anchor", "process.env.DESIGN_DATA_ROOT", configSource],
  ];
  for (const [id, implementation, source] of implementationClaims) {
    if (!source.includes(implementation)) {
      errors.push(`missing implemented contract behavior: ${id}`);
    }
  }

  return errors;
}

test.serial(
  "approved skill contract passes, detects a controlled inconsistency, and passes after restoration",
  (t) => {
    const repositorySkill = readFileSync(skillPath, "utf-8");

    t.deepEqual(evaluateContract(repositorySkill), [], "initial valid pass");

    const fixtureDir = mkdtempSync(join(tmpdir(), "design-data-contract-"));
    const fixturePath = join(fixtureDir, "SKILL.md");
    t.teardown(() => rmSync(fixtureDir, { recursive: true, force: true }));
    writeFileSync(fixturePath, repositorySkill, "utf-8");

    const inconsistentSkill = repositorySkill.replace(
      approvedClaims[4].text,
      "`DESIGN_DATA_PATH` is the component directory",
    );
    t.not(inconsistentSkill, repositorySkill, "controlled fixture was injected");
    writeFileSync(fixturePath, inconsistentSkill, "utf-8");
    t.deepEqual(evaluateContract(readFileSync(fixturePath, "utf-8")), [
      "missing approved contract claim: token-dataset-path",
    ]);

    writeFileSync(fixturePath, repositorySkill, "utf-8");
    t.deepEqual(
      evaluateContract(readFileSync(fixturePath, "utf-8")),
      [],
      "restored valid pass",
    );
    t.is(
      readFileSync(skillPath, "utf-8"),
      repositorySkill,
      "repository skill content was not changed by the fixture",
    );
  },
);
