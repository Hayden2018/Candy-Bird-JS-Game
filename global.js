// The point and size class used in this program
function Point(x, y) {
    this.x = (x)? parseFloat(x) : 0.0;
    this.y = (y)? parseFloat(y) : 0.0;
}

function Size(w, h) {
    this.w = (w)? parseFloat(w) : 0.0;
    this.h = (h)? parseFloat(h) : 0.0;
}

// function for checking intersection
function intersect(pos1, size1, pos2, size2) {
    return (pos1.x < pos2.x + size2.w && pos1.x + size1.w > pos2.x &&
            pos1.y < pos2.y + size2.h && pos1.y + size1.h > pos2.y);
}

var motionType = {NONE:0, LEFT:1, RIGHT:2}; // Motion enum

var PLAYER_SIZE = new Size(40, 40);         // The size of the player
var MONSTER_SIZE = new Size(40, 40);        // The size of a monster
var SCREEN_SIZE = new Size(600, 560);       // The size of the game screen
var PLAYER_INIT_POS  = new Point(0, 0);     // The initial position of the player

var MOVE_DISPLACEMENT = 5;                  // The speed of the player in motion
var JUMP_SPEED = 15;                        // The speed of the player jumping
var VERTICAL_DISPLACEMENT = 1;              // The displacement of vertical speed
var GAME_INTERVAL = 25;                     // The time interval of running the game

var player = null;                          // The player object
var monsters = [];                          // The list of monsters
var gameInterval = null;                    // The game interval
var timeInterval = null;                    // The timer
var redPortal = null;                       // Red Portal
var bluePortal = null;                      // Blue Portal
var platformGrid = [];                      // 7x10 grid of platform tiles (row 6 = floor)
var reachableTiles = [];                    // Standing tiles reachable from Start (0, 0)

var BULLET_SIZE = new Size(10, 10); // The size of a bullet
var BULLET_SPEED = 10.0;            // The speed of a bullet
var SHOOT_INTERVAL = 200.0;         // The period when shooting is disabled
var canShoot = true;                // A flag indicating whether the player can shoot a bullet

// Game state information
var bulletRemain = 8;
var secondsLeft = 30;
var score = 0;
var portalCool = true;
var playerName = "";
var playerId = "";
var cheating = false;
var overlayActive = false;
var overlayPrimaryHandler = null;
var overlaySecondaryHandler = null;

// Level information
var currentLevel = 1;
var monsterSpeed = 2;
var monsterCount = 6;
var bulletCount = 8;
var rectProb = 0.75;
var timeAllow = 30;

// Sounds
var collectSound = new Audio("collect.wav");
var killSound = new Audio("monsterDie.wav");
var passSound = new Audio("pass.wav");
var dieSound = new Audio("playerDie.wav");
var shootSound = new Audio("shoot.wav");
var BGM = new Audio("background.mp3");

BGM.onended = () => {
    var p = BGM.play();
    if (p && p.catch) p.catch(() => {});
};

// Allow repeatedly playing same sound safely
function play(sound) {
    try {
        sound.pause();
        sound.currentTime = 0;
        var p = sound.play();
        if (p && p.catch) p.catch(() => {});
    } catch (e) {}
}

// Run callback after sound finishes, with timeout fallback if audio is blocked/unavailable
function afterSound(sound, callback, fallbackMs) {
    var called = false;
    var timerId = null;
    function done() {
        if (called) return;
        called = true;
        if (timerId !== null) clearTimeout(timerId);
        sound.onended = null;
        callback();
    }
    sound.onended = done;
    timerId = setTimeout(done, fallbackMs || 1800);
}

