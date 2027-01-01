import axe from 'axe-core';

export async function violations(page) {
  await page.evaluate(axe.source);
  return page.evaluate(async () => {
    const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
    const results = await window.axe.run({ runOnly: { type: 'tag', values: tags } });
    return results.violations.map(({ id, nodes }) => [id, nodes.map(node => node.target)]);
  });
}
