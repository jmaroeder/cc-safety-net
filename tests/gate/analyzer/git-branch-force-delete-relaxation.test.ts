import { afterAll, describe, expect, test } from 'bun:test';
import { realpathSync } from 'node:fs';
import { getBranchForceDeleteMergedRelaxationForMatch } from '@/gate/analyzer/git/branch-force-delete-relaxation';
import { createPushDeleteWorktreeFixture } from '../../helpers';
import {
  expectGitRelaxationMatrix,
  type GitRelaxationMatrixRow,
  makeGitRelaxationRunner,
} from './git-relaxation-helpers';

const fixture = createPushDeleteWorktreeFixture({ localFeatureBranches: true });

afterAll(() => {
  fixture.cleanup();
});

describe('branch force-delete merged-branch relaxation', () => {
  const relaxationFor = makeGitRelaxationRunner(
    getBranchForceDeleteMergedRelaxationForMatch,
    fixture,
  );

  const rows: readonly GitRelaxationMatrixRow[] = [
    { line: 'git branch -D merged-feature', relaxed: true },
    { line: 'git branch --delete --force merged-feature', relaxed: true },
    { line: 'git branch -d -f merged-feature', relaxed: true },
    { line: 'git branch --force --delete squash-feature', relaxed: true },
    {
      line: `git branch -D ${fixture.mergedBranch} ${fixture.squashMergedBranch}`,
      relaxed: true,
    },
    { line: 'git branch -D unmerged-feature', relaxed: false },
    {
      line: `git branch -D ${fixture.mergedBranch} ${fixture.unmergedBranch}`,
      relaxed: false,
    },
    { line: 'git branch -D never-created', relaxed: false },
    { line: 'git branch -D', relaxed: false },
    { line: 'git branch -Dv merged-feature', relaxed: false },
    { line: 'git branch -D merged*', relaxed: false },
    { line: 'git branch -D "$BRANCH"', relaxed: false },
    {
      line: 'git branch -D merged-feature',
      options: { worktreeMode: false },
      relaxed: false,
    },
    {
      line: 'git branch -D merged-feature',
      options: { cwd: fixture.mainWorktree },
      relaxed: false,
    },
    {
      line: 'git branch -D merged-feature',
      options: { dynamicArguments: true },
      relaxed: false,
    },
    {
      line: 'git branch -D merged-feature',
      options: { variables: { GIT_DIR: '/tmp/elsewhere' } },
      relaxed: false,
    },
    {
      line: 'git branch -D merged-feature',
      options: { assignments: new Map([['GIT_WORK_TREE', '/tmp/elsewhere']]) },
      relaxed: false,
    },
    { line: 'git --git-dir=.git branch -D merged-feature', relaxed: false },
    {
      line: `git -C ${fixture.linkedWorktree} branch -D merged-feature`,
      relaxed: false,
    },
  ];

  test('the matrix relaxes merged-branch deletes only when every gate holds', () => {
    expectGitRelaxationMatrix(rows, relaxationFor, {
      kind: 'branch-force-delete-merged',
      reason: 'git branch -D force-deletes',
      gitCwd: realpathSync(fixture.linkedWorktree),
    });
  });

  test('the linked worktree check reads facts from the execution cwd', () => {
    const relaxation = relaxationFor('git branch -D merged-feature', {
      cwd: fixture.linkedWorktree,
    });
    expect(relaxation).not.toBeNull();
    expect(relaxationFor('git branch -D merged-feature', { cwd: fixture.rootDir })).toBeNull();
  });
});
