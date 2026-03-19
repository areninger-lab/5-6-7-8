let player;
let songs = [];
let currentSongIndex = 0;
let gameState = 'MENU'; // MENU, DANCE_CLASSIFIER, PRACTICE, TEST
let config = { timingThreshold: 0.2 };
let score = 0;
let currentSongCompleted = false;
let lastBeatShown = -1;

let correctDanceTypes = [];
let targetBeats = [];
let userHitTime = 0;
let feedbackTimeout;
let checkInterval;
let practiceInterval;

const danceStyles = [
    "Waltz", "Tango", "Foxtrot", "Viennese Waltz", "Quickstep",
    "Samba", "Cha Cha", "Rumba", "Paso Doble", "Jive",
    "Swing", "Nightclub 2-Step", "Bolero", "Mambo"
];

// Initialize Game
async function init() {
    try {
        const configResponse = await fetch('config.json');
        if (configResponse.ok) {
            config = await configResponse.json();
        }

        const songsResponse = await fetch('songs.json');
        songs = await songsResponse.json();
        shuffle(songs);
        renderDanceButtons();
        setupEventListeners();
        showMenu();
    } catch (error) {
        console.error("Failed to load game data:", error);
    }
}

// YouTube API Callback
function onYouTubeIframeAPIReady() {
    init();
}

function setupEventListeners() {
    document.getElementById('btn-dance-classifier').addEventListener('click', () => startMode('DANCE_CLASSIFIER'));
    document.getElementById('btn-practice-mode').addEventListener('click', () => startMode('PRACTICE'));
    document.getElementById('btn-test-mode').addEventListener('click', () => startMode('TEST'));
    document.getElementById('btn-back-to-menu').addEventListener('click', showMenu);
    document.getElementById('btn-next-song').addEventListener('click', nextSong);
    document.getElementById('hit-the-1').addEventListener('click', handleHitThe1);
}

function showMenu() {
    gameState = 'MENU';
    if (player) player.stopVideo();
    document.getElementById('main-menu').classList.remove('hidden');
    document.getElementById('game-play').classList.add('hidden');
    document.getElementById('score-tracker').classList.add('hidden');
    clearInterval(practiceInterval);
    clearInterval(checkInterval);
    clearTimeout(feedbackTimeout);
}

function startMode(mode) {
    gameState = mode;
    currentSongIndex = 0;
    score = 0;
    updateScore();

    document.getElementById('main-menu').classList.add('hidden');
    document.getElementById('game-play').classList.remove('hidden');

    if (mode !== 'PRACTICE') {
        document.getElementById('score-tracker').classList.remove('hidden');
    } else {
        document.getElementById('score-tracker').classList.add('hidden');
    }

    loadSong(currentSongIndex);
}

function loadSong(index) {
    const song = songs[index];
    const videoId = extractVideoId(song.youtubeUrl || song.youtubeId);
    correctDanceTypes = song.danceTypes;
    targetBeats = song.beats;
    currentSongCompleted = false;
    lastBeatShown = -1;

    // Reset UI
    document.querySelectorAll('.game-mode').forEach(el => el.classList.add('hidden'));
    document.getElementById('feedback-area').classList.add('hidden');
    document.getElementById('visual-cue').classList.add('hidden');

    clearInterval(practiceInterval);
    clearInterval(checkInterval);
    clearTimeout(feedbackTimeout);

    if (gameState === 'DANCE_CLASSIFIER') {
        document.getElementById('dance-classifier').classList.remove('hidden');
    } else if (gameState === 'PRACTICE') {
        document.getElementById('practice-mode').classList.remove('hidden');
    } else if (gameState === 'TEST') {
        document.getElementById('test-mode').classList.remove('hidden');
    }

    if (player) {
        player.loadVideoById(videoId);
    } else {
        player = new YT.Player('player', {
            height: '360',
            width: '640',
            videoId: videoId,
            events: {
                'onReady': onPlayerReady,
                'onStateChange': onPlayerStateChange
            }
        });
    }
}

function onPlayerReady(event) {
    if (gameState === 'PRACTICE') {
        startPracticeCues();
    }
}

