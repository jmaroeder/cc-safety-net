import { spawnSync } from 'node:child_process';
import { getTrustedGitBinary, withoutGitConfigEnv } from './worktree';

const MERGE_CHECK_TIMEOUT_MS = 5000;
const MAX_DEFAULT_BRANCH_COMMITS_SINCE_FORK = 200;

type GitRun = (args: readonly string[]) => string | null;

export function isBranchMergedIntoDefaultBranch(
  cwd: string,
  remote: string | null,
  branch: string,
  gitBinary: string | null = getTrustedGitBinary(),
): boolean {
  if (gitBinary === null) return false;
  const run = makeGitRunner(gitBinary, cwd);
  const tip = resolveBranchTip(run, remote, branch);
  if (tip === null) return false;
  const defaultBranch = resolveDefaultBranchRef(run);
  if (defaultBranch === null) return false;
  if (run(['merge-base', '--is-ancestor', tip, defaultBranch]) !== null) return true;
  const cherry = run(['cherry', defaultBranch, tip]);
  if (
    cherry !== null &&
    cherry.length > 0 &&
    !cherry.split('\n').some((line) => line.startsWith('+'))
  ) {
    return true;
  }
  const forkPoint = run(['merge-base', tip, defaultBranch]);
  if (forkPoint === null) return false;
  const branchTree = run(['rev-parse', `${tip}^{tree}`]);
  if (branchTree === null) return false;
  const defaultBranchTrees = run([
    'log',
    `-n${MAX_DEFAULT_BRANCH_COMMITS_SINCE_FORK}`,
    '--format=%T',
    `${forkPoint}..${defaultBranch}`,
  ]);
  return defaultBranchTrees !== null && defaultBranchTrees.split('\n').includes(branchTree);
}

function makeGitRunner(gitBinary: string, cwd: string): GitRun {
  return (args) => {
    const result = spawnSync(gitBinary, [...args], {
      cwd,
      encoding: 'utf8',
      env: withoutGitConfigEnv(process.env),
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: MERGE_CHECK_TIMEOUT_MS,
    });
    if (result.error !== undefined || result.status !== 0) return null;
    return result.stdout.trim();
  };
}

function resolveBranchTip(run: GitRun, remote: string | null, branch: string): string | null {
  const candidates = [
    ...(remote === null ? [] : [`refs/remotes/${remote}/${branch}`]),
    `refs/heads/${branch}`,
  ];
  return (
    candidates
      .map((ref) => run(['rev-parse', '--verify', '--quiet', ref]))
      .find((tip) => tip !== null && tip.length > 0) ?? null
  );
}

function resolveDefaultBranchRef(run: GitRun): string | null {
  const head = run(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']);
  if (head !== null && head.length > 0) return head;
  const remoteCandidates = ['origin/main', 'origin/master'].map((ref) =>
    run(['rev-parse', '--verify', '--quiet', `refs/remotes/${ref}`]),
  );
  const resolvedRemote = remoteCandidates.find((ref) => ref !== null && ref.length > 0);
  if (resolvedRemote !== undefined) return resolvedRemote;
  const localCandidates = ['main', 'master'].map((ref) =>
    run(['rev-parse', '--verify', '--quiet', `refs/heads/${ref}`]),
  );
  return localCandidates.find((ref) => ref !== null && ref.length > 0) ?? null;
}
