'use strict';

/**
 * Chapter 1 FramePool lesson. Shared by the narrative interactive element,
 * the Story lesson renderer, and the Sandbox catalog.
 */

module.exports = {
  id: 'chapter1_framepool',
  kind: 'story',
  chapterId: 1,
  title: 'FramePool: zero-copy buffer reuse',
  description: 'Elias needs a frame pool that recycles buffers instead of allocating a new one for every frame. Implement acquire/release so a released buffer can be reused.',
  difficulty: 'foundation',
  tags: ['go', 'pooling', 'zero-copy', 'frames'],
  objectives: [
    'Return a frame of the requested size from acquire().',
    'Release a buffer back to the pool so it can be reused.',
    'Avoid handing the same buffer to two borrowers at once.'
  ],
  referenceLanguage: 'go',
  referenceCode: `type FramePool struct {
  frameSize int
  pool      sync.Pool
}

func NewFramePool(frameSize int) *FramePool {
  p := &FramePool{frameSize: frameSize}
  p.pool.New = func() any {
    return make([]byte, frameSize)
  }
  return p
}

func (p *FramePool) Get() []byte {
  if buf, ok := p.pool.Get().([]byte); ok {
    return buf
  }
  return make([]byte, p.frameSize)
}

func (p *FramePool) Put(buf []byte) {
  if cap(buf) >= p.frameSize {
    p.pool.Put(buf[:p.frameSize])
  }
}`,
  practiceLanguage: 'javascript',
  practiceStarter: `function solution(frameSize) {
  const free = [];

  return {
    acquire() {
      // TODO: reuse a buffer from free, or allocate a new Uint8Array(frameSize).
      return new Uint8Array(frameSize);
    },
    release(buffer) {
      // TODO: return buffer to free when its length matches frameSize.
    }
  };
}`,
  tests: [
    {
      name: 'Returns a frame of the requested size',
      code: `const pool = solution(16); const frame = pool.acquire(); assert.equal(frame.length, 16);`
    },
    {
      name: 'Releases a buffer so it can be reused',
      code: `const pool = solution(8); const first = pool.acquire(); pool.release(first); const second = pool.acquire(); assert.equal(second, first);`
    },
    {
      name: 'Does not hand out the same buffer twice',
      code: `const pool = solution(8); const first = pool.acquire(); const second = pool.acquire(); assert.notEqual(first, second); pool.release(first); assert.equal(pool.acquire(), first);`
    }
  ],
  hints: [
    'The pool object needs a free list (an array) and a fixed frame size. acquire() should pop from the list when it is non-empty.',
    'release(buffer) should push the buffer back only when buffer.length === frameSize. Ignore buffers that do not belong to this pool.',
    'The starter allocates a new buffer on every acquire(). Replace that path with the free-list pop, and make release push the buffer back.'
  ]
};