function onPlayerStateChange(event) {
    if (event.data === YT.PlayerState.PLAYING && gameState === 'PRACTICE') {
        startPracticeCues();
    } else if (event.data !== YT.PlayerState.PLAYING) {
        clearInterval(practiceInterval);
    }
}

function startPracticeCues() {
    clearInterval(practiceInterval);
    practiceInterval = setInterval(() => {
        const currentTime = player.getCurrentTime();
        // Check if current time is near any beat
        targetBeats.forEach((beat, index) => {
            if (currentTime >= beat && currentTime < beat + 0.2) {
                if (lastBeatShown !== index) {
                    showVisualCue();
                    lastBeatShown = index;
                }
            }
        });
    }, 50);
}

function selectDance(style) {
    if (gameState !== 'DANCE_CLASSIFIER' || currentSongCompleted) return;

    if (correctDanceTypes.includes(style)) {
        score++;
        updateScore();
        currentSongCompleted = true;
        showFeedback("Correct!", "success");
    } else {
        showFeedback(`Try again! "${style}" is not correct.`, "error");
    }
}

function handleHitThe1() {
    if (gameState !== 'TEST' || currentSongCompleted) return;

    userHitTime = player.getCurrentTime();
    let closestBeat = targetBeats[0];
    let minDiff = Math.abs(userHitTime - closestBeat);

    targetBeats.forEach(beat => {
        let diff = Math.abs(userHitTime - beat);
        if (diff < minDiff) {
            minDiff = diff;
            closestBeat = beat;
        }
    });

    const diff = userHitTime - closestBeat;
    const absDiff = Math.abs(diff);

    if (absDiff <= config.timingThreshold) {
        score++;
        updateScore();
        currentSongCompleted = true;
        showFeedback(`Perfect! ${absDiff.toFixed(2)}s diff.`, "success");
    } else {
        currentSongCompleted = true; // Still complete the song even if wrong? User said 0 for incorrect.
        showFeedback(`${absDiff.toFixed(2)}s ${diff > 0 ? 'late' : 'early'}.`, "error");
    }

    // Replay with visual cue after feedback
    feedbackTimeout = setTimeout(() => {
        replayWithCue(closestBeat);
    }, 1500);
}

function showFeedback(message, type) {
    const feedbackArea = document.getElementById('feedback-area');
    const feedbackMsg = document.getElementById('feedback-message');
    feedbackMsg.textContent = message;
    feedbackArea.classList.remove('hidden');

    if (type === 'error') {
        feedbackMsg.style.color = 'var(--error-red)';
    } else {
        feedbackMsg.style.color = 'var(--accent-gold)';
    }
}

function replayWithCue(targetBeat) {
    const startPos = Math.max(0, targetBeat - 2);
    player.seekTo(startPos, true);
    player.playVideo();

    clearInterval(checkInterval);
    checkInterval = setInterval(() => {
        const currentTime = player.getCurrentTime();
        if (currentTime >= targetBeat) {
            showVisualCue();
            clearInterval(checkInterval);
        }
    }, 10);
}

function showVisualCue() {
    const cue = document.getElementById('visual-cue');
    cue.classList.remove('hidden');
    setTimeout(() => {
        cue.classList.add('hidden');
    }, 500);
}

function nextSong() {
    if (!currentSongCompleted && gameState !== 'PRACTICE' && gameState !== 'MENU') {
        // Skipped song, no point. (score already at current level)
    }
    currentSongIndex = (currentSongIndex + 1) % songs.length;
    loadSong(currentSongIndex);
}

function updateScore() {
    document.getElementById('current-score').textContent = score;
}

// Helpers
function extractVideoId(urlOrId) {
    if (!urlOrId) return "";
    if (urlOrId.length === 11 && !urlOrId.includes("/") && !urlOrId.includes(".")) return urlOrId;
    const regex = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/i;
    const match = urlOrId.match(regex);
    return match ? match[1] : urlOrId;
}

function renderDanceButtons() {
    const container = document.getElementById('dance-buttons');
    container.innerHTML = '';
    danceStyles.forEach(style => {
        const btn = document.createElement('button');
        btn.className = 'gold-button';
        btn.textContent = style;
        btn.onclick = () => selectDance(style);
        container.appendChild(btn);
    });
}

function shuffle(array) {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
}
