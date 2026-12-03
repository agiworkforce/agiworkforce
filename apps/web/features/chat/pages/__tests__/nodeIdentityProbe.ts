import { expect } from 'vitest';

export type NodeProbe = {
  nodes: Record<string, Element | null>;
  removed: string[];
  stop: () => void;
};

export function probeNodeIdentity(root: ParentNode, selectors: Record<string, string>): NodeProbe {
  const nodes: Record<string, Element | null> = {};
  for (const [name, selector] of Object.entries(selectors))
    nodes[name] = root.querySelector(selector);
  const removed: string[] = [];
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.removedNodes) {
        for (const [name, tracked] of Object.entries(nodes)) {
          if (tracked && (node === tracked || node.contains(tracked))) removed.push(name);
        }
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return { nodes, removed, stop: () => observer.disconnect() };
}

export function expectSameNodes(
  probe: NodeProbe,
  root: ParentNode,
  selectors: Record<string, string>,
): void {
  for (const [name, selector] of Object.entries(selectors)) {
    expect(probe.nodes[name], `${name} existed before`).not.toBeNull();
    expect(root.querySelector(selector), `${name} is the same node`).toBe(probe.nodes[name]);
  }
  expect(probe.removed, 'nodes removed from the document').toEqual([]);
}
