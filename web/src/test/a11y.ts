import { axe } from "vitest-axe";
import { expect } from "vitest";

export interface BlockingAxeViolation {
  id: string;
  impact: string;
  help: string;
  nodes: string[];
}

/**
 * Runs axe-core against a rendered container and asserts zero "serious" or
 * "critical" violations. Moderate/minor findings are returned for callers that
 * want to inspect them, but only serious/critical findings fail the gate.
 */
export async function expectNoSeriousOrCriticalAxeViolations(
  container: Element,
): Promise<BlockingAxeViolation[]> {
  const results = await axe(container);
  const blocking: BlockingAxeViolation[] = results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => ({
      id: violation.id,
      impact: violation.impact ?? "unknown",
      help: violation.help,
      nodes: violation.nodes.map((node) => node.target.join(" ")),
    }));

  expect(
    blocking,
    blocking.length > 0
      ? `Serious/critical axe violations:\n${JSON.stringify(blocking, null, 2)}`
      : undefined,
  ).toEqual([]);

  return blocking;
}
