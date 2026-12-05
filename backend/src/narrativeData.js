const chapters = {
  1: {
    id: 1,
    text: `You awaken in the sterile hum of the Aegis Core. Elias Vance, the Lead Architect, stares at a cascading wall of diagnostic data. 'The FramePool is leaking,' he mutters, his voice strained. 'If we cannot stabilize the memory allocation, the entire Cognoscent Echo will collapse into noise.'`,
    choices: [
      { text: 'Ask Elias about the leak', nextChapter: 2 },
      { text: 'Examine the terminal yourself', nextChapter: 3 }
    ],
    interactiveElement: {
      type: 'code_snippet',
      id: 'chapter1_framepool',
      language: 'go',
      description: 'Elias is optimizing the FramePool implementation',
      initialCode: `func NewFramePool(frameSize int) *FramePool {
    return &FramePool{pool: sync.Pool{New: func() any {
        return make([]byte, frameSize)
    }}}
}`,
      validationRules: [
        { condition: 'zero-copy', feedback: '? Great! This matches AF_XDP requirements.' }
      ]
    }
  },
  2: {
    id: 2,
    text: `Elias sighs, not looking away from the screen. 'It is a Byzantine failure in the consensus layer. The nodes are disagreeing on the state of the memory pool. We need a tighter BFT threshold or we lose everything.'`,
    choices: [
      { text: 'Suggest lowering the threshold', nextChapter: 4, optionId: 1 },
      { text: 'Argue for higher resilience', nextChapter: 5, optionId: 2 }
    ],
    interactiveElement: {
      type: 'governance_vote',
      proposalId: 'G-2029-047',
      description: 'Adjust the BFT Threshold for the Aegis Core Consensus Layer.',
      options: [
        { text: 'Maintain 55.5% Threshold', impact: 'OmniCorp attack increases tension.' },
        { text: 'Lower to 40% for speed', impact: 'Vulnerability opens; centralization increases.' }
      ]
    }
  },
  3: {
    id: 3,
    text: `The terminal flashes with red warnings. You see the AF_XDP descriptors failing to align. The throughput is dropping precipitously. You realize the leak isn't accidental; it is a coordinated attack on the memory fabric.`,
    choices: [
      { text: 'Alert Elias immediately', nextChapter: 2 },
      { text: 'Try to patch the leak manually', nextChapter: 6 }
    ]
  },
  4: {
    id: 4,
    text: `The protocol stabilizes, but a sliver of vulnerability remains. The efficiency is higher, but you can feel the centralization creeping in. The Echo is quieter now, but less free.`,
    choices: []
  },
  5: {
    id: 5,
    text: `You maintain the resilience. The system struggles, the latency spikes, but the integrity of the Cognoscent Echo holds. You have preserved the truth, though at the cost of performance.`,
    choices: []
  },
  6: {
    id: 6,
    text: `Your quick fingers dance across the keys. You manage to redirect the leaking packets into a null-sink. The system breathes again, and Elias looks at you with newfound respect.`,
    choices: [
      { text: 'Discuss the implications with Elias', nextChapter: 2 }
    ]
  }
};

// Chapter 2's choices are the governance vote options. The server records the vote
// in the same transaction that advances the reader, so the vote and the story
// cannot drift apart.
chapters[2].choices[0].optionId = 1;
chapters[2].choices[1].optionId = 2;

function getChapter(id) {
  return chapters[id] || null;
}

function getAllChapters() {
  return chapters;
}

module.exports = { chapters, getChapter, getAllChapters };