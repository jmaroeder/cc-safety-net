import { afterAll, describe, expect, test } from 'bun:test';
import { realpathSync } from 'node:fs';
import { getPushDeleteMergedRelaxationForMatch } from '@/gate/analyzer/git/push-delete-relaxation';
import { createPushDeleteWorktreeFixture } from '../../helpers';
import { type GitRelaxationRowOptions, makeGitRelaxationRunner } from './git-relaxation-helpers';

const fixture = createPushDeleteWorktreeFixture();

afterAll(() => {
  fixture.cleanup();
});

describe('push-delete merged-branch relaxation', () => {
  const relaxationFor = makeGitRelaxationRunner(getPushDeleteMergedRelaxationForMatch, fixture);

  const rows: readonly {
    readonly line: string;
    readonly options?: GitRelaxationRowOptions;
    readonly relaxed: boolean;
  }[] = [
    { line: 'git push --delete origin merged-feature', relaxed: true },
    { line: 'git push -d origin merged-feature', relaxed: true },
    { line: 'git push --delete origin squash-feature', relaxed: true },
    {
      line: `git push --delete origin ${fixture.mergedBranch} ${fixture.squashMergedBranch}`,
      relaxed: true,
    },
    { line: 'git push --delete origin unmerged-feature', relaxed: false },
    {
      line: `git push --delete origin ${fixture.mergedBranch} ${fixture.unmergedBranch}`,
      relaxed: false,
    },
    { line: 'git push --delete origin never-pushed', relaxed: false },
    { line: 'git push --delete upstream merged-feature', relaxed: false },
    {
      line: 'git push --delete origin merged-feature',
      options: { worktreeMode: false },
      relaxed: false,
    },
    {
      line: 'git push --delete origin merged-feature',
      options: { cwd: fixture.mainWorktree },
      relaxed: false,
    },
    { line: 'git push origin :merged-feature', relaxed: false },
    { line: 'git push --delete --prune origin merged-feature', relaxed: false },
    { line: 'git push --delete origin "$BRANCH"', relaxed: false },
    {
      line: 'git push --delete origin merged-feature',
      options: { dynamicArguments: true },
      relaxed: false,
    },
    {
      line: 'git push --delete origin merged-feature',
      options: { variables: { GIT_DIR: '/tmp/elsewhere' } },
      relaxed: false,
    },
    {
      line: 'git push --delete origin merged-feature',
      options: { assignments: new Map([['GIT_WORK_TREE', '/tmp/elsewhere']]) },
      relaxed: false,
    },
    { line: 'git --git-dir=.git push --delete origin merged-feature', relaxed: false },
    {
      line: `git -C ${fixture.linkedWorktree} push --delete origin merged-feature`,
      relaxed: false,
    },
  ];

  test('the matrix relaxes merged-branch deletes only when every gate holds', () => {
    for (const row of rows) {
      const relaxation = relaxationFor(row.line, row.options);
      expect(relaxation !== null, row.line).toBe(row.relaxed);
      if (row.relaxed) {
        expect(relaxation?.kind).toBe('push-delete-merged');
        expect(relaxation?.originalReason).toContain('git push deletes remote refs');
        expect(relaxation?.gitCwd).toBe(realpathSync(fixture.linkedWorktree));
      }
    }
  });

  test('the linked worktree check reads facts from the execution cwd', () => {
    const relaxation = relaxationFor('git push --delete origin merged-feature', {
      cwd: fixture.linkedWorktree,
    });
    expect(relaxation).not.toBeNull();
    expect(
      relaxationFor('git push --delete origin merged-feature', { cwd: fixture.rootDir }),
    ).toBeNull();
  });
});