// In-canvas overlay modal replacing browser alert/confirm/prompt
function showOverlay(opts) {
    overlayActive = true;
    var overlay = document.getElementById("canvas-overlay");
    var titleEl = document.getElementById("overlay-title");
    var msgEl = document.getElementById("overlay-msg");
    var inputEl = document.getElementById("overlay-input");
    var primaryBtn = document.getElementById("overlay-primary");
    var secondaryBtn = document.getElementById("overlay-secondary");

    titleEl.textContent = opts.title || "";
    msgEl.textContent = opts.message || "";

    if (opts.showInput) {
        inputEl.classList.remove("hidden");
        inputEl.value = opts.inputDefault || "";
    } else {
        inputEl.classList.add("hidden");
        inputEl.value = "";
    }

    primaryBtn.textContent = opts.primaryText || "OK";
    overlayPrimaryHandler = function() {
        var val = inputEl.value;
        hideOverlay();
        if (opts.onPrimary) opts.onPrimary(val);
    };
    primaryBtn.onclick = overlayPrimaryHandler;

    if (opts.secondaryText) {
        secondaryBtn.textContent = opts.secondaryText;
        secondaryBtn.classList.remove("hidden");
        overlaySecondaryHandler = function() {
            hideOverlay();
            if (opts.onSecondary) opts.onSecondary();
        };
        secondaryBtn.onclick = overlaySecondaryHandler;
    } else {
        secondaryBtn.classList.add("hidden");
        overlaySecondaryHandler = null;
        secondaryBtn.onclick = null;
    }

    overlay.classList.remove("hidden");
    if (opts.showInput) {
        inputEl.focus();
        inputEl.select();
    } else {
        primaryBtn.focus();
    }
}

function hideOverlay() {
    overlayActive = false;
    overlayPrimaryHandler = null;
    overlaySecondaryHandler = null;
    var overlay = document.getElementById("canvas-overlay");
    if (overlay) overlay.classList.add("hidden");
}

// Compute reachable standing tiles via BFS from Start (row 0, col 0) to Exit (row 6, col 9)
function analyzePlatformGrid(grid) {
    var rows = 7;
    var cols = 10;
    var dist = [];
    for (var r = 0; r < rows; r++) {
        dist.push(new Array(cols).fill(-1));
    }
    var queue = [];
    if (grid[0][0]) {
        dist[0][0] = 0;
        queue.push([0, 0]);
    }

    function enqueue(nr, nc, nd) {
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) return;
        if (!grid[nr][nc]) return;
        if (dist[nr][nc] === -1 || nd < dist[nr][nc]) {
            dist[nr][nc] = nd;
            queue.push([nr, nc]);
        }
    }

    for (var head = 0; head < queue.length; head++) {
        var cur = queue[head];
        var r = cur[0];
        var c = cur[1];
        var d = dist[r][c];

        // Walk left / right on same row
        if (c > 0 && grid[r][c - 1]) enqueue(r, c - 1, d + 1);
        if (c < cols - 1 && grid[r][c + 1]) enqueue(r, c + 1, d + 1);

        // Jump over a single 60px gap (reachable even under ceiling)
        if (c > 1 && !grid[r][c - 1] && grid[r][c - 2]) enqueue(r, c - 2, d + 2);
        if (c < cols - 2 && !grid[r][c + 1] && grid[r][c + 2]) enqueue(r, c + 2, d + 2);

        // Drop down through an adjacent empty slot on current row
        if (r < rows - 1) {
            if (c > 0 && !grid[r][c - 1]) {
                for (var dr = r + 1; dr < rows; dr++) {
                    if (grid[dr][c - 1]) {
                        enqueue(dr, c - 1, d + (dr - r));
                        break;
                    }
                }
            }
            if (c < cols - 1 && !grid[r][c + 1]) {
                for (var dr2 = r + 1; dr2 < rows; dr2++) {
                    if (grid[dr2][c + 1]) {
                        enqueue(dr2, c + 1, d + (dr2 - r));
                        break;
                    }
                }
            }
        }

        // Jump up through an open gap directly above
        if (r > 0 && !grid[r - 1][c]) {
            if (c > 0 && grid[r - 1][c - 1]) enqueue(r - 1, c - 1, d + 2);
            if (c < cols - 1 && grid[r - 1][c + 1]) enqueue(r - 1, c + 1, d + 2);
        }
    }

    var tiles = [];
    for (var rr = 0; rr < rows; rr++) {
        for (var cc = 0; cc < cols; cc++) {
            if (dist[rr][cc] !== -1) {
                tiles.push({ row: rr, col: cc, dist: dist[rr][cc] });
            }
        }
    }

    return {
        solvable: dist[6][9] !== -1,
        exitDist: dist[6][9],
        reachable: tiles
    };
}

