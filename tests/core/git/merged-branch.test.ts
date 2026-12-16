import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isBranchMergedIntoDefaultBranch } from '@/core/git/merged-branch';
import { runGit } from '../../helpers';

const roots: string[] = [];

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function newRoot(name: string): string {
  const root = mkdtempSync(join(process.env.CC_SAFETY_NET_TEST_TMPDIR ?? tmpdir(), name));
  roots.push(root);
  return root;
}

function commitFile(cwd: string, name: string, content: string, message: string): void {
  writeFileSync(join(cwd, name), content);
  runGit(['add', name], cwd);
  runGit(['-c', 'commit.gpgsign=false', 'commit', '-m', message], cwd);
}

function initRepository(root: string, branch: string): string {
  const repository = join(root, 'repo');
  runGit(['init', '-b', branch, repository], root);
  commitFile(repository, 'file.txt', 'initial\n', 'initial');
  return repository;
}

function addFeatureBranch(repository: string): void {
  runGit(['checkout', '-b', 'feature'], repository);
  commitFile(repository, 'feature.txt', 'feature\n', 'feature work');
}

function mergeFeatureInto(repository: string, branch: string): void {
  runGit(['checkout', branch], repository);
  runGit(['merge', 'feature'], repository);
}

describe('isBranchMergedIntoDefaultBranch', () => {
  test('a branch merged into the default branch is merged', () => {
    const repository = initRepository(newRoot('merged-branch-'), 'main');
    addFeatureBranch(repository);
    mergeFeatureInto(repository, 'main');

    expect(isBranchMergedIntoDefaultBranch(repository, null, 'feature')).toBe(true);
    expect(isBranchMergedIntoDefaultBranch(repository, null, 'missing')).toBe(false);
  });

  test('an unmerged branch is not merged', () => {
    const repository = initRepository(newRoot('unmerged-branch-'), 'main');
    addFeatureBranch(repository);

    expect(isBranchMergedIntoDefaultBranch(repository, null, 'feature')).toBe(false);
  });

  test('the origin remote tracking ref resolves the default branch without origin HEAD', () => {
    const root = newRoot('remote-branch-');
    const seed = initRepository(root, 'main');
    const origin = join(root, 'origin.git');
    runGit(['init', '--bare', '-b', 'main', origin], root);
    runGit(['remote', 'add', 'origin', origin], seed);
    runGit(['push', '-u', 'origin', 'main'], seed);
    addFeatureBranch(seed);
    runGit(['push', '-u', 'origin', 'feature'], seed);
    mergeFeatureInto(seed, 'main');
    runGit(['push', 'origin', 'main'], seed);

    const work = join(root, 'work');
    runGit(['clone', origin, work], root);
    runGit(['symbolic-ref', '--delete', 'refs/remotes/origin/HEAD'], work);

    expect(isBranchMergedIntoDefaultBranch(work, 'origin', 'feature')).toBe(true);
    expect(isBranchMergedIntoDefaultBranch(work, 'origin', 'never-pushed')).toBe(false);
  });

  test('local branches resolve the default branch when no remote exists', () => {
    const repository = initRepository(newRoot('local-branch-'), 'master');
    addFeatureBranch(repository);
    mergeFeatureInto(repository, 'master');

    expect(isBranchMergedIntoDefaultBranch(repository, 'origin', 'feature')).toBe(true);
  });

  test('a missing git binary fails closed', () => {
    const root = newRoot('no-binary-');
    expect(isBranchMergedIntoDefaultBranch(root, 'origin', 'feature', null)).toBe(false);
  });
});
