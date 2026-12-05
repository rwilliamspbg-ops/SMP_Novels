
        /**
         * SMIP Presentation Controller
         * Manages scenes, speech synthesis, visualizer, and state.
         */
        const SMIP = (function() {
            'use strict';

            // --- Configuration ---
            const CONFIG = {
                speechRate: 1.0,
                speechPitch: 0.85,
                fallbackTimeout: 45000,
                chromeResumeInterval: 14000,
                typewriterSpeed: 30
            };

            // Real asset gate: the demo's styling depends on the Tailwind CDN and webfonts.
            const TAILWIND_CDN = 'https://cdn.tailwindcss.com';
            const ASSET_TIMEOUT = 8000;

            // --- State ---
            let synth = window.speechSynthesis;
            let voices = [];
            let currentScene = -1;
            let isPlaying = false;
            let assetsReady = false;
            let timeouts = [];
            let intervals = [];
            let typewriterInterval = null;
            let visualizerId = null;
            let utterance = null;

            // --- DOM Cache ---
            const DOM = {
                sysTime: document.getElementById('sys-time'),
                wifiIcon: document.getElementById('wifi-icon'),
                netStatus: document.getElementById('net-status'),
                addressBar: document.getElementById('address-bar'),
                addressText: document.getElementById('address-text'),
                speakerBubble: document.getElementById('speaker-bubble'),
                speakerIcon: document.getElementById('speaker-icon'),
                vizCanvas: document.getElementById('viz-canvas'),
                captionsContainer: document.getElementById('captions-container'),
                captionsText: document.getElementById('captions-text'),
                playOverlay: document.getElementById('play-overlay'),
                startBtn: document.getElementById('start-btn'),
                voiceStatus: document.getElementById('voice-status'),
                progressContainer: document.getElementById('progress-container'),
                progressBar: document.getElementById('progress-bar'),
                controlsOverlay: document.getElementById('controls-overlay'),
                skipBtn: document.getElementById('skip-btn'),
                replayBtn: document.getElementById('replay-btn'),
                sceneApp: document.getElementById('scene-app'),
                sceneDevtools: document.getElementById('scene-devtools'),
                sceneGithub: document.getElementById('scene-github'),
                wasmRow: document.getElementById('wasm-network-row'),
                genContainer: document.getElementById('generated-container'),
                genText: document.getElementById('generated-text'),
                promptInput: document.getElementById('prompt-input'),
                appStatus: document.getElementById('app-status'),
                appStatusText: document.getElementById('app-status-text'),
                appSpinner: document.getElementById('app-spinner'),
                appError: document.getElementById('app-error'),
                appErrorText: document.getElementById('app-error-text'),
                retryBtn: document.getElementById('retry-btn'),
                keyHints: document.getElementById('key-hints')
            };

            // --- Script Data ---
            const SCRIPT = [
                {
                    id: 'intro',
                    narration: "The first time Elias Vance heard the hum, it was the sound of sovereignty. What you are looking at isn't talking to OmniCorp's centralized servers. We are running the Sovereign Mohawk Protocol entirely inside the browser. No API keys. No data leaks. Complete operational security using a Web Assembly sandbox. Let me demonstrate.",
                    duration: 17000,
                    action: () => {
                        showSpeaker(true);
                        showCaptions(true);
                    }
                },
                {
                    id: 'wasm-demo',
                    narration: "The architecture relies on this WASM sandbox. Monitoring the network traffic, you can see the compiled WebAssembly binary loading locally. This isolates the consensus mechanism, protecting the main thread from OmniCorp's memory leaks and ghost updates. The math executes in a secure environment.",
                    duration: 14000,
                    action: () => {
                        showDevTools(true);
                        delay(() => {
                            DOM.wasmRow.classList.remove('hidden');
                            DOM.wasmRow.classList.add('fade-scene', 'active');
                        }, 2500);
                    }
                },
                {
                    id: 'ai-action',
                    narration: "Let's test the local inference. I'll input a command to verify the Kyoto node gradients. Watch the response time. Because the neural net runs locally via Web Assembly, latency is practically zero. To prove the system is sovereign, I am severing the connection now. The connection is dead, yet the engine continues to generate narrative vectors flawlessly. One hundred percent client-side.",
                    duration: 22000,
                    action: () => {
                        showDevTools(false);
                        delay(() => {
                            setPrompt('Verify Kyoto node gradients; isolate memory leak.');
                        }, 2000);
                        delay(() => {
                            setPrompt('Awaiting node operator input...');
                            showGenerated(true);
                            typewriterWrite("Zero-Proof Verification: Complete. Byzantine Consensus reached at f=44.3%. Multi-Krum filter passed. The hum of the servers settled into a steady rhythm. The protocol was safe.");
                        }, 6000);
                        delay(() => {
                            setOffline(true);
                        }, 15000);
                    }
                },
                {
                    id: 'repo-tour',
                    narration: "The source code is fully transparent and available in the repository. We've bridged high-performance Web Assembly with the P. B. G. Charter. You can review the zero-copy memory allocation protocols and see how we protect against row-hammer attacks within strict browser constraints.",
                    duration: 13000,
                    action: () => {
                        setOffline(false);
                        setAddress('github', 'github.com/rwilliamspbg-ops/SMP_Novels');
                        showGithub(true);
                    }
                },
                {
                    id: 'conclusion',
                    narration: "Math doesn't break. People do. Client-side AI is the only way to ensure data sovereignty against corporate capture. Access the repository. Listen to the hum yourself. I am not for sale.",
                    duration: 12000,
                    action: () => {
                        setAddress('default', 'SMIP_CORE // localhost:3000');
                        showGithub(false);
                        DOM.speakerBubble.style.transform = 'scale(1.1)';
                        DOM.speakerBubble.style.borderColor = 'var(--red)';
                    }
                }
            ];

            // --- Utilities ---
            function delay(fn, ms) {
                const t = setTimeout(fn, ms);
                timeouts.push(t);
                return t;
            }

            function clearAllTimers() {
                timeouts.forEach(clearTimeout);
                intervals.forEach(clearInterval);
                if (typewriterInterval) clearInterval(typewriterInterval);
                if (visualizerId) cancelAnimationFrame(visualizerId);
                timeouts = [];
                intervals = [];
                typewriterInterval = null;
                visualizerId = null;
            }

            function clamp(val, min, max) {
                return Math.min(Math.max(val, min), max);
            }

            // --- Visualizer ---
            function startVisualizer() {
                const canvas = DOM.vizCanvas;
                const ctx = canvas.getContext('2d');
                const centerX = canvas.width / 2;
                const centerY = canvas.height / 2;
                const bars = 16;
                let rotation = 0;

                DOM.speakerIcon.style.opacity = '0';

                function draw() {
                    ctx.clearRect(0, 0, canvas.width, canvas.height);
                    rotation += 0.02;

                    for (let i = 0; i < bars; i++) {
                        const angle = (i / bars) * Math.PI * 2 + rotation;
                        // Simulate audio data with sine waves + noise
                        const simAmp = 0.5 + 0.5 * Math.sin(Date.now() * 0.005 + i * 1.3);
                        const barHeight = 10 + simAmp * 25;
                        const barWidth = 3;

                        ctx.save();
                        ctx.translate(centerX, centerY);
                        ctx.rotate(angle);
                        ctx.fillStyle = `rgba(0, 240, 255, ${0.4 + simAmp * 0.6})`;
                        ctx.fillRect(20, -barWidth / 2, barHeight, barWidth);
                        ctx.restore();
                    }

                    // Inner circle
                    ctx.beginPath();
                    ctx.arc(centerX, centerY, 14, 0, Math.PI * 2);
                    ctx.strokeStyle = 'rgba(0, 240, 255, 0.6)';
                    ctx.lineWidth = 2;
                    ctx.stroke();

                    visualizerId = requestAnimationFrame(draw);
                }

                draw();
            }

            function stopVisualizer() {
                if (visualizerId) cancelAnimationFrame(visualizerId);
                const ctx = DOM.vizCanvas.getContext('2d');
                ctx.clearRect(0, 0, DOM.vizCanvas.width, DOM.vizCanvas.height);
                DOM.speakerIcon.style.opacity = '1';
            }

            // --- Typewriter ---
            function typewriterWrite(text) {
                if (typewriterInterval) clearInterval(typewriterInterval);
                DOM.genText.textContent = '';
                let i = 0;
                typewriterInterval = setInterval(() => {
                    DOM.genText.textContent += text.charAt(i);
                    i++;
                    if (i >= text.length) {
                        clearInterval(typewriterInterval);
                        typewriterInterval = null;
                        DOM.genText.classList.remove('typewriter-cursor');
                    }
                }, CONFIG.typewriterSpeed);
                DOM.genText.classList.add('typewriter-cursor');
            }

            // --- Scene Helpers ---
            function showSpeaker(show) {
                DOM.speakerBubble.classList.toggle('hidden', !show);
                DOM.speakerBubble.classList.toggle('flex', show);
                if (show) {
                    DOM.speakerBubble.classList.add('speaking-ring');
                    startVisualizer();
                } else {
                    DOM.speakerBubble.classList.remove('speaking-ring');
                    stopVisualizer();
                }
            }

            function showCaptions(show) {
                DOM.captionsContainer.classList.toggle('hidden', !show);
            }

            function showDevTools(show) {
                DOM.sceneDevtools.classList.toggle('active', show);
                DOM.sceneDevtools.setAttribute('aria-hidden', !show);
            }

            function showGithub(show) {
                if (show) {
                    DOM.sceneGithub.classList.remove('hidden');
                    // Force reflow
                    void DOM.sceneGithub.offsetWidth;
                    DOM.sceneGithub.classList.add('active');
                } else {
                    DOM.sceneGithub.classList.remove('active');
                    delay(() => DOM.sceneGithub.classList.add('hidden'), 500);
                }
                DOM.sceneGithub.setAttribute('aria-hidden', !show);
            }

            function setPrompt(text) {
                DOM.promptInput.textContent = text;
                DOM.promptInput.classList.toggle('text-white', text !== 'Awaiting node operator input...');
                DOM.promptInput.classList.toggle('text-gray-500', text === 'Awaiting node operator input...');
            }

            function showGenerated(show) {
                DOM.genContainer.classList.toggle('hidden', !show);
            }

            function setOffline(isOffline) {
                if (isOffline) {
                    DOM.wifiIcon.classList.replace('text-cyber-neon', 'text-cyber-red');
                    DOM.netStatus.textContent = 'OFFLINE';
                    DOM.netStatus.classList.add('text-cyber-red');
                    DOM.addressBar.classList.replace('bg-cyber-gray', 'bg-cyber-red/20');
                    DOM.addressBar.classList.replace('border-gray-700/50', 'border-cyber-red/50');
                } else {
                    DOM.wifiIcon.classList.replace('text-cyber-red', 'text-cyber-neon');
                    DOM.netStatus.textContent = 'ONLINE';
                    DOM.netStatus.classList.remove('text-cyber-red');
                    DOM.addressBar.classList.replace('bg-cyber-red/20', 'bg-cyber-gray');
                    DOM.addressBar.classList.replace('border-cyber-red/50', 'border-gray-700/50');
                }
            }

            function setAddress(mode, text) {
                const icon = mode === 'github' ? '<i class="fab fa-github text-white mr-2"></i>' : '<i class="fas fa-lock text-cyber-neon/70 mr-2"></i>';
                DOM.addressBar.innerHTML = `${icon}<span id="address-text">${text}</span>`;
                if (mode === 'github') {
                    DOM.addressBar.classList.replace('bg-cyber-gray', 'bg-[#161b22]');
                    DOM.addressBar.classList.replace('border-gray-700/50', 'border-[#30363d]');
                } else {
                    DOM.addressBar.classList.replace('bg-[#161b22]', 'bg-cyber-gray');
                    DOM.addressBar.classList.replace('border-[#30363d]', 'border-gray-700/50');
                }
            }

            function updateProgress() {
                const pct = ((currentScene + 1) / SCRIPT.length) * 100;
                DOM.progressBar.style.width = `${pct}%`;
            }

            // --- Speech ---
            function loadVoices() {
                return new Promise((resolve) => {
                    const available = synth.getVoices();
                    if (available.length > 0) {
                        voices = available;
                        resolve(voices);
                        return;
                    }
                    synth.onvoiceschanged = () => {
                        voices = synth.getVoices();
                        resolve(voices);
                    };
                    // Fallback if event never fires
                    setTimeout(() => {
                        if (voices.length === 0) {
                            voices = synth.getVoices();
                            resolve(voices);
                        }
                    }, 1000);
                });
            }

            function selectVoice() {
                if (!voices.length) return null;
                const prefs = [
                    'Google UK English Male',
                    'Microsoft David',
                    'Daniel',
                    'Fred',
                    'Male'
                ];
                for (const name of prefs) {
                    const found = voices.find(v => v.name.includes(name));
                    if (found) return found;
                }
                return voices.find(v => v.lang.startsWith('en')) || voices[0];
            }

            function speakScene(index) {
                if (index >= SCRIPT.length) {
                    endPresentation();
                    return;
                }

                currentScene = index;
                updateProgress();
                const scene = SCRIPT[index];
                if (scene.action) scene.action();

                // Update captions
                DOM.captionsText.style.opacity = '0';
                setTimeout(() => {
                    DOM.captionsText.textContent = `> ${scene.narration}`;
                    DOM.captionsText.style.opacity = '1';
                }, 150);

                // Setup utterance
                utterance = new SpeechSynthesisUtterance(scene.narration);
                utterance.rate = CONFIG.speechRate;
                utterance.pitch = CONFIG.speechPitch;
                const voice = selectVoice();
                if (voice) utterance.voice = voice;

                let hasEnded = false;

                utterance.onend = () => {
                    if (hasEnded) return;
                    hasEnded = true;
                    cleanupSpeech();
                    delay(() => speakScene(index + 1), 400);
                };

                utterance.onerror = (e) => {
                    if (hasEnded) return;
                    console.warn('Speech error:', e.error);
                    hasEnded = true;
                    cleanupSpeech();
                    delay(() => speakScene(index + 1), 500);
                };

                // Chrome 15s bug workaround
                const resumeInt = setInterval(() => {
                    if (synth.speaking && !synth.paused) {
                        synth.pause();
                        synth.resume();
                    }
                }, CONFIG.chromeResumeInterval);
                intervals.push(resumeInt);

                // Safety fallback
                const fallback = setTimeout(() => {
                    if (!hasEnded) {
                        hasEnded = true;
                        if (synth.speaking) synth.cancel();
                        cleanupSpeech();
                        speakScene(index + 1);
                    }
                }, scene.duration + 5000);
                timeouts.push(fallback);

                synth.speak(utterance);
            }

            function cleanupSpeech() {
                // Don't cancel synth here, let onend handler manage flow
            }

            // --- Asset gate ---
            function withTimeout(promise, ms, message) {
                return Promise.race([
                    promise,
                    new Promise((_, reject) => {
                        setTimeout(() => reject(new Error(message)), ms);
                    })
                ]);
            }

            function loadTailwindAsset() {
                if (window.__smipTailwindReady) return Promise.resolve();
                // The static CDN tag is parser-blocking, so by the time this runs it
                // has settled. If it failed, inject a fresh request so Retry recovers.
                if (!window.__smipTailwindRetried) {
                    window.__smipTailwindRetried = true;
                    return Promise.reject(new Error('Tailwind CDN failed to load'));
                }
                return new Promise((resolve, reject) => {
                    const script = document.createElement('script');
                    script.src = TAILWIND_CDN;
                    script.async = true;
                    script.onload = () => {
                        window.__smipTailwindReady = true;
                        resolve();
                    };
                    script.onerror = () => reject(new Error('Tailwind CDN request failed'));
                    document.head.appendChild(script);
                });
            }

            function waitForStylesheet(marker) {
                return new Promise((resolve) => {
                    const link = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
                        .find((candidate) => (candidate.href || '').includes(marker));
                    if (!link || link.sheet) return resolve();
                    link.addEventListener('load', () => resolve(), { once: true });
                    link.addEventListener('error', () => resolve(), { once: true });
                });
            }

            function loadAssets() {
                const fontReady = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();
                return withTimeout(
                    Promise.all([
                        loadTailwindAsset(),
                        fontReady,
                        waitForStylesheet('fonts.googleapis.com')
                    ]),
                    ASSET_TIMEOUT,
                    'Timed out loading console assets'
                );
            }

            function setSplashStatus(text, state) {
                DOM.appStatusText.textContent = text;
                DOM.appStatus.dataset.state = state;
                DOM.playOverlay.dataset.state = state;
                DOM.playOverlay.setAttribute('aria-busy', String(state === 'loading'));
                DOM.appSpinner.hidden = state !== 'loading';
            }

            function showAssetError() {
                assetsReady = false;
                DOM.startBtn.disabled = true;
                DOM.appErrorText.textContent = 'The console could not load its stylesheet. Check your connection and retry.';
                DOM.appError.hidden = false;
                setSplashStatus('Console unavailable.', 'error');
                DOM.retryBtn.focus();
            }

            async function retryAssets() {
                DOM.appError.hidden = true;
                DOM.startBtn.disabled = true;
                setSplashStatus('Initializing console…', 'loading');
                try {
                    await loadAssets();
                    assetsReady = true;
                    DOM.startBtn.disabled = false;
                    setSplashStatus('Console ready. Press initialize to begin.', 'ready');
                } catch (error) {
                    showAssetError();
                }
            }

            // --- Control Flow ---
            function startPresentation() {
                if (!assetsReady || isPlaying) return;
                isPlaying = true;

                // Reset UI
                clearAllTimers();
                if (synth.speaking) synth.cancel();

                DOM.playOverlay.style.display = 'none';
                DOM.controlsOverlay.classList.remove('hidden');
                DOM.progressContainer.classList.remove('hidden');

                // Reset scenes
                DOM.sceneDevtools.classList.remove('active');
                DOM.sceneGithub.classList.add('hidden');
                DOM.sceneGithub.classList.remove('active');
                DOM.wasmRow.classList.add('hidden');
                DOM.genContainer.classList.add('hidden');
                DOM.genText.textContent = '';
                setPrompt('Awaiting node operator input...');
                setOffline(false);
                setAddress('default', 'SMIP_CORE // localhost:3000');
                DOM.speakerBubble.style.transform = '';
                DOM.speakerBubble.style.borderColor = '';
                DOM.speakerBubble.classList.remove('speaking-ring');

                currentScene = -1;
                speakScene(0);
            }

            function skipScene() {
                if (!isPlaying) return;
                if (synth.speaking) synth.cancel();
                clearAllTimers();
                // Cancel any pending typewriter
                if (typewriterInterval) clearInterval(typewriterInterval);
                speakScene(currentScene + 1);
            }

            function endPresentation() {
                isPlaying = false;
                clearAllTimers();
                showSpeaker(false);
                DOM.captionsText.textContent = "> The system hummed. And it felt right.";
                DOM.controlsOverlay.classList.add('hidden');
                DOM.progressContainer.classList.add('hidden');

                delay(() => {
                    DOM.playOverlay.style.display = 'flex';
                    DOM.captionsContainer.classList.add('hidden');
                }, 4000);
            }

            // --- Clock ---
            function updateClock() {
                const now = new Date();
                DOM.sysTime.textContent = now.toTimeString().split(' ')[0];
            }

            // --- Event Listeners ---
            function init() {
                // Clock
                updateClock();
                setInterval(updateClock, 1000);

                // Asset gate: stay in the initializing state until the stylesheet
                // and webfonts are actually available, not on a timer.
                setSplashStatus('Initializing console…', 'loading');
                loadAssets().then(() => {
                    assetsReady = true;
                    DOM.startBtn.disabled = false;
                    setSplashStatus('Console ready. Press initialize to begin.', 'ready');
                }).catch(() => {
                    showAssetError();
                });

                // Voice loading (independent of the asset gate; degrades gracefully)
                loadVoices().then(() => {
                    DOM.voiceStatus.textContent = 'Voice patterns loaded. Ready.';
                    DOM.voiceStatus.classList.add('is-ready');
                }).catch(() => {
                    DOM.voiceStatus.textContent = 'Voice fallback active.';
                });

                // Click handlers
                DOM.startBtn.addEventListener('click', startPresentation);
                DOM.retryBtn.addEventListener('click', retryAssets);
                DOM.skipBtn.addEventListener('click', skipScene);
                DOM.replayBtn.addEventListener('click', () => {
                    if (synth.speaking) synth.cancel();
                    clearAllTimers();
                    startPresentation();
                });

                // Keyboard
                document.addEventListener('keydown', (e) => {
                    // Let focused controls handle their own keys (e.g. Retry + Space).
                    const target = e.target;
                    const isInteractive = target && (/^(BUTTON|INPUT|TEXTAREA|SELECT|A)$/.test(target.tagName) || target.isContentEditable);
                    if (isInteractive) return;
                    if (e.code === 'Space' && !isPlaying) {
                        e.preventDefault();
                        startPresentation();
                    } else if (e.code === 'ArrowRight' && isPlaying) {
                        e.preventDefault();
                        skipScene();
                    } else if (e.code === 'KeyR' && isPlaying) {
                        e.preventDefault();
                        if (synth.speaking) synth.cancel();
                        clearAllTimers();
                        startPresentation();
                    }
                });

                // Expose hideDevTools for inline onclick
                window.SMIP = {
                    hideDevTools: () => showDevTools(false)
                };
            }

            // Start
            if (document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', init);
            } else {
                init();
            }

            // Public API
            return {
                hideDevTools: () => showDevTools(false),
                start: startPresentation,
                skip: skipScene
            };
        })();
    