// Generate guaranteed-solvable platforms in the game (10 visible columns x = 0..540)
function generatePlatforms() {
    var bestGrid = null;
    var bestAnalysis = null;
    var maxExitSteps = Math.max(18, Math.floor(timeAllow * 1.1));

    for (var attempt = 0; attempt < 60; attempt++) {
        var grid = [];
        for (var r = 0; r < 6; r++) {
            var row = new Array(10).fill(false);
            var count = 0;
            for (var c = 0; c < 10; c++) {
                if ((Math.random() < rectProb || (r === 0 && c === 0)) && count < 8) {
                    row[c] = true;
                    count++;
                }
            }
            // Ensure at least 4 platforms and at least 2 gaps per row for fair navigation
            while (count < 4) {
                var rc = Math.floor(Math.random() * 10);
                if (!row[rc]) {
                    row[rc] = true;
                    count++;
                }
            }
            while (count > 8) {
                var dc = Math.floor(Math.random() * 10);
                if (row[dc] && !(r === 0 && dc === 0)) {
                    row[dc] = false;
                    count--;
                }
            }
            grid.push(row);
        }
        // Row 6 is the solid bottom floor (y = 540)
        grid.push(new Array(10).fill(true));

        var analysis = analyzePlatformGrid(grid);
        if (analysis.solvable && analysis.exitDist <= maxExitSteps && analysis.reachable.length >= 16) {
            bestGrid = grid;
            bestAnalysis = analysis;
            break;
        }
        if (analysis.solvable && (!bestAnalysis || analysis.exitDist < bestAnalysis.exitDist)) {
            bestGrid = grid;
            bestAnalysis = analysis;
        }
    }

    // Deterministic fallback if random rolls ever miss
    if (!bestGrid) {
        bestGrid = [];
        for (var fr = 0; fr < 6; fr++) {
            var frow = new Array(10).fill(true);
            frow[(fr * 3 + 2) % 10] = false;
            frow[(fr * 3 + 7) % 10] = false;
            if (fr === 0) frow[0] = true;
            bestGrid.push(frow);
        }
        bestGrid.push(new Array(10).fill(true));
        bestAnalysis = analyzePlatformGrid(bestGrid);
    }

    platformGrid = bestGrid;
    reachableTiles = bestAnalysis.reachable;

    var platformsEl = document.getElementById("platforms");
    for (var pr = 0; pr < 6; pr++) {
        var y = 60 + pr * 80;
        for (var pc = 0; pc < 10; pc++) {
            if (!platformGrid[pr][pc]) continue;
            var platform = document.createElementNS("http://www.w3.org/2000/svg", "use");
            platform.setAttribute("x", pc * 60);
            platform.setAttribute("y", y);
            platform.setAttribute("width", 60);
            platform.setAttribute("height", 20);
            platform.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", "#block");
            platformsEl.appendChild(platform);
        }
    }
}

// Check too close to another candy
function closeToCandy(x, y) {
    var candies = document.getElementById("dish");
    for (var i = 0; i < candies.childNodes.length; i++) {
        var node = candies.childNodes.item(i);

        var cx = parseFloat(node.getAttribute("x"));
        var cy = parseFloat(node.getAttribute("y"));
        let xclose = Math.abs(cx - x) < 100;
        let yclose = cy == y;
        if (yclose && xclose) return true;
    }
    return false;
}

