function Portal(x, y, color) {
    let p = document.createElementNS("http://www.w3.org/2000/svg", "use");
    p.setAttribute("x", x - 5);
    p.setAttribute("y", y - 5);
    if (color == "red") p.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", "#redPortal");
    if (color == "blue") p.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", "#bluePortal");
    document.getElementById("gamearea").appendChild(p);
    this.node = p;
    this.position = new Point (x, y);
    this.size = new Size(30, 30);
}

function isNearMonsterPatrol(x, y) {
    return monsters.some(m => {
        if (Math.abs(m.position.y - y) >= 40) return false;
        let left = Math.min(m.leftTarget, m.rightTarget) - 45;
        let right = Math.max(m.leftTarget, m.rightTarget) + 45;
        return x >= left && x <= right;
    });
}

function pickSafePortalPosition(rowMin, rowCount, xMin, xSpan) {
    for (let attempt = 0; attempt < 80; attempt++) {
        let row = rowMin + Math.floor(Math.random() * rowCount);
        let y = row * 80 + 10;
        let x = Math.floor(Math.random() * xSpan) + xMin;
        if (row === 0 && x < 90) continue;
        if (row === 6 && x > 480) continue;
        if (!isNearMonsterPatrol(x, y)) {
            return { x: x, y: y };
        }
    }
    // Fallback avoiding monster initial spawn overlap
    let fallbackRow = rowMin + Math.floor(Math.random() * rowCount);
    return {
        x: Math.floor(Math.random() * xSpan) + xMin,
        y: fallbackRow * 80 + 10
    };
}

function generatePortal() {
    let redPos = pickSafePortalPosition(0, 3, 80, 480);
    redPortal = new Portal(redPos.x, redPos.y, "red");
    let bluePos = pickSafePortalPosition(3, 3, 20, 520);
    bluePortal = new Portal(bluePos.x, bluePos.y, "blue");
}

function portalCoolDown() {
    let x = player.position.x;
    let y = player.position.y;
    let rx = redPortal.position.x;
    let bx = bluePortal.position.x;
    let ry = redPortal.position.y;
    let by = bluePortal.position.y;
    if (Math.abs(x - rx) > 50 && Math.abs(x - bx) > 50) portalCool = true;
    if (Math.abs(y - ry) > 70 && Math.abs(y - by) > 70) portalCool = true;
}
