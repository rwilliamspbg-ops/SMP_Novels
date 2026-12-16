/**
 * Diegetic Aegis terminal: the FramePool code beat.
 *
 * The terminal is part of the scene, not a separate CodeStudio. The check runs
 * entirely in this tab (no server-side execution) against a small deterministic
 * harness: acquire/release must reuse buffers without double-borrowing.
 */

export const FRAME_POOL_BEAT = 'chapter1_framepool';

export function checkFramePool(source) {
  if (typeof source !== 'string' || !source.trim()) {
    return { ok: false, message: 'Write a createPool(frameSize) implementation before running the diagnostic.' };
  }

  let createPool;
  try {
    // eslint-disable-next-line no-new-func
    createPool = new Function(`${source}\nreturn createPool;`)();
  } catch (error) {
    return { ok: false, message: `Syntax error: ${error.message}` };
  }

  if (typeof createPool !== 'function') {
    return { ok: false, message: 'Define a function named createPool(frameSize) that returns an object with acquire() and release().' };
  }

  const frameSize = 4;
  const assert = (condition, message) => {
    if (!condition) throw new Error(message);
  };

  try {
    const pool = createPool(frameSize);
    assert(pool && typeof pool === 'object', 'createPool must return an object.');
    assert(typeof pool.acquire === 'function', 'The pool needs an acquire() method.');
    assert(typeof pool.release === 'function', 'The pool needs a release() method.');

    const a = pool.acquire();
    const b = pool.acquire();
    const c = pool.acquire();

    for (const [index, frame] of [a, b, c].entries()) {
      assert(frame, `acquire() returned nothing for frame ${index + 1}.`);
      assert(frame.length === frameSize, `acquire() returned a frame of length ${frame?.length}; expected ${frameSize}.`);
    }
    assert(new Set([a, b, c]).size === 3, 'Three concurrent borrowers received the same frame; the pool double-borrows.');

    pool.release(a);
    const reusedA = pool.acquire();
    assert(reusedA === a, 'A released frame was not reused; acquire() should recycle released buffers.');

    pool.release(b);
    pool.release(c);
    const b2 = pool.acquire();
    const c2 = pool.acquire();
    assert(b2 !== c2, 'The same buffer was handed out twice after two releases.');
    assert([b2, c2].every((frame) => frame === b || frame === c), 'The pool did not return the released buffers.');

    // A careless release() that pushes the same buffer twice must be caught.
    pool.release(b2);
    pool.release(b2);
    const d1 = pool.acquire();
    const d2 = pool.acquire();
    assert(d1 !== d2, 'Double release() created a double-borrow; release() must not add a checked-out buffer twice.');

    // Releasing a foreign/oversized buffer must not poison the pool.
    pool.release(new Uint8Array(frameSize * 2));
    const e = pool.acquire();
    assert(e.length === frameSize, 'A foreign buffer entered the pool and changed the frame size.');
    assert(e !== a && e !== b && e !== c, 'A foreign buffer was handed out as a borrowed frame.');

    pool.release(e);
    const f = pool.acquire();
    assert(f === e, 'The correctly released frame was not reused.');

    return { ok: true, message: 'FramePool diagnostic passed: buffers are reused without double-borrowing.' };
  } catch (error) {
    return { ok: false, message: error.message || 'The diagnostic failed.' };
  }
}

export function framePoolScaffold() {
  return `// Return a frame of the requested size, or recycle a released one.
function createPool(frameSize) {
  const free = [];

  return {
    acquire() {
      // TODO: return a free frame, or allocate a new Uint8Array(frameSize)
    },

    release(buffer) {
      // TODO: return a frame to the pool without double-borrowing.
      // Ignore frames you did not check out, or track checked-out buffers.
    }
  };
}
`;
}