// Generate candy strictly on reachable platform surfaces (excluding start & exit tiles)
function generateCandy() {
    var candidates = reachableTiles.filter(t => {
        if (t.row === 0 && t.col === 0) return false;
        if (t.row === 6 && t.col >= 8) return false;
        return true;
    });

    // Fisher-Yates shuffle
    for (var s = candidates.length - 1; s > 0; s--) {
        var j = Math.floor(Math.random() * (s + 1));
        var tmp = candidates[s];
        candidates[s] = candidates[j];
        candidates[j] = tmp;
    }

    var dish = document.getElementById("dish");
    var placed = 0;

    function addCandyAt(tile) {
        var x = tile.col * 60 + 15;
        var y = tile.row * 80 + 20;
        var candy = document.createElementNS("http://www.w3.org/2000/svg", "use");
        candy.setAttribute("x", x);
        candy.setAttribute("y", y);
        candy.setAttribute("width", 30);
        candy.setAttribute("height", 30);
        candy.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", "#candy");
        dish.appendChild(candy);
        placed++;
    }

    // First pass: respect horizontal spacing between candies on same row
    for (var i = 0; i < candidates.length && placed < 8; i++) {
        var t = candidates[i];
        var x = t.col * 60 + 15;
        var y = t.row * 80 + 20;
        if (closeToCandy(x, y)) continue;
        addCandyAt(t);
    }

    // Second pass fallback if tight layout needs closer candies to reach 8
    for (var k = 0; k < candidates.length && placed < 8; k++) {
        var t2 = candidates[k];
        var x2 = t2.col * 60 + 15;
        var y2 = t2.row * 80 + 20;
        var duplicate = false;
        for (var m = 0; m < dish.childNodes.length; m++) {
            var n = dish.childNodes.item(m);
            if (parseFloat(n.getAttribute("x")) === x2 && parseFloat(n.getAttribute("y")) === y2) {
                duplicate = true;
                break;
            }
        }
        if (!duplicate) addCandyAt(t2);
    }
}

// This function shoots a bullet from the player
function shootBullet() {

    // Disable shooting for a short period of time
    canShoot = false;
    play(shootSound);
    setTimeout(() => { canShoot = true; }, SHOOT_INTERVAL);

    // Create the bullet using the use node
    var bullet = document.createElementNS("http://www.w3.org/2000/svg", "use");
    if (player.orientation == motionType.RIGHT) bullet.setAttribute("direction", "right");
    if (player.orientation == motionType.LEFT) bullet.setAttribute("direction", "left");
    bullet.setAttribute("x", player.position.x + PLAYER_SIZE.w / 2 - BULLET_SIZE.w / 2);
    bullet.setAttribute("y", player.position.y + PLAYER_SIZE.h / 2 - BULLET_SIZE.h / 2);
    bullet.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", "#bullet");
    document.getElementById("bullets").appendChild(bullet);

    if (!cheating) bulletRemain -= 1;
    document.getElementById("remain").innerHTML = bulletRemain;
}

// This function updates the position of the bullets
function moveBullets() {
    // Go through all bullets
    var bullets = document.getElementById("bullets");
    for (var i = 0; i < bullets.childNodes.length; i++) {

        var node = bullets.childNodes.item(i);
        var x = parseInt(node.getAttribute("x"));
        if (node.getAttribute("direction") == "right") x += BULLET_SPEED;
        if (node.getAttribute("direction") == "left") x -= BULLET_SPEED;
        node.setAttribute("x", x);

        // If the bullet is outside either edge of the screen, delete it
        if (x > SCREEN_SIZE.w || x < -BULLET_SIZE.w) {
            bullets.removeChild(node);
            i--;
        }
    }
}

// This is the keydown handling function for the SVG document
function keydown(evt) {
    if (overlayActive) {
        if (evt.key === "Enter" && overlayPrimaryHandler) {
            evt.preventDefault();
            overlayPrimaryHandler();
        }
        return;
    }
    if (!player) return;

    var keyCode = (evt.keyCode)? evt.keyCode : evt.getKeyCode();
    switch (keyCode) {
        case "A".charCodeAt(0):
            player.motion = motionType.LEFT;
            break;

        case "D".charCodeAt(0):
            player.motion = motionType.RIGHT;
            break;
			
        case "W".charCodeAt(0):
            if (player.isOnPlatform()) player.verticalSpeed = JUMP_SPEED;
            break;
		
        case 32: // Space bar
            evt.preventDefault();
            if (canShoot && bulletRemain > 0) shootBullet();
            break;
            
        case "C".charCodeAt(0): 
            cheating = true;
            document.getElementById("cheatBox").style = "fill:black;stroke:green;stroke-width:5";
            break;
            
        case "V".charCodeAt(0): 
            cheating = false;
            document.getElementById("cheatBox").style = "fill:black;stroke:red;stroke-width:5";
			break;
    }
}

