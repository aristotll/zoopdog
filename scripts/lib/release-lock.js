'use strict';

const { randomUUID } = require('node:crypto');

// Reserved infrastructure tag. It must not match the userscripts-v* release tag pattern.
const LOCK_TAG = 'zoopdog-userscripts-publish-lock';
const LOCK_REF = `refs/tags/${LOCK_TAG}`;
/** @typedef {(args: string[], input?: string) => string} GitHubApi */
/** @typedef {{assertOwned: () => void, beginPublication: () => void}} PublishLock */
/** @param {unknown} error */
const errorMessage = (error) => (error instanceof Error ? error.message : String(error));
/** @param {unknown} sha */
const isSha = (sha) => typeof sha === 'string' && /^[a-f0-9]{40}$/u.test(sha);

/**
 * GitHub Create Ref is atomic and fails for any existing reference. Each attempt
 * points the shared ref at a distinct annotated tag object, even for the same
 * source commit. A failed or ambiguous remote operation never triggers cleanup.
 * @param {{repo: string, commit: string, api: GitHubApi}} options
 * @template T
 * @param {(lock: PublishLock) => T} publish
 */
function withPublishLock({ repo, commit, api }, publish) {
  if (!isSha(commit)) throw new Error('Release manifest lacks a full commit SHA');
  const gitApi = `repos/${repo}/git`;
  const message = `Zoopdog userscripts publication lock: ${randomUUID()}`;
  const tagger = {
    name: 'Zoopdog release lock',
    email: 'zoopdog-publisher@example.invalid',
    date: new Date().toISOString(),
  };
  // Creating an object without a ref cannot hold a lock or publish an actual release.
  const marker = JSON.parse(
    api(
      ['--method', 'POST', `${gitApi}/tags`, '--input', '-'],
      JSON.stringify({ tag: LOCK_TAG, message, object: commit, type: 'commit', tagger })
    )
  );
  if (
    !isSha(marker?.sha) ||
    marker.tag !== LOCK_TAG ||
    marker.message !== message ||
    marker.object?.type !== 'commit' ||
    marker.object.sha !== commit
  ) {
    throw new Error('Could not verify the lock marker; no publication lock was requested');
  }

  const expected = marker.sha;
  const identity = `${LOCK_REF} in ${repo} (marker ${expected})`;
  const refUrl = `tags/${LOCK_TAG}`;
  /** @param {string} reply */
  const assertExpected = (reply) => {
    const ref = JSON.parse(reply);
    if (ref?.ref !== LOCK_REF || ref.object?.type !== 'tag' || ref.object.sha !== expected) {
      throw new Error('The publication lock does not match this publisher');
    }
  };
  const assertOwned = () => assertExpected(api(['--method', 'GET', `${gitApi}/ref/${refUrl}`]));

  try {
    assertExpected(
      api(['--method', 'POST', `${gitApi}/refs`, '--raw-field', `ref=${LOCK_REF}`, '--raw-field', `sha=${expected}`])
    );
    assertOwned();
  } catch (error) {
    throw new Error(
      `Could not confirm acquisition of ${identity}. Nothing was published by this attempt; inspect the lock before retrying: ${errorMessage(error)}`,
      { cause: error }
    );
  }

  function releaseOwnedLock() {
    // Only this owner removes the lock, once, after checking identity. The
    // recovery runbook forbids out-of-band removal while a holder might run.
    try {
      assertOwned();
    } catch (error) {
      throw new Error(`Cannot verify ownership of ${identity}; no deletion attempted: ${errorMessage(error)}`, {
        cause: error,
      });
    }
    try {
      api(['--method', 'DELETE', `${gitApi}/refs/${refUrl}`]);
    } catch (error) {
      // The delete may already have succeeded and a new publisher may own the ref.
      // Never retry DELETE or try to remove any lock we subsequently observe.
      throw new Error(
        `Cleanup of ${identity} is unconfirmed. Do not retry deletion; inspect the lock: ${errorMessage(error)}`,
        { cause: error }
      );
    }
  }

  let result;
  let publicationStarted = false;
  try {
    result = publish(
      Object.freeze({
        assertOwned,
        beginPublication() {
          assertOwned();
          publicationStarted = true;
        },
      })
    );
    if (result && typeof (/** @type {{then?: unknown}} */ (result).then) === 'function') {
      // No future asynchronous publish may outlive its lock.
      publicationStarted = true;
      throw new Error('Publication must complete synchronously under the lock');
    }
  } catch (error) {
    // A child CLI may have uploaded a draft or promoted it before disconnecting.
    // Retain the lock rather than guessing what GitHub did.
    if (publicationStarted) {
      throw new Error(
        `Release stopped; ${identity} was not removed by this attempt. Inspect the lock and release state: ${errorMessage(error)}`,
        { cause: error }
      );
    }
    try {
      // Preflight performed local checks and read-only lookups only.
      releaseOwnedLock();
    } catch (cleanup) {
      throw new Error(`Release preflight stopped: ${errorMessage(error)}. ${errorMessage(cleanup)}`, {
        cause: cleanup,
      });
    }
    throw error;
  }
  releaseOwnedLock();
  return result;
}

module.exports = { LOCK_REF, LOCK_TAG, withPublishLock };
