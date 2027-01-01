export const fixtures = [
  { route: '/guides/reports/', source: 'test/fixtures/guide.md' },
  {
    route: '/blog/reports/', source: 'test/fixtures/post.md',
    article: {
      author: 'Example Author',
      date: '2026-03-01',
      description: 'Read a test failure and compare two reports.',
    },
  },
  { route: '/plugins/100/report/1.0.0/', source: 'test/fixtures/plugin/index.md' },
];