// This is the keyup handling function for the SVG document
function keyup(evt) {
    if (overlayActive || !player) return;
    // Get the key code
    var keyCode = (evt.keyCode)? evt.keyCode : evt.getKeyCode();

    switch (keyCode) {
        case "A".charCodeAt(0):
            if (player.motion == motionType.LEFT) player.motion = motionType.NONE;
            break;

        case "D".charCodeAt(0):
            if (player.motion == motionType.RIGHT) player.motion = motionType.NONE;
            break;
    }
}

function restart() {
    window.location.replace("game.html");
}

function setCookie(cname, cvalue, exdays) {
    try {
        localStorage.setItem("candybird_" + cname, String(cvalue));
    } catch (e) {}
    var d = new Date();
    d.setTime(d.getTime() + (exdays * 24 * 60 * 60 * 1000));
    var expires = "expires="+ d.toUTCString();
    document.cookie = cname + "=" + cvalue + ";" + expires + ";path=/";
}

function getCookie(cname) {
    try {
        var v = localStorage.getItem("candybird_" + cname);
        if (v !== null) return v;
    } catch (e) {}
    var name = cname + "=";
    var decodedCookie = decodeURIComponent(document.cookie);
    var ca = decodedCookie.split(';');
    for (var i = 0; i < ca.length; i++) {
        var c = ca[i];
        while (c.charAt(0) == ' ') {
            c = c.substring(1);
        }
        if (c.indexOf(name) == 0) {
            return c.substring(name.length, c.length);
        }
    }
    return "";
}

function updateRank() {
    let rank = getCookie("rank");
    if (rank == "") {
        playerId = playerName + "#" + 1;
        setCookie("rank", playerId, 50);
        setCookie(playerId, score, 50);
        return;
    }
    rank = rank.split(",");
    let i = 0;
    let newRank = [];
    let added = false;
    playerId = playerName + "#" + (rank.length + 1);
    while (i < rank.length) {
        let s = getCookie(rank[i]);
        if (score > parseInt(s) && !added) {
            newRank.push(playerId);
            added = true;
        }
        newRank.push(rank[i]);
        i += 1;
    }
    if (!added) newRank.push(playerId);
    setCookie("rank", newRank, 50);
    setCookie(playerId, score, 50);
}

function showRank() {
    let rank = getCookie("rank");
    if (rank == "") return;
    rank = rank.split(",");
    let i = 0;
    while (i < rank.length) {
        if (i == 5) break;
        let s = getCookie(rank[i]);
        let name = rank[i].split("#")[0];
        let r = document.getElementById("r" + i);
        r.innerHTML = name.padEnd(32, '-') + s;
        if (rank[i] == playerId) r.style = "fill:#0c9fe8";
        i += 1;
    }
}

// Handle end game with in-canvas overlay
function endGame(reason) {
    if (reason == "monster") {
        showOverlay({
            title: "Game Over!",
            message: "You were eaten by a monster.\nScore: " + score,
            primaryText: "Play Again",
            secondaryText: "High Scores",
            onPrimary: () => restart(),
            onSecondary: () => {
                document.getElementById("game").style.display = "none";
                document.getElementById("ranking").style.display = "block";
                showRank();
            }
        });
    }

    if (reason == "time") {
        showOverlay({
            title: "Game Over!",
            message: "Time is up.\nScore: " + score,
            primaryText: "Play Again",
            secondaryText: "High Scores",
            onPrimary: () => restart(),
            onSecondary: () => {
                document.getElementById("game").style.display = "none";
                document.getElementById("ranking").style.display = "block";
                showRank();
            }
        });
    }

    if (reason == "win") {
        var winMsg = currentLevel == 3
            ? "You passed all 3 levels of the game with score " + score + "!"
            : "You passed " + currentLevel + " level" + (currentLevel > 1 ? "s" : "") + " with score " + score + "!";
        showOverlay({
            title: "Congratulations!",
            message: winMsg,
            primaryText: "High Scores",
            onPrimary: () => {
                document.getElementById("game").style.display = "none";
                document.getElementById("ranking").style.display = "block";
                updateRank();
                showRank();
            }
        });
    }
}
