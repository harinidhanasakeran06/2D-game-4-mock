// G0746: Kinetic Catoptric — Core Game Engine
(() => {
  const LOGIC_W = 1280;
  const LOGIC_H = 720;
  const MAX_BOUNCES = 6;
  const DEG2RAD = Math.PI / 180;
  const RAD2DEG = 180 / Math.PI;

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  // UI elements
  const hud = document.getElementById("hud");
  const footerBar = document.getElementById("footer-bar");
  const hudLevel = document.getElementById("hud-level");
  const hudTimer = document.getElementById("hud-timer");
  const hudReceivers = document.getElementById("hud-receivers");
  const windStateLabel = document.getElementById("wind-state-label");
  const windBarFill = document.getElementById("wind-bar-fill");
  const lullWarningEl = document.getElementById("lull-warning");

  const overlayTitle = document.getElementById("overlay-title");
  const overlayWin = document.getElementById("overlay-win");
  const overlayLose = document.getElementById("overlay-lose");
  const winTitle = document.getElementById("win-title");
  const winStats = document.getElementById("win-stats");
  const loseStats = document.getElementById("lose-stats");
  const btnNextLevel = document.getElementById("btn-next-level");
  const btnMute = document.getElementById("btn-mute");

  const sound = new SoundEngine();

  // Game state
  let mode = "title"; // title | playing | win | lose
  let levelIndex = 0;
  let levelData = null;
  let timeRemaining = 120;
  let elapsed = 0;
  let shakeTime = 0;
  let shakeMag = 0;

  // Input state
  const keys = new Set();
  let isDraggingReflector = false;
  let mouseX = 0;
  let mouseY = 0;
  let hoveredSwitchId = null;

  // Entities
  let reflector = null;
  let mirrors = [];
  let switches = [];
  let receivers = [];
  let obstacles = [];
  let sculptures = [];
  let dustMotes = [];
  let sparks = [];
  let beamSegments = [];
  let receiverHits = new Set();

  // Tutorial progress flags
  let movedReflector = false;
  let usedSwitch = false;

  // Wind & Gust Lull state machine
  let wind = {
    phase: "steady", // steady | warning | lull
    timer: 10,
    duration: 10,
    strength: 0.9,
    targetStrength: 0.9
  };

  // Init atmospheric dust motes
  function initDust() {
    dustMotes = [];
    for (let i = 0; i < 65; i++) {
      dustMotes.push({
        x: Math.random() * LOGIC_W,
        y: Math.random() * LOGIC_H,
        r: 0.8 + Math.random() * 1.9,
        vx: 8 + Math.random() * 18,
        vy: -4 + Math.random() * 10,
        alpha: 0.12 + Math.random() * 0.35
      });
    }
  }

  function randomRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function loadLevel(idx) {
    levelIndex = clamp(idx, 0, LEVELS.length - 1);
    levelData = LEVELS[levelIndex];
    timeRemaining = levelData.timeLimit;
    elapsed = 0;
    shakeTime = 0;
    sparks = [];
    beamSegments = [];
    receiverHits = new Set();
    movedReflector = false;
    usedSwitch = false;
    isDraggingReflector = false;

    reflector = {
      x: levelData.reflector.x,
      y: levelData.reflector.y,
      length: levelData.reflector.length,
      angleDeg: levelData.reflector.initialAngleDeg,
      angVel: 0,
      minAngleDeg: levelData.reflector.minAngleDeg,
      maxAngleDeg: levelData.reflector.maxAngleDeg,
      crankAngle: 0
    };

    mirrors = levelData.mirrors.map((m) => ({
      ...m,
      displayAngleDeg: m.angleDeg,
      targetAngleDeg: m.angleDeg,
      flash: 0
    }));

    switches = levelData.switches.map((s) => ({
      ...s,
      pulse: 0,
      active: false
    }));

    receivers = levelData.receivers.map((r) => ({
      ...r,
      charge: 0,
      locked: false,
      hitNow: false,
      flash: 0
    }));

    obstacles = levelData.obstacles.map((o) => ({
      ...o,
      curX: o.x || 0,
      curY: o.y || 0,
      curAngle: 0
    }));

    sculptures = levelData.sculptures.map((s) => ({
      ...s,
      angle: Math.random() * Math.PI * 2,
      speed: s.baseSpeed * 0.8
    }));

    const wc = levelData.wind;
    const dur = randomRange(wc.steadyMin, wc.steadyMax);
    wind = {
      phase: "steady",
      timer: dur,
      duration: dur,
      strength: 0.9,
      targetStrength: 0.9
    };

    initDust();
    traceSunlight();
    updateHUD();
  }

  function startLevel(idx) {
    sound.resume();
    loadLevel(idx);
    mode = "playing";
    overlayTitle.classList.add("hidden");
    overlayWin.classList.add("hidden");
    overlayLose.classList.add("hidden");
    hud.classList.remove("hidden");
    footerBar.classList.remove("hidden");
  }

  function triggerShake(magnitude, duration) {
    shakeMag = Math.max(shakeMag, magnitude);
    shakeTime = Math.max(shakeTime, duration);
  }

  function activateSwitch(sw) {
    if (mode !== "playing") return;
    sound.resume();
    sound.playSwitch();
    sound.playMirrorRotate();
    sw.pulse = 1.0;
    sw.active = !sw.active;
    usedSwitch = true;
    triggerShake(2.6, 0.14);

    sw.targetMirrorIds.forEach((mid) => {
      const m = mirrors.find((item) => item.id === mid);
      if (m) {
        m.targetAngleDeg += sw.stepDeg;
        m.flash = 1.0;
      }
    });
  }

  // Coordinate mapping from client mouse to logical 1280x720
  function getCanvasCoords(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * LOGIC_W,
      y: ((e.clientY - rect.top) / rect.height) * LOGIC_H
    };
  }

  function findSwitchAt(x, y) {
    for (const sw of switches) {
      const dx = x - sw.x;
      const dy = y - sw.y;
      if (dx * dx + dy * dy <= 42 * 42) return sw;
    }
    return null;
  }

  function findMirrorSwitchAt(x, y) {
    for (const m of mirrors) {
      const dx = x - m.x;
      const dy = y - m.y;
      if (dx * dx + dy * dy <= 46 * 46) {
        const sw = switches.find((s) => s.targetMirrorIds.includes(m.id));
        if (sw) return sw;
      }
    }
    return null;
  }

  // Ray-segment intersection: returns distance t >= 0 and hit point, or null
  function raySegmentIntersect(ox, oy, dx, dy, x1, y1, x2, y2) {
    const v1x = ox - x1;
    const v1y = oy - y1;
    const v2x = x2 - x1;
    const v2y = y2 - y1;
    const v3x = -dy;
    const v3y = dx;

    const dot = v2x * v3x + v2y * v3y;
    if (Math.abs(dot) < 1e-6) return null;

    const t1 = (v2x * v1y - v2y * v1x) / dot;
    const t2 = (v1x * v3x + v1y * v3y) / dot;

    if (t1 >= 1.5 && t2 >= 0 && t2 <= 1) {
      return { t: t1, x: ox + dx * t1, y: oy + dy * t1 };
    }
    return null;
  }

  // Ray-circle intersection for receiver / pendulum bob
  function rayCircleIntersect(ox, oy, dx, dy, cx, cy, r) {
    const fx = ox - cx;
    const fy = oy - cy;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - r * r;
    const disc = b * b - 4 * c;
    if (disc < 0) return null;
    const sqrtD = Math.sqrt(disc);
    const t1 = (-b - sqrtD) / 2;
    const t2 = (-b + sqrtD) / 2;
    const t = t1 >= 1.5 ? t1 : t2 >= 1.5 ? t2 : -1;
    if (t < 0) return null;
    return { t, x: ox + dx * t, y: oy + dy * t };
  }

  // Ray-AABB intersection for sliding shutter obstacle
  function rayRectIntersect(ox, oy, dx, dy, rx, ry, rw, rh) {
    const invX = dx !== 0 ? 1 / dx : 1e9;
    const invY = dy !== 0 ? 1 / dy : 1e9;
    const t1 = (rx - ox) * invX;
    const t2 = (rx + rw - ox) * invX;
    const t3 = (ry - oy) * invY;
    const t4 = (ry + rh - oy) * invY;
    const tmin = Math.max(Math.min(t1, t2), Math.min(t3, t4));
    const tmax = Math.min(Math.max(t1, t2), Math.max(t3, t4));
    if (tmax < 1.5 || tmin > tmax) return null;
    const t = tmin >= 1.5 ? tmin : tmax;
    return { t, x: ox + dx * t, y: oy + dy * t };
  }

  function mirrorEndpoints(cx, cy, length, normalDeg) {
    const nRad = normalDeg * DEG2RAD;
    const tx = -Math.sin(nRad);
    const ty = Math.cos(nRad);
    const half = length * 0.5;
    return {
      x1: cx - tx * half,
      y1: cy - ty * half,
      x2: cx + tx * half,
      y2: cy + ty * half,
      nx: Math.cos(nRad),
      ny: Math.sin(nRad)
    };
  }

  function traceSunlight() {
    beamSegments = [];
    receiverHits = new Set();

    const em = levelData.emitter;
    let ox = em.x;
    let oy = em.y;
    let dx = em.dirX;
    let dy = em.dirY;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;

    // Beam intensity weakens during gust lulls (shutter iris closes slightly)
    const intensity =
      wind.phase === "lull"
        ? 0.34 + 0.12 * Math.sin(elapsed * 22)
        : wind.phase === "warning"
        ? 0.82 + 0.1 * Math.sin(elapsed * 14)
        : 1.0;

    for (let b = 0; b < MAX_BOUNCES; b++) {
      let best = { t: 1800, type: "none", x: ox + dx * 1800, y: oy + dy * 1800 };

      // Check player parabolic reflector
      const rp = mirrorEndpoints(
        reflector.x,
        reflector.y,
        reflector.length,
        reflector.angleDeg
      );
      const rHit = raySegmentIntersect(ox, oy, dx, dy, rp.x1, rp.y1, rp.x2, rp.y2);
      if (rHit && rHit.t < best.t) {
        best = { ...rHit, type: "mirror", nx: rp.nx, ny: rp.ny, id: "player" };
      }

      // Check rotating mirror panels
      for (const m of mirrors) {
        const mp = mirrorEndpoints(m.x, m.y, m.length, m.displayAngleDeg);
        const mHit = raySegmentIntersect(ox, oy, dx, dy, mp.x1, mp.y1, mp.x2, mp.y2);
        if (mHit && mHit.t < best.t) {
          best = { ...mHit, type: "mirror", nx: mp.nx, ny: mp.ny, id: m.id };
        }
      }

      // Check moving mechanical obstacles
      for (const o of obstacles) {
        if (o.type === "pendulum") {
          const pHit = rayCircleIntersect(ox, oy, dx, dy, o.curX, o.curY, o.bobRadius);
          if (pHit && pHit.t < best.t) {
            best = { ...pHit, type: "blocker" };
          }
        } else if (o.type === "shutter") {
          const sHit = rayRectIntersect(
            ox,
            oy,
            dx,
            dy,
            o.curX - o.width / 2,
            o.curY - o.height / 2,
            o.width,
            o.height
          );
          if (sHit && sHit.t < best.t) {
            best = { ...sHit, type: "blocker" };
          }
        }
      }

      // Check solar receivers
      for (const rec of receivers) {
        const cHit = rayCircleIntersect(ox, oy, dx, dy, rec.x, rec.y, rec.radius);
        if (cHit && cHit.t < best.t) {
          best = { ...cHit, type: "receiver", recId: rec.id };
        }
      }

      // Clamp to canvas bounds
      beamSegments.push({
        x1: ox,
        y1: oy,
        x2: best.x,
        y2: best.y,
        intensity
      });

      if (best.type === "mirror") {
        // Reflect ray off surface normal
        let nx = best.nx;
        let ny = best.ny;
        let dot = dx * nx + dy * ny;
        if (dot > 0) {
          nx = -nx;
          ny = -ny;
          dot = -dot;
        }
        dx = dx - 2 * dot * nx;
        dy = dy - 2 * dot * ny;
        ox = best.x + dx * 2;
        oy = best.y + dy * 2;

        // Reflection spark particle
        if (Math.random() < 0.45 && sparks.length < 70) {
          const ang = Math.atan2(dy, dx) + (Math.random() - 0.5) * 1.4;
          const spd = 25 + Math.random() * 55;
          sparks.push({
            x: best.x,
            y: best.y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            life: 0.28 + Math.random() * 0.25,
            maxLife: 0.5
          });
        }
      } else if (best.type === "receiver") {
        receiverHits.add(best.recId);
        break;
      } else {
        break;
      }
    }
  }

  function updateWind(dt) {
    const wc = levelData.wind;
    wind.timer -= dt;

    if (wind.phase === "steady") {
      wind.targetStrength = 0.8 + 0.16 * Math.sin(elapsed * 1.3);
      if (wind.timer <= 0) {
        wind.phase = "warning";
        wind.duration = wc.warningDuration;
        wind.timer = wc.warningDuration;
      }
    } else if (wind.phase === "warning") {
      wind.targetStrength = 0.5 + 0.12 * Math.sin(elapsed * 9);
      if (wind.timer <= 0) {
        wind.phase = "lull";
        const lDur = randomRange(wc.lullMin, wc.lullMax);
        wind.duration = lDur;
        wind.timer = lDur;
        triggerShake(3.2, 0.2);
      }
    } else {
      // Lull phase
      wind.targetStrength = 0.08;
      if (wind.timer <= 0) {
        wind.phase = "steady";
        const sDur = randomRange(wc.steadyMin, wc.steadyMax);
        wind.duration = sDur;
        wind.timer = sDur;
      }
    }

    wind.strength += (wind.targetStrength - wind.strength) * Math.min(1, dt * 2.8);
  }

  function update(dt) {
    elapsed += dt;

    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - dt);
      if (shakeTime === 0) shakeMag = 0;
    }

    // Update ambient dust motes
    for (const d of dustMotes) {
      d.x += (d.vx * (0.3 + wind.strength)) * dt;
      d.y += d.vy * dt;
      if (d.x > LOGIC_W + 10) d.x = -10;
      if (d.y < -10) d.y = LOGIC_H + 10;
      if (d.y > LOGIC_H + 10) d.y = -10;
    }

    // Update reflection sparks
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      if (s.life <= 0) sparks.splice(i, 1);
    }

    if (mode !== "playing") {
      // Keep kinetic sculptures gently turning on title/end screens
      for (const sc of sculptures) {
        sc.angle += sc.baseSpeed * 0.55 * sc.dir * dt;
      }
      return;
    }

    // Stage timer
    timeRemaining -= dt;
    if (timeRemaining <= 0) {
      timeRemaining = 0;
      mode = "lose";
      sound.playLose();
      sound.updateAmbience(0.05, false, true, 0);
      const lockedCount = receivers.filter((r) => r.locked).length;
      loseStats.textContent = `Activated ${lockedCount} of ${receivers.length} solar receivers before the dome went dark.`;
      overlayLose.classList.remove("hidden");
      updateHUD();
      return;
    }

    updateWind(dt);

    // Update kinetic sculptures (wind-powered with inertia)
    for (const sc of sculptures) {
      const targetSpd = sc.baseSpeed * (0.06 + wind.strength * 1.15);
      sc.speed += (targetSpd - sc.speed) * Math.min(1, dt * 1.6);
      sc.angle += sc.speed * sc.dir * dt;
    }

    // Momentum-based crank keyboard control for player reflector
    let input = 0;
    if (keys.has("ArrowLeft") || keys.has("KeyA")) input -= 1;
    if (keys.has("ArrowRight") || keys.has("KeyD")) input += 1;
    if (keys.has("ArrowUp") || keys.has("KeyW")) input -= 0.42;
    if (keys.has("ArrowDown") || keys.has("KeyS")) input += 0.42;

    if (input !== 0 && !isDraggingReflector) {
      // Wind resistance feels slightly heavier during steady gusts
      const accel = 135;
      reflector.angVel += input * accel * dt;
      movedReflector = true;
    }

    // Damping / momentum decay
    reflector.angVel *= Math.pow(0.045, dt);
    if (Math.abs(reflector.angVel) < 0.08) reflector.angVel = 0;

    if (reflector.angVel !== 0) {
      reflector.angleDeg += reflector.angVel * dt;
      reflector.crankAngle += reflector.angVel * 0.14 * dt;
      if (reflector.angleDeg < reflector.minAngleDeg) {
        reflector.angleDeg = reflector.minAngleDeg;
        reflector.angVel = 0;
      } else if (reflector.angleDeg > reflector.maxAngleDeg) {
        reflector.angleDeg = reflector.maxAngleDeg;
        reflector.angVel = 0;
      }
      sound.playCrankTick(reflector.angVel / 65);
    }

    // Smoothly animate 45-degree rotating mirrors
    for (const m of mirrors) {
      const diff = m.targetAngleDeg - m.displayAngleDeg;
      m.displayAngleDeg += diff * Math.min(1, dt * 11);
      if (Math.abs(diff) < 0.05) m.displayAngleDeg = m.targetAngleDeg;
      if (m.flash > 0) m.flash = Math.max(0, m.flash - dt * 3);
    }

    // Switch pulse decay
    for (const sw of switches) {
      if (sw.pulse > 0) sw.pulse = Math.max(0, sw.pulse - dt * 2.5);
    }

    // Moving mechanical horror obstacles
    for (const o of obstacles) {
      if (o.type === "pendulum") {
        const ang =
          Math.sin(elapsed * o.speed + o.phase) * (o.maxAngleDeg * DEG2RAD);
        o.curAngle = ang;
        o.curX = o.pivotX + Math.sin(ang) * o.armLength;
        o.curY = o.pivotY + Math.cos(ang) * o.armLength;
      } else if (o.type === "shutter") {
        o.curX = o.x + Math.sin(elapsed * o.speed + o.phase) * o.amplitudeX;
        o.curY = o.y;
      }
    }

    // Trace sunlight beams
    traceSunlight();

    // Update solar receivers
    let maxCharge = 0;
    let lockedCount = 0;
    for (const rec of receivers) {
      rec.hitNow = receiverHits.has(rec.id);
      if (rec.flash > 0) rec.flash = Math.max(0, rec.flash - dt * 2);

      if (rec.locked) {
        lockedCount++;
        maxCharge = 1;
        continue;
      }

      if (rec.hitNow) {
        // Charging pauses/slows significantly during gust lull
        const rate = wind.phase === "lull" ? 0.25 : 1.0;
        rec.charge = Math.min(1, rec.charge + (dt / rec.chargeTime) * rate);
        if (rec.charge >= 1) {
          rec.locked = true;
          rec.flash = 1.0;
          lockedCount++;
          sound.playReceiverLocked();
          triggerShake(4.2, 0.25);
        }
      } else {
        rec.charge = Math.max(0, rec.charge - dt * 0.45);
      }

      if (rec.charge > maxCharge) maxCharge = rec.charge;
    }

    sound.updateAmbience(
      wind.strength,
      wind.phase === "warning",
      wind.phase === "lull",
      maxCharge
    );

    // Check win condition
    if (lockedCount === receivers.length) {
      mode = "win";
      sound.playWin();
      sound.updateAmbience(0.4, false, false, 0);
      winTitle.textContent = `LEVEL ${levelData.id} COMPLETE`;
      winStats.textContent = `Time Remaining: ${formatTime(timeRemaining)}  •  ${levelData.name}`;
      if (levelIndex < LEVELS.length - 1) {
        btnNextLevel.classList.remove("hidden");
      } else {
        btnNextLevel.classList.add("hidden");
      }
      overlayWin.classList.remove("hidden");
    }

    updateHUD();
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function updateHUD() {
    if (!levelData) return;
    hudLevel.textContent = `${levelData.id} / ${LEVELS.length}`;
    hudTimer.textContent = formatTime(timeRemaining);
    hudTimer.classList.toggle("danger", timeRemaining <= 20 && mode === "playing");

    const lockedCount = receivers.filter((r) => r.locked).length;
    hudReceivers.textContent = `${lockedCount} / ${receivers.length}`;

    windBarFill.style.width = `${Math.round(clamp(wind.strength, 0, 1) * 100)}%`;
    windBarFill.classList.toggle("warning", wind.phase === "warning");
    windBarFill.classList.toggle("lull", wind.phase === "lull");

    if (wind.phase === "steady") {
      windStateLabel.textContent = "WIND: STEADY";
      lullWarningEl.classList.add("hidden");
      lullWarningEl.classList.remove("active-lull");
    } else if (wind.phase === "warning") {
      windStateLabel.textContent = "WIND: DROPPING";
      lullWarningEl.textContent = "LULL INCOMING";
      lullWarningEl.classList.remove("hidden");
      lullWarningEl.classList.remove("active-lull");
    } else {
      windStateLabel.textContent = "WIND: LULL";
      lullWarningEl.textContent = "BEAM WEAK";
      lullWarningEl.classList.remove("hidden");
      lullWarningEl.classList.add("active-lull");
    }
  }

  // Rendering helpers
  function drawObservatoryBg() {
    // Deep cold dome gradient
    const bgGrad = ctx.createRadialGradient(
      LOGIC_W * 0.35,
      60,
      40,
      LOGIC_W * 0.5,
      LOGIC_H * 0.55,
      LOGIC_W * 0.78
    );
    bgGrad.addColorStop(0, "#1c2635");
    bgGrad.addColorStop(0.55, "#0d121a");
    bgGrad.addColorStop(1, "#05070b");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, LOGIC_W, LOGIC_H);

    // Observatory dome arched ribs
    ctx.save();
    ctx.strokeStyle = "rgba(180, 152, 108, 0.08)";
    ctx.lineWidth = 3;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(LOGIC_W / 2 + i * 195, LOGIC_H);
      ctx.quadraticCurveTo(
        LOGIC_W / 2 + i * 145,
        210,
        LOGIC_W / 2 + i * 28,
        0
      );
      ctx.stroke();
    }

    // Horizontal dome catwalks / girders
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(130, 145, 165, 0.07)";
    [160, 340, 520, 645].forEach((y) => {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(LOGIC_W, y);
      ctx.stroke();
    });

    // Cracked floor base
    const floorGrad = ctx.createLinearGradient(0, 635, 0, LOGIC_H);
    floorGrad.addColorStop(0, "#10141b");
    floorGrad.addColorStop(1, "#050609");
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, 635, LOGIC_W, LOGIC_H - 635);
    ctx.strokeStyle = "rgba(212, 166, 90, 0.18)";
    ctx.beginPath();
    ctx.moveTo(0, 635);
    ctx.lineTo(LOGIC_W, 635);
    ctx.stroke();
    ctx.restore();
  }

  function drawSculptures() {
    for (const sc of sculptures) {
      ctx.save();
      ctx.translate(sc.x, sc.y);
      ctx.rotate(sc.angle);

      // Outer brass ring
      ctx.strokeStyle = "rgba(176, 138, 76, 0.22)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, sc.radius, 0, Math.PI * 2);
      ctx.stroke();

      // Kinetic wind vanes
      for (let i = 0; i < sc.blades; i++) {
        const a = (i / sc.blades) * Math.PI * 2;
        ctx.save();
        ctx.rotate(a);
        ctx.fillStyle = "rgba(110, 92, 66, 0.2)";
        ctx.strokeStyle = "rgba(198, 162, 102, 0.24)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(sc.radius * 0.92, -10);
        ctx.lineTo(sc.radius, 6);
        ctx.lineTo(sc.radius * 0.35, 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Center hub
      ctx.fillStyle = "#181d26";
      ctx.strokeStyle = "rgba(212, 166, 90, 0.3)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawSconces() {
    if (!levelData.sconces) return;
    for (const sc of levelData.sconces) {
      const flicker =
        wind.phase === "lull"
          ? 0.45 + 0.3 * Math.sin(elapsed * 19 + sc.x)
          : 0.8 + 0.14 * Math.sin(elapsed * 7 + sc.y);
      const grad = ctx.createRadialGradient(sc.x, sc.y, 4, sc.x, sc.y, 125);
      grad.addColorStop(0, `rgba(245, 174, 72, ${0.24 * flicker})`);
      grad.addColorStop(1, "rgba(245, 174, 72, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sc.x, sc.y, 125, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = wind.phase === "lull" ? "#d6604d" : "#f5b642";
      ctx.beginPath();
      ctx.arc(sc.x, sc.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawEmitter() {
    const em = levelData.emitter;
    // Skylight shaft glow
    const shaftGrad = ctx.createLinearGradient(em.x, 0, em.x, em.y + 80);
    shaftGrad.addColorStop(0, "rgba(255, 244, 200, 0.45)");
    shaftGrad.addColorStop(1, "rgba(255, 224, 150, 0)");
    ctx.fillStyle = shaftGrad;
    ctx.beginPath();
    ctx.moveTo(em.x - 42, 0);
    ctx.lineTo(em.x + 42, 0);
    ctx.lineTo(em.x + 28, em.y + 80);
    ctx.lineTo(em.x - 28, em.y + 80);
    ctx.closePath();
    ctx.fill();

    // Brass skylight aperture frame
    ctx.fillStyle = "#262b35";
    ctx.strokeStyle = "#d4a65a";
    ctx.lineWidth = 2.5;
    ctx.fillRect(em.x - 36, em.y - 16, 72, 18);
    ctx.strokeRect(em.x - 36, em.y - 16, 72, 18);

    // Core light lens
    ctx.fillStyle = wind.phase === "lull" ? "#b88948" : "#fff5cf";
    ctx.fillRect(em.x - 22, em.y - 4, 44, 7);
  }

  function drawBeams() {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";

    for (const seg of beamSegments) {
      const a = seg.intensity;
      // Wide outer atmospheric glow
      ctx.strokeStyle = `rgba(255, 214, 128, ${0.14 * a})`;
      ctx.lineWidth = 26;
      ctx.beginPath();
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
      ctx.stroke();

      // Mid golden beam
      ctx.strokeStyle = `rgba(255, 232, 168, ${0.38 * a})`;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
      ctx.stroke();

      // Hot focused core
      ctx.strokeStyle = `rgba(255, 250, 224, ${0.95 * a})`;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
      ctx.stroke();
    }

    // Sparks
    for (const s of sparks) {
      const ratio = s.life / s.maxLife;
      ctx.fillStyle = `rgba(255, 230, 150, ${ratio * 0.9})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 1.5 + ratio * 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawReflector() {
    const r = reflector;
    // Pedestal stand
    ctx.fillStyle = "#171c26";
    ctx.strokeStyle = "#8a6d3f";
    ctx.lineWidth = 2;
    ctx.fillRect(r.x - 16, r.y, 32, 635 - r.y);
    ctx.strokeRect(r.x - 16, r.y, 32, 635 - r.y);

    // Pedestal base
    ctx.fillStyle = "#222836";
    ctx.fillRect(r.x - 42, 616, 84, 19);
    ctx.strokeRect(r.x - 42, 616, 84, 19);

    // Momentum crank wheel
    ctx.save();
    ctx.translate(r.x, r.y + 42);
    ctx.rotate(r.crankAngle);
    ctx.strokeStyle = "#d4a65a";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-18, 0);
    ctx.lineTo(18, 0);
    ctx.moveTo(0, -18);
    ctx.lineTo(0, 18);
    ctx.stroke();
    ctx.fillStyle = "#f5b642";
    ctx.beginPath();
    ctx.arc(18, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Parabolic dish arc oriented with normal = angleDeg
    const nRad = r.angleDeg * DEG2RAD;
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.rotate(nRad);

    // Brass backing
    ctx.strokeStyle = isDraggingReflector ? "#f5c768" : "#9c7a44";
    ctx.lineWidth = 10;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(-28, 0, r.length * 0.52, -0.82, 0.82);
    ctx.stroke();

    // Reflective silvered inner face
    ctx.strokeStyle = "#e8f3ff";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, -r.length * 0.5);
    ctx.lineTo(0, r.length * 0.5);
    ctx.stroke();

    // Normal aim indicator tick
    ctx.strokeStyle = "rgba(245, 182, 66, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(4, 0);
    ctx.lineTo(36, 0);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Pivot bolt
    ctx.fillStyle = "#d4a65a";
    ctx.beginPath();
    ctx.arc(r.x, r.y, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawMirrors() {
    for (const m of mirrors) {
      // Faint mount arm
      ctx.fillStyle = "#161b24";
      ctx.strokeStyle = "rgba(180, 148, 92, 0.3)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const nRad = m.displayAngleDeg * DEG2RAD;
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(nRad);

      // Backing plate
      ctx.fillStyle = m.flash > 0 ? "#f5d388" : "#4b5568";
      ctx.fillRect(-10, -m.length * 0.5, 10, m.length);

      // Reflective mirror surface
      ctx.strokeStyle = m.flash > 0 ? "#fff6d1" : "#cfe9ff";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, -m.length * 0.5);
      ctx.lineTo(0, m.length * 0.5);
      ctx.stroke();

      // Tiny outward normal pointer
      ctx.strokeStyle = "rgba(212, 166, 90, 0.65)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(2, 0);
      ctx.lineTo(14, 0);
      ctx.stroke();
      ctx.restore();

      // Center rivet & label
      ctx.fillStyle = "#d4a65a";
      ctx.beginPath();
      ctx.arc(m.x, m.y, 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = "bold 11px Consolas, monospace";
      ctx.fillStyle = "rgba(230, 223, 209, 0.72)";
      ctx.textAlign = "center";
      ctx.fillText(m.label, m.x, m.y + m.length * 0.5 + 18);
    }
  }

  function drawSwitches() {
    for (const sw of switches) {
      // Cable linking switch to its mirror(s)
      ctx.save();
      ctx.strokeStyle =
        sw.pulse > 0 ? "rgba(245, 182, 66, 0.8)" : "rgba(212, 166, 90, 0.25)";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      for (const mid of sw.targetMirrorIds) {
        const m = mirrors.find((item) => item.id === mid);
        if (!m) continue;
        ctx.beginPath();
        ctx.moveTo(sw.x, sw.y);
        ctx.lineTo(m.x, m.y);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();

      const isHover = hoveredSwitchId === sw.id;
      ctx.save();
      ctx.translate(sw.x, sw.y);

      // Base ring
      ctx.fillStyle = isHover ? "#293242" : "#161b24";
      ctx.strokeStyle =
        sw.pulse > 0 || isHover ? "#f5b642" : "rgba(212, 166, 90, 0.6)";
      ctx.lineWidth = isHover ? 3 : 2;
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Rotate icon arrows
      ctx.strokeStyle = "#f3ead6";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 12, -Math.PI * 0.75, Math.PI * 0.45);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(2, 12);
      ctx.lineTo(9, 10);
      ctx.lineTo(5, 3);
      ctx.stroke();

      // Label & key hint
      ctx.font = "bold 11px Consolas, monospace";
      ctx.fillStyle = "#d4a65a";
      ctx.textAlign = "center";
      ctx.fillText(`${sw.label} [${sw.keyHint}]`, 0, 42);
      ctx.restore();
    }
  }

  function drawReceivers() {
    for (const rec of receivers) {
      const r = rec.radius;
      const pct = rec.charge;

      // Glow when charging or locked
      if (pct > 0 || rec.locked) {
        const gRadius = r * (rec.locked ? 3.2 : 1.8 + pct * 1.2);
        const grad = ctx.createRadialGradient(rec.x, rec.y, 4, rec.x, rec.y, gRadius);
        const col = rec.locked ? "120, 224, 164" : "245, 198, 90";
        grad.addColorStop(0, `rgba(${col}, ${rec.locked ? 0.48 : 0.35 * pct})`);
        grad.addColorStop(1, `rgba(${col}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(rec.x, rec.y, gRadius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Housing
      ctx.fillStyle = rec.locked ? "#163024" : "#161b24";
      ctx.strokeStyle = rec.locked
        ? "#78e0a4"
        : rec.hitNow
        ? "#f5c768"
        : "rgba(212, 166, 90, 0.55)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(rec.x, rec.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Charge arc
      if (pct > 0 && !rec.locked) {
        ctx.strokeStyle = "#f5b642";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(rec.x, rec.y, r + 7, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
        ctx.stroke();
      } else if (rec.locked) {
        ctx.strokeStyle = "#78e0a4";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(rec.x, rec.y, r + 7, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Inner crystal core
      ctx.fillStyle = rec.locked
        ? "#a6ffd0"
        : rec.hitNow
        ? "#fff1be"
        : "#2a3140";
      ctx.beginPath();
      ctx.arc(rec.x, rec.y, 11, 0, Math.PI * 2);
      ctx.fill();

      // Label
      ctx.font = "bold 12px Consolas, monospace";
      ctx.fillStyle = rec.locked ? "#78e0a4" : "#e6dfd1";
      ctx.textAlign = "center";
      ctx.fillText(rec.locked ? `${rec.label} LOCKED` : rec.label, rec.x, rec.y - r - 14);
    }
  }

  function drawObstacles() {
    for (const o of obstacles) {
      if (o.type === "pendulum") {
        // Pivot bracket
        ctx.fillStyle = "#2b2f38";
        ctx.strokeStyle = "#8f6f3e";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(o.pivotX, o.pivotY, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Arm
        ctx.strokeStyle = "#5c6473";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(o.pivotX, o.pivotY);
        ctx.lineTo(o.curX, o.curY);
        ctx.stroke();

        // Heavy iron bob
        ctx.fillStyle = "#22262e";
        ctx.strokeStyle = "#b0483c";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(o.curX, o.curY, o.bobRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#e05246";
        ctx.beginPath();
        ctx.arc(o.curX, o.curY, 5, 0, Math.PI * 2);
        ctx.fill();
      } else if (o.type === "shutter") {
        // Track rail
        ctx.strokeStyle = "rgba(180, 120, 110, 0.25)";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(o.x - o.amplitudeX - o.width / 2, o.y);
        ctx.lineTo(o.x + o.amplitudeX + o.width / 2, o.y);
        ctx.stroke();

        // Shutter slab
        ctx.fillStyle = "#23262e";
        ctx.strokeStyle = "#b0483c";
        ctx.lineWidth = 2.5;
        ctx.fillRect(
          o.curX - o.width / 2,
          o.curY - o.height / 2,
          o.width,
          o.height
        );
        ctx.strokeRect(
          o.curX - o.width / 2,
          o.curY - o.height / 2,
          o.width,
          o.height
        );
      }
    }
  }

  function drawDust() {
    for (const d of dustMotes) {
      ctx.fillStyle = `rgba(245, 232, 198, ${d.alpha})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawTutorialHints() {
    if (!levelData.tutorialHints || mode !== "playing") return;
    ctx.save();
    ctx.font = "bold 11.5px Consolas, monospace";
    ctx.textAlign = "center";
    for (const h of levelData.tutorialHints) {
      if (h.condition === "reflector_moved" && movedReflector) continue;
      if (h.condition === "switch_used" && usedSwitch) continue;
      if (h.condition === "receiver_charged" && receivers.some((r) => r.locked))
        continue;

      const pulse = 0.65 + 0.35 * Math.sin(elapsed * 4.5);
      const w = ctx.measureText(h.text).width + 20;
      ctx.fillStyle = `rgba(10, 14, 22, ${0.8 * pulse})`;
      ctx.strokeStyle = `rgba(212, 166, 90, ${0.65 * pulse})`;
      ctx.lineWidth = 1.5;
      ctx.fillRect(h.x - w / 2, h.y - 12, w, 22);
      ctx.strokeRect(h.x - w / 2, h.y - 12, w, 22);
      ctx.fillStyle = `rgba(245, 214, 138, ${0.95 * pulse})`;
      ctx.fillText(h.text, h.x, h.y + 3);
    }
    ctx.restore();
  }

  function drawAtmosphere() {
    // Deep horror vignette, intensifying during gust lulls
    const extraDark = wind.phase === "lull" ? 0.24 : wind.phase === "warning" ? 0.08 : 0;
    const vig = ctx.createRadialGradient(
      LOGIC_W * 0.5,
      LOGIC_H * 0.45,
      LOGIC_W * 0.22,
      LOGIC_W * 0.5,
      LOGIC_H * 0.5,
      LOGIC_W * 0.66
    );
    vig.addColorStop(0, "rgba(0, 0, 0, 0)");
    vig.addColorStop(1, `rgba(2, 3, 6, ${0.68 + extraDark})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, LOGIC_W, LOGIC_H);

    // Warning edge pulse before gust lull
    if (wind.phase === "warning" && mode === "playing") {
      const a = 0.08 + 0.09 * Math.sin(elapsed * 10);
      ctx.strokeStyle = `rgba(245, 182, 66, ${a})`;
      ctx.lineWidth = 14;
      ctx.strokeRect(7, 7, LOGIC_W - 14, LOGIC_H - 14);
    } else if (wind.phase === "lull" && mode === "playing") {
      const a = 0.1 + 0.08 * Math.sin(elapsed * 6);
      ctx.strokeStyle = `rgba(224, 82, 70, ${a})`;
      ctx.lineWidth = 14;
      ctx.strokeRect(7, 7, LOGIC_W - 14, LOGIC_H - 14);
    }
  }

  function render() {
    ctx.save();
    if (shakeTime > 0) {
      const sx = (Math.random() - 0.5) * shakeMag * 2;
      const sy = (Math.random() - 0.5) * shakeMag * 2;
      ctx.translate(sx, sy);
    }

    drawObservatoryBg();
    drawSculptures();
    drawSconces();
    drawEmitter();
    drawBeams();
    drawObstacles();
    drawSwitches();
    drawMirrors();
    drawReflector();
    drawReceivers();
    drawDust();
    drawTutorialHints();
    drawAtmosphere();
    ctx.restore();
  }

  // Event listeners
  window.addEventListener("keydown", (e) => {
    if (
      ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(
        e.code
      )
    ) {
      e.preventDefault();
    }
    keys.add(e.code);

    if (e.code === "KeyM") {
      sound.setMuted(!sound.muted);
      btnMute.textContent = sound.muted ? "SFX: OFF" : "SFX: ON";
    } else if (e.code === "KeyR" && mode !== "title") {
      startLevel(levelIndex);
    } else if (mode === "playing") {
      if (e.code === "KeyE" || e.code === "Space") {
        if (switches.length > 0) activateSwitch(switches[0]);
      } else if (e.code === "Digit1" && switches[0]) {
        activateSwitch(switches[0]);
      } else if (e.code === "Digit2" && switches[1]) {
        activateSwitch(switches[1]);
      } else if (e.code === "Digit3" && switches[2]) {
        activateSwitch(switches[2]);
      }
    }
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
  });

  canvas.addEventListener("mousedown", (e) => {
    if (mode !== "playing") return;
    sound.resume();
    const pos = getCanvasCoords(e);
    mouseX = pos.x;
    mouseY = pos.y;

    const sw = findSwitchAt(pos.x, pos.y) || findMirrorSwitchAt(pos.x, pos.y);
    if (sw) {
      activateSwitch(sw);
      return;
    }

    // Begin dragging player reflector to align directly with mouse
    isDraggingReflector = true;
    movedReflector = true;
    reflector.angVel = 0;
    aimReflectorAt(pos.x, pos.y);
  });

  window.addEventListener("mousemove", (e) => {
    const pos = getCanvasCoords(e);
    mouseX = pos.x;
    mouseY = pos.y;

    const sw =
      mode === "playing"
        ? findSwitchAt(pos.x, pos.y) || findMirrorSwitchAt(pos.x, pos.y)
        : null;
    hoveredSwitchId = sw ? sw.id : null;
    canvas.style.cursor = sw
      ? "pointer"
      : isDraggingReflector
      ? "grabbing"
      : "crosshair";

    if (isDraggingReflector && mode === "playing") {
      aimReflectorAt(pos.x, pos.y);
    }
  });

  window.addEventListener("mouseup", () => {
    isDraggingReflector = false;
  });

  function aimReflectorAt(tx, ty) {
    const dx = tx - reflector.x;
    const dy = ty - reflector.y;
    if (Math.hypot(dx, dy) < 12) return;
    let deg = Math.atan2(dy, dx) * RAD2DEG;
    deg = clamp(deg, reflector.minAngleDeg, reflector.maxAngleDeg);
    const delta = deg - reflector.angleDeg;
    reflector.angleDeg = deg;
    reflector.crankAngle += delta * 0.14;
    if (Math.abs(delta) > 0.35) sound.playCrankTick(delta * 0.4);
  }

  // UI Buttons
  document.getElementById("btn-start-l1").addEventListener("click", () => startLevel(0));
  document.getElementById("btn-start-l2").addEventListener("click", () => startLevel(1));
  document.getElementById("btn-restart").addEventListener("click", () => startLevel(levelIndex));
  document.getElementById("btn-win-restart").addEventListener("click", () => startLevel(levelIndex));
  document.getElementById("btn-win-menu").addEventListener("click", () => {
    mode = "title";
    overlayWin.classList.add("hidden");
    hud.classList.add("hidden");
    footerBar.classList.add("hidden");
    overlayTitle.classList.remove("hidden");
  });
  document.getElementById("btn-lose-restart").addEventListener("click", () => startLevel(levelIndex));
  btnNextLevel.addEventListener("click", () => startLevel(levelIndex + 1));
  document.getElementById("btn-lose-menu").addEventListener("click", () => {
    mode = "title";
    overlayLose.classList.add("hidden");
    hud.classList.add("hidden");
    footerBar.classList.add("hidden");
    overlayTitle.classList.remove("hidden");
  });
  btnMute.addEventListener("click", () => {
    sound.resume();
    sound.setMuted(!sound.muted);
    btnMute.textContent = sound.muted ? "SFX: OFF" : "SFX: ON";
  });

  // Main loop
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  loadLevel(0);
  requestAnimationFrame(loop);
})();
