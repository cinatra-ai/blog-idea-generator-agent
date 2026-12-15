// The consumer port of the idea generator's context slot is a STRING (cinatra-ai/cinatra#5944).
//
// The flow declares its slot only: core's loader (cinatra
// `docker/wayflow/context_subflow_injection.py`) injects the context step at mount and wires
// the slot's bindings to the executable node that takes them. Two roads reach that port:
//
//   - the agent on its own: the injected step's `contextSlotBindings` output is an ARRAY, and the
//     runtime casts an array to a string port (a JSON dump);
//   - the agent under a parent that supplies the slot: the loader gives this flow's start node
//     the input as a STRING (`_ensure_input`) and wires it to the same port, and the typed graph
//     refuses an edge from a string into an array.
//
// One string port serves both roads. These tests read the SHIPPED flow file.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const oas = JSON.parse(readFileSync(join(__dirname, "..", "cinatra", "oas.json"), "utf8"));
const refs = oas.$referenced_components;
const slots = oas.metadata?.cinatra?.contextSlots ?? [];

test("the idea slot's consumer port takes the bindings as a string, and nothing in the file feeds it", () => {
  const input = refs.generate.inputs.find((i) => i.title === "contextSlotBindings");
  assert.ok(input, "the generate step takes no context bindings");
  assert.equal(input.type, "string");
  assert.equal(input.json_schema, undefined, "a string input carries no array schema");
  const feeding = oas.data_flow_connections.filter(
    (e) => e.destination_node.$component_ref === "generate" && e.destination_input === "contextSlotBindings",
  );
  assert.deepEqual(feeding, [], "the loader wires this input; an edge here would be refused as a double wiring");
  assert.match(refs.generate.data.user, /\{\{ contextSlotBindings \}\}/);
});

test("every slot's consumer port is a string, so a parent can hand the slot down (the loader's input is a string)", () => {
  // One slot: the loader accepts the bare `contextSlotBindings` or `<slotId>ContextSlotBindings`.
  assert.equal(slots.length, 1, "more than one slot needs the qualified port names");
  for (const slot of slots) {
    const titles = new Set(["contextSlotBindings", `${slot.slotId}ContextSlotBindings`]);
    const takers = Object.entries(refs)
      .filter(([, c]) => c?.component_type !== "Flow")
      .flatMap(([id, c]) => (c?.inputs ?? []).filter((i) => titles.has(i.title)).map((i) => [id, i.title, i.type, i.json_schema]));
    assert.ok(takers.length > 0, `no step takes the bindings of ${slot.slotId}: the slot has no consumer`);
    for (const [id, title, type, schema] of takers) {
      assert.equal(type, "string", `${id} takes ${title} as ${type}`);
      assert.equal(schema, undefined, `${id} takes ${title} with an array schema`);
    }
  }
});

test("declares exactly these context slots, field for field", () => {
  // The declaration is what core's loader reads to inject the context step and what the host reads to
  // draw it: `selectionMode` decides whether a person is asked or the run preselects (autonomous
  // preselects, interactive waits), `resolutionMode`, the bounds and the accepted artifact types decide
  // what the screen offers and how many picks it takes. Written out literally, so a change of any
  // field of the slot fails this test.
  assert.deepEqual(slots, [
    {
      slotId: "ideaContext",
      acceptedArtifactExtensions: ["@cinatra-ai/brand-voice-artifact"],
      selectionMode: "interactive",
      resolutionMode: "accumulate",
      minItems: 0,
      maxItems: 5,
    },
  ]);
});
