
/* ==============================
   LATTLE WORD BANK
============================== */

let allowedWords = new Set(answers);

async function loadDictionary() {
    try {
        const response = await fetch("lattle-guesses.txt");

        if (!response.ok) {
            throw new Error("Dictionary could not be loaded.");
        }

        const text = await response.text();

        const dictionaryWords = text
            .split(/\s+/)
            .map(word => word.trim().toUpperCase())
            .filter(word => /^[A-Z]{5}$/.test(word));

        dictionaryWords.forEach(word => allowedWords.add(word));
        allowedWords.add(PRELAUNCH_ANSWER);

        console.log("Dictionary loaded:", allowedWords.size, "words.");

    } catch (error) {
        console.error("Dictionary loading failed:", error);
        message.textContent = "Couldn't load the dictionary. Please refresh.";
    }
}

/* ==============================
   GAME SETTINGS
============================== */

const keyboardRows = [
    "QWERTYUIOP",
    "ASDFGHJKL",
    "ZXCVBNM"
];

let answer;
let gameMode = "daily";
let guesses = [];
let currentGuess = "";
let gameOver = false;
let isAnimating = false;
let keyboardStates = {};
let countdownInterval = null;

const board = document.getElementById("board");
const keyboard = document.getElementById("keyboard");
const message = document.getElementById("message");
const helpModal = document.getElementById("help-modal");

const resultModal = document.getElementById("result-modal");
const resultAnswer = document.getElementById("result-answer");
const countdown = document.getElementById("countdown");
const confettiCanvas = document.getElementById("confetti-canvas");
const confettiContext = confettiCanvas.getContext("2d");

const unlimitedButton = document.getElementById("unlimited-button");
const dailyButton = document.getElementById("daily-button");
const resultUnlimitedButton = document.getElementById("result-unlimited-button");
const closeResultButton = document.getElementById("close-result");

const resultHeading = resultModal.querySelector("h2");
const resultComeBack = resultModal.querySelector(".come-back");
const countdownContainer = resultModal.querySelector(".countdown-container");

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/* ==============================
   DAILY WORD
============================== */

const LAUNCH_DATE = "2027-01-01";
const PRELAUNCH_ANSWER = "TESTS";

function getDailyAnswer() {
    const easternDate = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/New_York",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).format(new Date());

    const today = Date.parse(easternDate + "T00:00:00Z");
    const launch = Date.parse(LAUNCH_DATE + "T00:00:00Z");

    if (today < launch) {
        return {
            word: PRELAUNCH_ANSWER,
            number: 0
        };
    }

    const number = Math.floor((today - launch) / 86400000) + 1;
    const word = answers[number - 1];

    if (!word || !/^[A-Z]{5}$/.test(word)) {
        console.error(`LATTLE answer #${number} is missing or invalid.`);

        return {
            word: PRELAUNCH_ANSWER,
            number
        };
    }

    return {
        word,
        number
    };
}

/* ==============================
   START GAME
============================== */

function startGame(mode = "daily") {
    gameMode = mode;

    if (gameMode === "unlimited") {
        answer = answers[Math.floor(Math.random() * answers.length)];
        document.getElementById("puzzle-number").textContent = "UNLIMITED";
    } else {
        const daily = getDailyAnswer();
        answer = daily.word;

        document.getElementById("puzzle-number").textContent =
            "#" + String(daily.number).padStart(3, "0");
    }

    guesses = [];
    currentGuess = "";
    gameOver = false;
    isAnimating = false;
    keyboardStates = {};

    resultModal.classList.add("hidden");

    if (countdownInterval) {
        clearInterval(countdownInterval);
        countdownInterval = null;
    }

    if (confettiAnimation) {
        cancelAnimationFrame(confettiAnimation);
        confettiAnimation = null;
        confettiContext.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }

    message.textContent = "Good luck!";
unlimitedButton.classList.toggle("hidden", gameMode === "unlimited");
dailyButton.classList.toggle("hidden", gameMode !== "unlimited");
    createBoard();
    createKeyboard();
    renderBoard();
}

