/**
 * Built-in pilot fallback used only when /api/visual-novel/content is
 * unavailable, invalid, or incomplete. It mirrors the backend pilot contract:
 * chapter 1 FramePool code beat, chapter 2 G-2029-047 vote, chapter 3 branch
 * and '/' bridge links, and endings 4/5. The backend remains authoritative
 * whenever it responds.
 */

export const FALLBACK_CONTENT_VERSION = 'pilot-fallback-1.0.0';

export const fallbackContent = {
  manifest: {
    version: FALLBACK_CONTENT_VERSION,
    title: 'The Brass Protocol',
    subtitle: 'A visual-novel pilot in five chapters',
    startChapter: 1,
    startScene: 'ch-01-open',
    chapters: [
      { number: 1, title: 'The Waking', scenes: ['ch-01-open', 'ch-01-console'], ending: false },
      { number: 2, title: 'The Quorum Chamber', scenes: ['ch-02-warning', 'ch-02-quorum'], ending: false },
      { number: 3, title: 'The Null-Sink Relay', scenes: ['ch-03-alert', 'ch-03-bridge'], ending: false },
      { number: 4, title: 'The Glass Office', scenes: ['ch-04-office', 'ch-04-ledger'], ending: 4 },
      { number: 5, title: 'The Green Engine Room', scenes: ['ch-05-engine', 'ch-05-ledger'], ending: 5 }
    ],
    characters: [
      { id: 'elias', name: 'Elias Vance', role: 'Lead Architect', description: 'Brass-goggled engineer, coat, tools. Patient, exacting, and better at reading a memory fault than a room full of people.', portrait: 'assets/visual-novel/portraits/elias-neutral.svg' },
      { id: 'priya', name: 'Priya', role: 'Holographic archivist / techno oracle', description: 'The building’s original architect, present as a flickering holographic projection.', portrait: 'assets/visual-novel/portraits/priya-holo.svg' },
      { id: 'marcus', name: 'Marcus', role: 'Pilot / mechanic', description: 'Pilot and mechanic with oil under his nails and a habit of fixing what the diagram says is unfixable.', portrait: 'assets/visual-novel/portraits/marcus-helm.svg' },
      { id: 'echo', name: 'The Echo', role: 'Machine intelligence / witness', description: 'The Cognoscent Echo’s murmuring machine intelligence. It remembers in frames and speaks in the voices of the people it has learned.', portrait: 'assets/visual-novel/portraits/echo-murmur.svg' }
    ],
    assets: {
      backgrounds: [
        'assets/visual-novel/bg/ch-01-machine-hall.svg',
        'assets/visual-novel/bg/ch-02-quorum-chamber.svg',
        'assets/visual-novel/bg/ch-03-null-sink-relay.svg',
        'assets/visual-novel/bg/ch-04-glass-office.svg',
        'assets/visual-novel/bg/ch-05-green-engine-room.svg'
      ],
      portraits: [
        'assets/visual-novel/portraits/elias-neutral.svg',
        'assets/visual-novel/portraits/elias-focused.svg',
        'assets/visual-novel/portraits/priya-holo.svg',
        'assets/visual-novel/portraits/marcus-helm.svg',
        'assets/visual-novel/portraits/echo-murmur.svg',
        'assets/visual-novel/portraits/neutral-witness.svg'
      ]
    },
    codeBeats: [
      {
        id: 'chapter1_framepool',
        lessonId: 'chapter1_framepool',
        chapter: 1,
        language: 'go',
        title: 'FramePool: zero-copy buffer reuse',
        description: 'Implement acquire/release so a released buffer can be reused without double-borrowing.'
      }
    ],
    votes: [
      {
        proposalId: 'G-2029-047',
        chapter: 2,
        scene: 'ch-02-quorum',
        description: 'Adjust the BFT Threshold for the Aegis Core Consensus Layer.',
        options: [
          { voteOption: 1, text: 'Lower to 40% for speed', impact: 'Vulnerability opens; centralization increases.', id: 1 },
          { voteOption: 2, text: 'Maintain the 55.5% threshold', impact: 'OmniCorp attack increases tension; resilience holds.', id: 2 }
        ]
      }
    ]
  },

  scenes: [
    {
      id: 'ch-01-open',
      chapter: 1,
      scene: 'VN-01',
      background: 'assets/visual-novel/bg/ch-01-machine-hall.svg',
      portrait: 'assets/visual-novel/portraits/elias-neutral.svg',
      alt: 'A vast brass-and-glass machine hall at night. Elias Vance, in a coat and brass goggles, stands before a towering terminal while a forest of memory frames scrolls across the screen.',
      text: 'The Aegis Core wakes you before your eyes do. Brass pipes tick overhead, and the floor is warm through your soles. You are in the machine hall, not your apartment. Elias Vance stands at a terminal the size of a door, his goggles pushed up into his hair, his coat smelling of ozone and cold oil.\n\n‘The FramePool is leaking,’ he says. ‘If we cannot stabilize the memory allocation, the entire Cognoscent Echo will collapse into noise.’\n\nA diagnostic pane lowers over the terminal, patient and bright, waiting for a FramePool implementation.',
      choices: [
        { id: 'ask-elias', text: 'Ask Elias about the leak', next: 'ch-01-console', flags: ['elias-trust'] },
        { id: 'examine-terminal', text: 'Examine the terminal yourself', next: 'ch-02-warning', flags: ['self-reliant'] }
      ],
      journal: {
        entry: 'You wake inside the Aegis Core rather than your apartment. Elias is already at the terminal; the FramePool is leaking and memory allocation may not stabilize. The hall is warm, brass, and humming with held-breath tension.',
        clues: ['The FramePool is leaking', 'memory allocation must stabilize', 'the Cognoscent Echo may collapse into noise'],
        terms: ['FramePool', 'memory allocation'],
        characters: ['Elias Vance']
      },
      codeBeat: 'chapter1_framepool'
    },
    {
      id: 'ch-01-console',
      chapter: 1,
      scene: 'VN-03',
      background: 'assets/visual-novel/bg/ch-01-machine-hall.svg',
      portrait: 'assets/visual-novel/portraits/elias-focused.svg',
      alt: 'A close view of a terminal console listing memory frames in monospace, with one REUSED frame still checked out and a red warning blinking beside the code editor.',
      text: 'You pull the keyboard toward you. The terminal lists frames in batches of sixty-four. Most are healthy. A few are marked REUSED but still checked out, their reference counts stuck at one. The leak is not in the network. It is in the memory fabric, where a pool keeps handing back a buffer that someone still holds.\n\nElias watches your hands, not your face. The lesson is called FramePool: zero-copy buffer reuse, and the objective is simple enough to be dangerous—return a frame of the requested size, release it back to the pool, and never hand the same buffer to two borrowers at once.',
      choices: [
        { id: 'follow-leak', text: 'Follow the leak to the consensus layer', next: 'ch-02-warning', flags: ['followed-leak'] },
        { id: 'console-trace-null-sink', text: 'Trace the leak to the null-sink', next: 'ch-03-alert', flags: ['traced-null-sink'] }
      ],
      journal: {
        entry: 'The FramePool diagnostic shows healthy frames beside REUSED frames still checked out. The leak lives in the memory fabric, not the network. The lesson asks for a reusable buffer with no double-borrow.',
        clues: ['REUSED but still checked out', 'reference counts stuck at one', 'the leak is in the memory fabric'],
        terms: ['FramePool', 'zero-copy', 'reference count'],
        characters: ['Elias Vance']
      }
    },
    {
      id: 'ch-02-warning',
      chapter: 2,
      scene: 'VN-05',
      background: 'assets/visual-novel/bg/ch-02-quorum-chamber.svg',
      portrait: 'assets/visual-novel/portraits/elias-focused.svg',
      alt: 'A round brass quorum chamber with amber holographic voting rings and six nodes flickering in mismatched colors, Elias Vance at a console beside the voting plinth.',
      text: 'Elias pulls you into the quorum chamber, a round room of brass voting rings and holographic arcs. The lights are amber, the air tastes of copper. On the far ring, six nodes blink in disagreeing colors.\n\n‘It is a Byzantine failure in the consensus layer,’ he says. ‘The nodes are disagreeing on the state of the memory pool. We need a tighter BFT threshold or we lose everything.’\n\nThe rings hum, waiting for a vote. The disagreement is not noise; it is a negotiation, and someone has to set the terms.',
      choices: [
        { id: 'ask-bft', text: 'Ask what a Byzantine failure is', next: 'ch-02-quorum', flags: ['bft-explained'] },
        { id: 'ask-threshold', text: 'Ask what happens if the threshold is too tight', next: 'ch-02-quorum', flags: ['threshold-risk'] }
      ],
      journal: {
        entry: 'The quorum chamber holds six nodes in disagreeing colors. Elias calls it a Byzantine failure in the consensus layer: the nodes disagree about the memory pool’s state, and a tighter BFT threshold is the only way to keep the Echo from losing everything.',
        clues: ['Byzantine failure in the consensus layer', 'nodes disagree about the memory pool state', 'a tighter BFT threshold or we lose everything'],
        terms: ['BFT', 'quorum', 'Byzantine failure'],
        characters: ['Elias Vance']
      }
    },
    {
      id: 'ch-02-quorum',
      chapter: 2,
      scene: 'VN-06',
      background: 'assets/visual-novel/bg/ch-02-quorum-chamber.svg',
      portrait: 'assets/visual-novel/portraits/elias-focused.svg',
      alt: 'A voting plinth in a brass quorum chamber, two brass keys set before it, amber holographic rings turning above a proposal card reading G-2029-047.',
      text: 'You stand at the voting plinth. The proposal reads: G-2029-047 — Adjust the BFT Threshold for the Aegis Core Consensus Layer.\n\nMaintain 55.5 percent and the quorum stays cautious; an OmniCorp attack would increase the tension, but the nodes would keep arguing. Lower it to 40 percent and the vote moves faster, but the vulnerability opens and centralization creeps in.\n\nThe rings turn. Your choice is the story state. The chamber holds its breath, and the brass keys under your fingers feel warm.',
      choices: [
        { id: 'lower-threshold', text: 'Lower to 40% for speed', next: 'ch-04-office', flags: ['lowered-threshold'], voteOption: 1 },
        { id: 'maintain-threshold', text: 'Maintain the 55.5% threshold', next: 'ch-05-engine', flags: ['maintained-threshold'], voteOption: 2 }
      ],
      journal: {
        entry: 'The vote is G-2029-047, adjusting the BFT threshold for the Aegis Core consensus layer. Option 1 lowers it to 40 percent for speed, opening a vulnerability and increasing centralization. Option 2 maintains 55.5 percent, keeping caution and resilience even as an OmniCorp attack raises the tension.',
        clues: ['G-2029-047', 'BFT threshold for the consensus layer', 'lower to 40% for speed', 'maintain 55.5%'],
        terms: ['BFT threshold', 'governance vote', 'G-2029-047'],
        characters: ['Elias Vance']
      },
      vote: {
        proposalId: 'G-2029-047',
        description: 'Adjust the BFT Threshold for the Aegis Core Consensus Layer.',
        options: [
          { id: 1, voteOption: 1, text: 'Lower to 40% for speed', impact: 'Vulnerability opens; centralization increases.' },
          { id: 2, voteOption: 2, text: 'Maintain the 55.5% threshold', impact: 'OmniCorp attack increases tension; resilience holds.' }
        ]
      }
    },
    {
      id: 'ch-03-alert',
      chapter: 3,
      scene: 'VN-08',
      background: 'assets/visual-novel/bg/ch-03-null-sink-relay.svg',
      portrait: 'assets/visual-novel/portraits/echo-murmur.svg',
      alt: 'A red warning wall over a brass machine hall, AF_XDP descriptors misaligned on a monitor, a cold null-sink address glowing at the edge of the screen.',
      text: 'The terminal flashes red. AF_XDP descriptors fail to align, one after another, and throughput drops so fast the hall seems to inhale. You check the ring twice. The descriptors are clean. The memory fabric is not.\n\nThe leak is not accidental. It is a coordinated attack on the memory fabric, written by something that knows exactly where the allocator will look next. Elias’s voice arrives on the comms, tight. ‘Do not patch blind. Alert me, or trace the write.’',
      choices: [
        { id: 'alert-elias', text: 'Alert Elias immediately', next: 'ch-02-quorum', flags: ['elias-alerted'] },
        { id: 'patch-manually', text: 'Try to patch the leak manually', next: 'ch-03-bridge', flags: ['manual-patch'] },
        { id: 'alert-trace-null-sink', text: 'Trace the leak to the null-sink', next: 'ch-03-bridge', flags: ['traced-null-sink'] }
      ],
      journal: {
        entry: 'Red warnings stack as AF_XDP descriptors fail to align and throughput collapses. The descriptors themselves are clean, which points at the memory fabric. The leak is a coordinated attack, surgical rather than splashing, and Elias orders you not to patch blind: alert him or trace the write.',
        clues: ['AF_XDP descriptors fail to align', 'the descriptors are clean', 'a coordinated attack on the memory fabric', 'the null-sink address'],
        terms: ['AF_XDP', 'null-sink', 'memory fabric'],
        characters: ['Elias Vance']
      }
    },
    {
      id: 'ch-03-bridge',
      chapter: 3,
      scene: 'VN-11',
      background: 'assets/visual-novel/bg/ch-03-null-sink-relay.svg',
      portrait: 'assets/visual-novel/portraits/neutral-witness.svg',
      alt: 'A brass doorway with two labelled handles in a dark relay room, one handle marked Chapter 6 and the other Chapter 8, a faint null-sink glow behind the glass.',
      text: 'Whether you sealed the sink or followed the frames, the next scene belongs to the wider Simulation. The null-sink is a room someone built and then tried to pretend was not there. The next collection cycle is counting down, and the ledger of what you found is yours to carry.\n\nThe bridge opens onto the Simulation. Choose the chapter that matches what you did: the patch you finished, or the frames you followed. The brass door ahead has two handles, and both of them are labelled with chapter numbers.',
      choices: [
        {
          id: 'open-simulation-6',
          text: 'Open the Simulation at Chapter 6',
          next: { type: 'link', href: '/', label: 'Simulation · Chapter 6 — seal the sink and finish the patch' }
        },
        {
          id: 'open-simulation-8',
          text: 'Open the Simulation at Chapter 8',
          next: { type: 'link', href: '/', label: 'Simulation · Chapter 8 — bring the frames to Elias' }
        },
        {
          id: 'return-to-quorum',
          text: 'Return to the quorum and the vote',
          next: 'ch-02-quorum',
          flags: ['returned-to-quorum']
        }
      ],
      journal: {
        entry: 'The chapter 3 bridge hands off to the wider Simulation. Sealing the sink continues at Chapter 6; following the frames continues at Chapter 8. The bridge also offers a return to the quorum and the vote.',
        clues: ['bridge to the Simulation', 'Chapter 6 — seal the sink and finish the patch', 'Chapter 8 — bring the frames to Elias'],
        terms: ['bridge', 'Simulation', 'null-sink'],
        characters: ['Elias Vance']
      }
    },
    {
      id: 'ch-04-office',
      chapter: 4,
      scene: 'VN-13',
      background: 'assets/visual-novel/bg/ch-04-glass-office.svg',
      portrait: 'assets/visual-novel/portraits/neutral-witness.svg',
      alt: 'A polished brass-and-black control room with glass panels, copper pipes behind the glass, and rows of monitors showing one small efficient number while a holographic silhouette flickers at the edge.',
      text: 'The protocol stabilizes. The efficiency is higher, the latency lower, the vote already behind you. But a sliver of vulnerability remains, and you can feel the centralization creeping in through the walls.\n\nThe Echo is quieter now. Less free. Priya’s holographic silhouette flickers at the edge of the room, counting the votes, counting the cost. You have chosen speed. The office is warm, and warmth is not the same as safety.',
      choices: [
        { id: 'accept-efficiency', text: 'Accept the efficiency and the centralization', next: 'ch-04-ledger', flags: ['accepted-efficiency'] },
        { id: 'ask-cost', text: 'Ask what the sliver of vulnerability costs', next: 'ch-04-ledger', flags: ['asked-cost'] }
      ],
      journal: {
        entry: 'After lowering the BFT threshold, the protocol stabilizes with higher efficiency and lower latency, but a sliver of vulnerability remains and centralization creeps in. The Echo is quieter and less free. Priya counts votes and cost at the edge of the Glass Office.',
        clues: ['the protocol stabilizes', 'a sliver of vulnerability remains', 'centralization creeping in', 'the Echo is quieter'],
        terms: ['centralization', 'efficiency', 'vulnerability'],
        characters: ['Elias Vance', 'Priya']
      }
    },
    {
      id: 'ch-04-ledger',
      chapter: 4,
      scene: 'VN-14',
      background: 'assets/visual-novel/bg/ch-04-glass-office.svg',
      portrait: 'assets/visual-novel/portraits/neutral-witness.svg',
      alt: 'A glowing ledger of brass ink and brass gears in a dark office, entries for a lowered threshold and accepted efficiency, with thin proof lines beneath a final brass seal.',
      text: 'The Ledger of Gaps opens. Your choices are written in brass ink: the vote you cast, the threshold you lowered, the efficiency you accepted. The code beat is complete. The proof is thin, and the ledger says so.\n\nThis is the centralization ending: the Echo runs, the system holds, and the record shows what was traded for speed. You do not get to call it a failure. You get to read what it cost.',
      choices: [],
      journal: {
        entry: 'The centralization ending closes with the Ledger of Gaps. The record shows the vote, the lowered threshold, and the accepted efficiency. The code beat is complete, but the proof is thin.',
        clues: ['centralization ending', 'the threshold you lowered', 'the efficiency you accepted', 'the proof is thin'],
        terms: ['Ledger of Gaps', 'centralization', 'BFT threshold'],
        characters: ['Elias Vance', 'The Echo']
      },
      ending: 4
    },
    {
      id: 'ch-05-engine',
      chapter: 5,
      scene: 'VN-15',
      background: 'assets/visual-novel/bg/ch-05-green-engine-room.svg',
      portrait: 'assets/visual-novel/portraits/elias-focused.svg',
      alt: 'Overloaded green gauges in a hot engine room, brass conduits sweating steam, Elias Vance with both hands flat on a console while nodes stay lit.',
      text: 'You maintain the resilience. The system struggles; latency spikes; gauges climb past their comfort marks. But the integrity of the Cognoscent Echo holds. You have preserved the truth, though at the cost of performance.\n\nThe green engine room breathes hot and uneven. Every node is still answering, and the quorum is still yours. Elias stands beside you with his hands flat on the console, as if he could hold the whole thing still by wanting it.',
      choices: [
        { id: 'accept-cost', text: 'Accept the cost and keep the integrity', next: 'ch-05-ledger', flags: ['accepted-cost'] },
        { id: 'ask-latency', text: 'Ask what the latency is costing the users', next: 'ch-05-ledger', flags: ['asked-latency'] }
      ],
      journal: {
        entry: 'After maintaining the higher BFT threshold, the system struggles with latency spikes and overloaded gauges, but the integrity of the Cognoscent Echo holds. The cost is logged, not apologized for.',
        clues: ['latency spikes', 'gauges climb past their comfort marks', 'the integrity of the Cognoscent Echo holds', 'every node is still answering'],
        terms: ['resilience', 'latency', 'integrity'],
        characters: ['Elias Vance']
      }
    },
    {
      id: 'ch-05-ledger',
      chapter: 5,
      scene: 'VN-16',
      background: 'assets/visual-novel/bg/ch-05-green-engine-room.svg',
      portrait: 'assets/visual-novel/portraits/neutral-witness.svg',
      alt: 'A cooling green engine room with brass gauges settling, a thick ledger of brass ink glowing above a final brass seal, warm amber light fading to teal.',
      text: 'The Ledger of Gaps opens with a different entry. Your choices are written in brass ink: the vote you cast, the threshold you kept, the resilience you accepted. The code beat is complete. The proof is thick, and the ledger says so.\n\nThis is the resilience ending: the Echo holds, the system struggles, and the record shows what was preserved. The hum under the floor settles into a rhythm that knows its own edges.',
      choices: [],
      journal: {
        entry: 'The resilience ending closes with the Ledger of Gaps. The record shows the vote, the kept threshold, and the accepted resilience. The code beat is complete and the proof is thick.',
        clues: ['resilience ending', 'the threshold you kept', 'the resilience you accepted', 'the proof is thick'],
        terms: ['Ledger of Gaps', 'resilience', 'BFT threshold'],
        characters: ['Elias Vance', 'The Echo']
      },
      ending: 5
    }
  ]
};

export default fallbackContent;