function createBoard() {
    board.innerHTML = "";

    for (let row = 0; row < 6; row++) {
        for (let col = 0; col < 5; col++) {
            const tile = document.createElement("div");

            tile.className = "tile";
            tile.id = `tile-${row}-${col}`;

            board.appendChild(tile);
        }
    }
}

function createKeyboard() {
    keyboard.innerHTML = "";

    keyboardRows.forEach((letters, rowIndex) => {
        const row = document.createElement("div");
        row.className = "keyboard-row";

        if (rowIndex === 2) {
            row.appendChild(createKey("ENTER", "wide"));
        }

        for (const letter of letters) {
            row.appendChild(createKey(letter));
        }

        if (rowIndex === 2) {
            row.appendChild(createKey("⌫", "wide"));
        }

        keyboard.appendChild(row);
    });
}

function createKey(letter, extraClass = "") {
    const key = document.createElement("button");

    key.className = `key ${extraClass}`;
    key.textContent = letter;

    if (keyboardStates[letter]) {
        key.classList.add(keyboardStates[letter]);
    }

    key.addEventListener("click", () => handleInput(letter));

    return key;
}

/* ==============================
   INPUT
============================== */

function handleInput(key) {
    if (gameOver || isAnimating) return;

    if (key === "ENTER") {
        submitGuess();
        return;
    }

    if (key === "⌫" || key === "BACKSPACE") {
        currentGuess = currentGuess.slice(0, -1);
    } else if (/^[A-Z]$/.test(key) && currentGuess.length < 5) {
        currentGuess += key;
    }

    renderBoard();
}

/* ==============================
   RENDER BOARD
============================== */

function renderBoard() {
    for (let row = 0; row < 6; row++) {
        const word = guesses[row] ||
            (row === guesses.length ? currentGuess : "");

        const result = guesses[row] ? checkGuess(guesses[row]) : [];

        for (let col = 0; col < 5; col++) {
            const tile = document.getElementById(`tile-${row}-${col}`);

            const previousLetter = tile.textContent;
            const newLetter = word[col] || "";

            tile.textContent = newLetter;

            if (guesses[row]) {
                tile.className = `tile ${result[col]}`;
            } else {
                tile.className = "tile";

                if (newLetter && newLetter !== previousLetter) {
                    tile.classList.add("pop");
                }
            }
        }
    }
}

/* ==============================
   CHECK WORD
============================== */

function checkGuess(guess) {
    const result = Array(5).fill("absent");
    const remaining = answer.split("");

    for (let i = 0; i < 5; i++) {
        if (guess[i] === answer[i]) {
            result[i] = "correct";
            remaining[i] = null;
        }
    }

    for (let i = 0; i < 5; i++) {
        if (result[i] === "correct") continue;

        const match = remaining.indexOf(guess[i]);

        if (match !== -1) {
            result[i] = "present";
            remaining[match] = null;
        }
    }

    return result;
}

/* ==============================
   KEYBOARD COLORS
============================== */

function updateKeyboard(guess, result) {
    const priority = {
        absent: 1,
        present: 2,
        correct: 3
    };

    for (let i = 0; i < 5; i++) {
        const letter = guess[i];
        const status = result[i];
        const previous = keyboardStates[letter];

        if (!previous || priority[status] > priority[previous]) {
            keyboardStates[letter] = status;
        }
    }
}

/* ==============================
   SUBMIT GUESS
============================== */

async function submitGuess() {
    if (currentGuess.length !== 5) {
        shakeRow();
        message.textContent = "Your guess needs five letters!";
        return;
    }

    if (!allowedWords.has(currentGuess)) {
        shakeRow();
        message.textContent = "That word isn't in our word list!";
        return;
    }

    isAnimating = true;

    const guess = currentGuess;
    const result = checkGuess(guess);
    const row = guesses.length;

    guesses.push(guess);
    currentGuess = "";

    renderBoard();

    for (let col = 0; col < 5; col++) {
        const tile = document.getElementById(`tile-${row}-${col}`);

        tile.className = "tile";
        tile.textContent = guess[col];
    }

    for (let col = 0; col < 5; col++) {
        const tile = document.getElementById(`tile-${row}-${col}`);

        tile.classList.add("flip");

        await wait(250);

        tile.classList.add(result[col]);

        await wait(250);
    }

    updateKeyboard(guess, result);
    createKeyboard();

    if (guess === answer) {
        gameOver = true;

        for (let col = 0; col < 5; col++) {
            const tile = document.getElementById(`tile-${row}-${col}`);

            await wait(100);
            tile.classList.add("win-bounce");
        }

        message.textContent = "You found the word!";
        showCelebration();

    } else if (guesses.length === 6) {
        gameOver = true;

        if (gameMode === "unlimited") {
            showLossResult();
        } else {
            message.textContent =
                `The word was ${answer}. Better luck tomorrow!`;
        }

    } else {
        message.textContent =
            `${6 - guesses.length} guesses remaining.`;
    }

    isAnimating = false;
}

/* ==============================
   WIN / LOSS RESULTS
============================== */

function showCelebration() {
    resultAnswer.textContent = answer;
    resultModal.classList.remove("hidden");

    startConfetti();

    if (gameMode === "daily") {
        resultHeading.textContent = "Congrats!";
        resultComeBack.textContent = "Come back tomorrow!";

        countdownContainer.classList.remove("hidden");
        resultUnlimitedButton.classList.remove("hidden");
        closeResultButton.textContent = "Continue";

        updateCountdown();

        if (countdownInterval) {
            clearInterval(countdownInterval);
        }

        countdownInterval = setInterval(updateCountdown, 1000);

    } else {
        resultHeading.textContent = "Congrats!";
        resultComeBack.textContent = "Ready for another round?";

        countdownContainer.classList.add("hidden");
        resultUnlimitedButton.classList.add("hidden");
        closeResultButton.textContent = "Play Again";
    }
}

function showLossResult() {
    resultAnswer.textContent = answer;
    resultHeading.textContent = "Round over!";
    resultComeBack.textContent = "Better luck next time!";

    countdownContainer.classList.add("hidden");
    resultUnlimitedButton.classList.add("hidden");
    closeResultButton.textContent = "Try Again";

    resultModal.classList.remove("hidden");
}

closeResultButton.addEventListener("click", () => {
    if (gameMode === "unlimited") {
        startGame("unlimited");
    } else {
        resultModal.classList.add("hidden");
    }
});

unlimitedButton.addEventListener("click", () => {
    startGame("unlimited");
});

resultUnlimitedButton.addEventListener("click", () => {
    startGame("unlimited");
});

dailyButton.addEventListener("click", () => {
    startGame("daily");
});

/* ==============================
   COUNTDOWN
============================== */

function getNextEasternMidnight() {
    const now = new Date();

    const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    });

    const parts = formatter.formatToParts(now);

    const getPart = type =>
        Number(parts.find(part => part.type === type).value);

    const year = getPart("year");
    const month = getPart("month");
    const day = getPart("day");

    const nextDay = new Date(Date.UTC(year, month - 1, day + 1));

    const desiredUTC = Date.UTC(
        nextDay.getUTCFullYear(),
        nextDay.getUTCMonth(),
        nextDay.getUTCDate()
    );

    let target = desiredUTC + 5 * 60 * 60 * 1000;

    for (let i = 0; i < 3; i++) {
        const targetParts = new Intl.DateTimeFormat("en-US", {
            timeZone: "America/New_York",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hourCycle: "h23"
        }).formatToParts(new Date(target));

        const getTargetPart = type =>
            Number(targetParts.find(part => part.type === type).value);

        const localAsUTC = Date.UTC(
            getTargetPart("year"),
            getTargetPart("month") - 1,
            getTargetPart("day"),
            getTargetPart("hour"),
            getTargetPart("minute"),
            getTargetPart("second")
        );

        const offset = localAsUTC - target;
        target = desiredUTC - offset;
    }

    return target;
}

function updateCountdown() {
    const difference = Math.max(
        0,
        getNextEasternMidnight() - Date.now()
    );

    const totalSeconds = Math.floor(difference / 1000);

    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    countdown.textContent =
        String(hours).padStart(2, "0") + ":" +
        String(minutes).padStart(2, "0") + ":" +
        String(seconds).padStart(2, "0");
}

/* ==============================
   CONFETTI
============================== */

let confettiParticles = [];
let confettiAnimation = null;

function resizeConfettiCanvas() {
    const ratio = window.devicePixelRatio || 1;

    confettiCanvas.width = window.innerWidth * ratio;
    confettiCanvas.height = window.innerHeight * ratio;

    confettiCanvas.style.width = window.innerWidth + "px";
    confettiCanvas.style.height = window.innerHeight + "px";

    confettiContext.setTransform(ratio, 0, 0, ratio, 0, 0);
}

window.addEventListener("resize", resizeConfettiCanvas);
resizeConfettiCanvas();

function startConfetti() {
    if (confettiAnimation) {
        cancelAnimationFrame(confettiAnimation);
    }

    confettiParticles = [];

    const colors = [
        "#FFB52E",
        "#FFD65A",
        "#FF8C42",
        "#F56D91",
        "#7BCB9B",
        "#75B9F0",
        "#B99AE8"
    ];

    for (let i = 0; i < 170; i++) {
        confettiParticles.push({
            x: Math.random() * window.innerWidth,
            y: -Math.random() * window.innerHeight,
            size: Math.random() * 8 + 4,
            speedX: Math.random() * 4 - 2,
            speedY: Math.random() * 3 + 2,
            rotation: Math.random() * 360,
            rotationSpeed: Math.random() * 8 - 4,
            color: colors[Math.floor(Math.random() * colors.length)]
        });
    }

    animateConfetti();
}

function animateConfetti() {
    confettiContext.clearRect(
        0,
        0,
        window.innerWidth,
        window.innerHeight
    );

    confettiParticles.forEach(particle => {
        particle.x += particle.speedX;
        particle.y += particle.speedY;
        particle.rotation += particle.rotationSpeed;
        particle.speedY += 0.035;

        confettiContext.save();
        confettiContext.translate(particle.x, particle.y);
        confettiContext.rotate(particle.rotation * Math.PI / 180);
        confettiContext.fillStyle = particle.color;

        confettiContext.fillRect(
            -particle.size / 2,
            -particle.size / 2,
            particle.size,
            particle.size * 0.65
        );

        confettiContext.restore();
    });

    confettiParticles = confettiParticles.filter(
        particle => particle.y < window.innerHeight + 30
    );

    if (confettiParticles.length > 0) {
        confettiAnimation = requestAnimationFrame(animateConfetti);
    } else {
        confettiContext.clearRect(
            0,
            0,
            window.innerWidth,
            window.innerHeight
        );

        confettiAnimation = null;
    }
}

/* ==============================
   SHAKE CURRENT ROW
============================== */

function shakeRow() {
    const row = guesses.length;

    for (let col = 0; col < 5; col++) {
        const tile = document.getElementById(`tile-${row}-${col}`);

        tile.classList.remove("shake");
        void tile.offsetWidth;
        tile.classList.add("shake");
    }
}

/* ==============================
   PHYSICAL KEYBOARD
============================== */

document.addEventListener("keydown", event => {
    if (event.key === "Enter") {
        handleInput("ENTER");
    } else if (event.key === "Backspace") {
        handleInput("BACKSPACE");
    } else if (/^[a-zA-Z]$/.test(event.key)) {
        handleInput(event.key.toUpperCase());
    }
});

/* ==============================
   HOW TO PLAY
============================== */

document.getElementById("help-button").addEventListener("click", () => {
    helpModal.classList.remove("hidden");
});

document.getElementById("close-help").addEventListener("click", () => {
    helpModal.classList.add("hidden");
});

document.getElementById("play-button").addEventListener("click", () => {
    helpModal.classList.add("hidden");
});

helpModal.addEventListener("click", event => {
    if (event.target === helpModal) {
        helpModal.classList.add("hidden");
    }
});

/* ==============================
   INITIALIZE
============================== */

loadDictionary().then(() => {
    startGame();
});
