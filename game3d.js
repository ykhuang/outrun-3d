/* game3d.js — Out Run 3D: chase camera, driving physics, 3D crash sequence, HUD */
(function () {
  'use strict';

  const W = 1280, H = 720;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const stage = document.getElementById('stage');
  const hud = document.getElementById('hudCanvas');
  hud.width = Math.round(W * dpr);
  hud.height = Math.round(H * dpr);
  const ctx = hud.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(dpr);
  renderer.setSize(W, H, false);
  renderer.shadowMap.enabled = true;
  document.getElementById('webgl').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, W / H, 0.2, 650);

  const sky = Sky3D.createSky(scene);
  const world = World3D.createWorld(scene);
  const car = Models3D.createPlayerCar();
  scene.add(car);

  const SEG = World3D.SEG_LEN, ROADW = World3D.ROAD_HALF_W;
  const PHASES = ['DUSK', 'NIGHT', 'DAWN', 'DAY'];
  const TOP = [44.5, 81.4];                                  // LOW / HIGH gear, m/s
  const MASS = { player: 1.4, moto: 0.35, sedan: 1.5, truck: 6.5 };
  const RESTITUTION = { player: 0.42, moto: 0.56, sedan: 0.40, truck: 0.18 };
  const MAX_SHIELDS = 2;
  const wheels = car.userData.wheels, tails = car.userData.tailLights, hl = car.userData.headlights, shield = car.userData.shield;
  const tailMat = tails[0].material.clone();                 // keep brake glow private to the player
  tails.forEach((t) => { t.material = tailMat; });

  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const keys = {};
  let px = 0, pz = 0, py = 0, vy = 0, v = 0, gear = 1, dayPhase = 0, clock = 0, elapsed = 0, score = 0;
  let airTime = 0, airBonus = 0, maxAirY = 0, rampCooldown = 0;
  let shields = 0, invulnT = 0, shieldFlash = 0, bounceX = 0, noticeText = '', noticeT = 0;
  let crashT = -1, crashV = 0, flash = 0, boom = false, shake = 0;
  let playerBody = null, hitBodies = [], parts = [], balls = [], ring = null;

  /* ---------- crash FX ---------- */
  const fx = new THREE.Group();
  scene.add(fx);
  const cubeGeo = new THREE.BoxGeometry(0.34, 0.34, 0.34);
  const ballGeo = new THREE.SphereGeometry(1, 14, 10);
  const ringGeo = new THREE.RingGeometry(1, 1.3, 48);
  const MAT = {
    fire: new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 1 }),
    smoke: new THREE.MeshBasicMaterial({ color: 0x3d4147, transparent: true, opacity: 0.7 }),
    shield: new THREE.MeshBasicMaterial({ color: 0x5be7ff, transparent: true, opacity: 0.95 }),
    gold: new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.95 }),
    ball: new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0.85 }),
    ring: new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.45,
      side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
  };

  function addPart(mat, vx, vy, vz, life, grav, origin) {
    const m = new THREE.Mesh(cubeGeo, mat.clone());
    const o = origin || car.position;
    m.position.set(o.x, o.y + 0.4, o.z);
    fx.add(m);
    parts.push({ m: m, vx: vx, vy: vy, vz: vz, life: 0, max: life, grav: grav,
      base: mat.opacity, spin: rnd(2, 7) });
  }

  function launchTargetBody(target, impact, hitShare, off, sideDir, relV) {
    if (!target) return null;
    const tType = target.type || 'sedan';
    const absOff = Math.abs(off);
    target.crashed = true;
    const b = {
      target: target,
      mesh: target.mesh,
      life: 0,
      vx: -sideDir * (1.5 + 7.8 * absOff) * hitShare * impact,
      vy: (0.9 + 9.2 * hitShare * impact),
      vz: -(target.speed * 0.28 + relV * 0.85 * hitShare),
      rx: -(1.1 + 7.8 * hitShare * impact) * (1 - 0.32 * absOff),
      ry: -sideDir * (0.9 + 5.0 * absOff) * hitShare * impact,
      rz: sideDir * (1.4 + 6.8 * absOff) * hitShare * impact,
      rest: RESTITUTION[tType] || 0.38,
      floorY: tType === 'truck' ? 0.85 : tType === 'moto' ? 0.32 : 0.45
    };
    hitBodies.push(b);
    return b;
  }

  function handleShieldImpact(target) {
    const tType = target ? target.type : 'sedan';
    const mP = MASS.player;
    const mT = MASS[tType] || MASS.sedan;
    const relV = Math.max(10, v - (target ? target.speed : 0));
    const impact = clamp(relV / 42, 0.45, 1.85);
    const hitShare = mP / (mP + mT);
    const rawOff = target ? (px - target.offset) / ((target.halfWidth || 0.3) + 0.34) : 0;
    const off = clamp(rawOff, -1, 1);
    const sideDir = off === 0 ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(off);

    shields = Math.max(0, shields - 1);
    invulnT = 1.05;
    shieldFlash = 1.2;
    shake = 0.28;
    // Deflect player sideways and reduce speed slightly so they bounce clear and keep driving
    bounceX = sideDir * (1.55 + 0.85 * (1 - hitShare));
    v = Math.max(14, v * (0.62 + 0.22 * hitShare));
    noticeText = shields > 0 ? 'SHIELD ABSORBED! (1 LEFT)' : 'SHIELD DEPLETED!';
    noticeT = 1.5;

    const hb = launchTargetBody(target, impact * 1.1, Math.min(0.92, hitShare * 1.25), off, sideDir, relV);
    for (let i = 0; i < 20; i++) {
      addPart(i % 3 === 0 ? MAT.gold : MAT.shield, rnd(-4.5, 4.5), rnd(1.5, 5.2), rnd(-3.5, 2.5), rnd(0.45, 0.95), 8, car.position);
    }
    if (hb) {
      for (let i = 0; i < 10; i++) {
        addPart(MAT.fire, rnd(-2.5, 2.5), rnd(1.2, 3.5), rnd(-2.5, 1), rnd(0.6, 1.3), -2, hb.mesh.position);
      }
    }
  }

  function startCrash(target) {
    crashT = 0; boom = false; flash = 0; crashV = v;
    const tType = target ? target.type : 'sedan';
    const mP = MASS.player;
    const mT = MASS[tType] || MASS.sedan;
    const relV = Math.max(10, v - (target ? target.speed : 0));
    const impact = clamp(relV / 42, 0.4, 1.85);
    // Impulse split by mass: light target flies far, heavy truck transfers more impulse back to player
    const hitShare = mP / (mP + mT);
    const playerShare = 1 - hitShare;

    // Impact angle from lateral offset: px < target.offset means player clipped target's left rear
    const rawOff = target ? (px - target.offset) / ((target.halfWidth || 0.3) + 0.34) : 0;
    const off = clamp(rawOff, -1, 1);
    const absOff = Math.abs(off);
    const sideDir = off === 0 ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(off);

    // Player car tumbles FORWARD (-Z travel, negative X rotation = nose down, tail pitching forward over hood)
    playerBody = {
      mesh: car,
      vx: sideDir * (1.2 + 5.2 * absOff) * impact * (0.65 + 0.5 * playerShare),
      vy: (3.8 + 4.8 * impact * (0.55 + 0.65 * playerShare)),
      vz: -Math.max(7, v * 0.44 * (0.45 + 0.6 * hitShare)),
      rx: -(3.6 + 5.2 * impact * (0.55 + 0.6 * playerShare)) * (1 - 0.32 * absOff),
      ry: sideDir * (0.8 + 3.6 * absOff) * impact,
      rz: -sideDir * (1.2 + 4.8 * absOff) * impact,
      rest: RESTITUTION.player,
      floorY: 0.42
    };

    const hb = launchTargetBody(target, impact, hitShare, off, sideDir, relV);

    for (let i = 0; i < 26; i++) {
      const smoke = Math.random() < 0.45;
      addPart(smoke ? MAT.smoke : MAT.fire, rnd(-2.5, 2.5), rnd(1.5, 4.2), rnd(-3, 1.5), rnd(1.2, 2.4), smoke ? -2 : -3, car.position);
    }
    if (hb) {
      for (let i = 0; i < 14; i++) {
        addPart(i % 2 === 0 ? MAT.fire : MAT.smoke, rnd(-2.5, 2.5), rnd(1.2, 3.8), rnd(-3, 1), rnd(1.0, 2.0), -2.5, hb.mesh.position);
      }
    }
  }

  function stepRigidBody(b, dt) {
    if (!b) return;
    b.vy -= 21 * dt;
    b.mesh.position.x += b.vx * dt;
    b.mesh.position.y += b.vy * dt;
    b.mesh.position.z += b.vz * dt;
    b.mesh.rotation.x += b.rx * dt;
    b.mesh.rotation.y += b.ry * dt;
    b.mesh.rotation.z += b.rz * dt;
    if (b.mesh.position.y < b.floorY) {
      b.mesh.position.y = b.floorY;
      if (b.vy < -1.2) {
        b.vy = -b.vy * b.rest;
        b.vx *= 0.72; b.vz *= 0.72;
        b.rx *= 0.78; b.ry *= 0.78; b.rz *= 0.78;
      } else {
        b.vy = 0;
        const groundDrag = Math.max(0, 1 - 3.2 * dt);
        b.vx *= groundDrag; b.vz *= groundDrag;
        b.rx *= groundDrag; b.ry *= groundDrag; b.rz *= groundDrag;
      }
    } else {
      const airDrag = Math.max(0, 1 - 0.35 * dt);
      b.vx *= airDrag; b.vz *= airDrag;
      b.rx *= airDrag; b.ry *= airDrag; b.rz *= airDrag;
    }
  }

  function boomFX() {
    boom = true; flash = 1;
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(ballGeo, MAT.ball.clone());
      m.position.set(car.position.x + rnd(-1.2, 1.2), car.position.y + rnd(0.8, 1.8), car.position.z + rnd(-1.5, 1.5));
      m.scale.setScalar(rnd(0.4, 0.8));
      fx.add(m);
      balls.push({ m: m, life: 0, max: rnd(1.2, 2.2), grow: rnd(1.2, 2.4) });
    }
    ring = new THREE.Mesh(ringGeo, MAT.ring.clone());
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(car.position.x, 0.15, car.position.z);
    fx.add(ring);
    for (let i = 0; i < 36; i++) {
      const a = Math.random() * Math.PI * 2, s = rnd(4, 11);
      addPart(MAT.fire, Math.cos(a) * s, rnd(3, 9), Math.sin(a) * s, rnd(1.6, 3), 14);
    }
  }

  function updateFX(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life += dt;
      if (p.life > p.max) { fx.remove(p.m); parts.splice(i, 1); continue; }
      p.vy -= p.grav * dt;
      p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt;
      p.m.position.z += (p.vz + v) * dt;                 // road keeps scrolling under the wreck
      if (p.grav > 0 && p.m.position.y < 0.2) { p.m.position.y = 0.2; p.vy = -p.vy * 0.3; p.vx *= 0.6; p.vz *= 0.6; }
      p.m.rotation.x += p.spin * dt; p.m.rotation.y += p.spin * dt * 0.7; p.m.rotation.z += p.spin * dt * 0.4;
      const k = p.life / p.max;
      p.m.scale.setScalar(1 + k * 1.5);
      p.m.material.opacity = p.base * (1 - k);
    }
    for (const b of balls) {
      b.life += dt;
      b.m.scale.setScalar(b.grow * (0.4 + b.life));
      b.m.material.opacity = Math.max(0, 0.85 - b.life / b.max);
    }
    if (ring) {
      const k = Math.min(1, (crashT - 1.35) / 1.6);
      ring.scale.setScalar(1 + k * 14);
      ring.material.opacity = 0.45 * (1 - k);
    }
    flash = Math.max(0, flash - dt * 1.4);
  }

  /* ---------- driving ---------- */
  function drive(dt) {
    const road = World3D.getRoadInfo(world, pz);
    const gas = keys['w'] || keys['arrowup'];
    const brake = keys['s'] || keys['arrowdown'];
    const steer = (keys['a'] || keys['arrowleft'] ? -1 : 0) + (keys['d'] || keys['arrowright'] ? 1 : 0);
    const airborne = py > 0.02 || vy > 0;
    const top = TOP[gear], sand = !airborne && Math.abs(px) > 1;   // px normalized: ±1 = road edges

    if (!airborne) {
      if (gas) v += (gear ? 13 : 8) * dt; else v -= 2.5 * dt;
      if (brake) v -= 22 * dt;
      if (sand) v -= 11 * dt;                                // sand drags the car hard
      v = Math.max(0, Math.min(v, sand ? Math.min(top, 16) : top));
    } else {
      v = Math.max(0, v - 1.2 * dt);                         // minimal air drag while flying
    }

    // centrifugal drift throws the car wide on curves (+ lateral shield bounce decay)
    const steerScale = airborne ? 0.35 : 1.0;
    px += (steer * (0.5 + v / top) * 1.4 * steerScale + bounceX) * dt - road.curve * v * (airborne ? 0.05 : 0.14) * dt;
    bounceX *= Math.max(0, 1 - 6.5 * dt);
    px = Math.max(-2.0, Math.min(2.0, px));
    pz += v * dt;
    score += v * dt * 12;

    // launch ramp detection (launches upward proportional to speed)
    if (!airborne && rampCooldown <= 0 && v > 8) {
      for (const rm of world.ramps) {
        if (Math.abs(rm.z - pz) < 3.6 && Math.abs(px - rm.offset) < 0.44) {
          vy = clamp(v * 0.25, 5.5, 18.5);
          py = 0.25;
          airTime = 0;
          maxAirY = 0.25;
          airBonus = Math.round(180 + v * 4);
          score += airBonus;
          rampCooldown = 0.9;
          noticeText = 'LAUNCH! +' + airBonus;
          noticeT = 1.2;
          for (let i = 0; i < 12; i++) {
            addPart(MAT.gold, rnd(-3, 3), rnd(1.0, 3.8), rnd(1, 4), rnd(0.35, 0.7), 6, car.position);
          }
          break;
        }
      }
    }

    // vertical jump gravity, air score accumulation & landing
    if (py > 0 || vy > 0) {
      vy -= 22 * dt;
      py += vy * dt;
      airTime += dt;
      if (py > maxAirY) maxAirY = py;
      const airPts = (240 + v * 6.5) * dt;
      score += airPts;
      airBonus += airPts;
      if (py <= 0) {
        py = 0; vy = 0;
        const totalJump = Math.round(airBonus);
        shake = Math.max(shake, Math.min(0.18, maxAirY * 0.032));
        noticeText = 'JUMP BONUS +' + totalJump + '!';
        noticeT = 1.4;
        airTime = 0; airBonus = 0; maxAirY = 0;
      }
    }

    // hammer pickup collection (stacks shield up to MAX_SHIELDS = 2)
    for (const p of world.pickups) {
      if (!p.collected && Math.abs(p.z - pz) < 3.4 && Math.abs(px - p.offset) < 0.40) {
        p.collected = true;
        p.mesh.visible = false;
        score += 500;
        if (shields < MAX_SHIELDS) {
          shields++;
          noticeText = 'SHIELD +' + shields + ' / ' + MAX_SHIELDS;
        } else {
          noticeText = 'SHIELD MAX! +500';
        }
        noticeT = 1.4;
        shieldFlash = 0.9;
        for (let i = 0; i < 16; i++) {
          addPart(i % 2 === 0 ? MAT.gold : MAT.shield, rnd(-3.2, 3.2), rnd(1.2, 4.5), rnd(-2, 2), rnd(0.45, 0.9), 7, car.position);
        }
      }
    }

    for (const t of world.traffic) {
      if (t.crashed) continue;
      // Clear traffic overhead when flying high enough off a ramp
      const clearH = t.type === 'truck' ? 2.75 : t.type === 'moto' ? 1.55 : 1.75;
      if (py >= clearH) continue;
      if (Math.abs(t.z - pz) < 3.4 && Math.abs(px - t.offset) < (t.halfWidth || 0.34)) {
        if (invulnT > 0) continue;
        if (shields > 0) {
          handleShieldImpact(t);
        } else {
          startCrash(t);
        }
        break;
      }
    }
    for (const w of wheels) w.rotation.x -= (v * dt) / 0.34;
    return brake;
  }

  function poseCar(dt, road, brake, night) {
    const steer = (keys['a'] || keys['arrowleft'] ? -1 : 0) + (keys['d'] || keys['arrowright'] ? 1 : 0);
    if (crashT < 0) {
      car.position.set(0, py, 0);
      const damp = Math.min(1, dt * 10);
      const targetPitch = py > 0.02 ? clamp(vy * 0.036, -0.28, 0.38) : road.slope * 0.55;
      const targetYaw = -steer * 0.08 - road.curve * 4.0;
      car.rotation.x += (targetPitch - car.rotation.x) * damp;
      car.rotation.y += (targetYaw - car.rotation.y) * damp;
      car.rotation.z += (-steer * 0.03 - car.rotation.z) * damp;
    } else {
      stepRigidBody(playerBody, dt);
      if (crashT < 1.35 && Math.random() < dt * 24) {
        addPart(Math.random() < 0.4 ? MAT.smoke : MAT.fire, rnd(-1.5, 1.5), rnd(1.0, 3.2), rnd(-1, 1.5), rnd(0.5, 1.1), -2.5, car.position);
      }
    }
    // Step all struck traffic vehicles (persists while player keeps driving after shield bounce)
    for (let i = hitBodies.length - 1; i >= 0; i--) {
      const b = hitBodies[i];
      b.life += dt;
      stepRigidBody(b, dt);
      if (crashT < 0) b.mesh.position.z += v * dt;
      if (crashT < 0 && (b.life > 3.2 || b.mesh.position.z > 24)) {
        if (b.target) World3D.respawnTraffic(world, b.target, pz);
        hitBodies.splice(i, 1);
      }
    }
    // 3D energy shield visual (scales intensity by shield level 1 vs 2, flashes on gain/hit)
    if (shield) {
      const showShield = crashT < 0 && (shields > 0 || shieldFlash > 0.04);
      shield.group.visible = showShield;
      if (showShield) {
        const pulse = 0.5 + 0.5 * Math.sin(clock * (shields >= 2 ? 7.5 : 4.5));
        const lvl = shields >= 2 ? 1.0 : shields === 1 ? 0.58 : 0.0;
        const flashBoost = Math.min(1, shieldFlash);
        shield.shellMat.color.setHex(flashBoost > 0.35 ? 0xffffff : (shields >= 2 ? 0x52f2ff : 0x2ec4e8));
        shield.shellMat.opacity = lvl * (0.20 + pulse * 0.10) + flashBoost * 0.36;
        shield.wireMat.color.setHex(shields >= 2 ? 0xffe878 : 0x8ef2ff);
        shield.wireMat.opacity = lvl * (0.22 + pulse * 0.14) + flashBoost * 0.32;
        shield.wireMesh.rotation.y += dt * (shields >= 2 ? 1.6 : 0.9);
        shield.ring.visible = shields >= 2 || flashBoost > 0.2;
        shield.ring.rotation.z -= dt * 2.2;
        shield.ringMat.opacity = (shields >= 2 ? 0.42 + pulse * 0.25 : 0) + flashBoost * 0.4;
        const sc = 1.0 + flashBoost * 0.12 + pulse * 0.025;
        shield.group.scale.setScalar(sc);
      }
    }
    const glow = brake || night > 0.2 ? 1.8 : 0.5;
    tailMat.emissiveIntensity = glow;
    const beamStrength = Math.max(0, Math.min(1, (night - 0.08) / 0.45));
    hl.beam.visible = beamStrength > 0.01;
    hl.beam.material.opacity = beamStrength * 0.92;
    hl.beam.position.x = steer * 0.45;
    hl.light.intensity = beamStrength * 2.0;
    hl.light.target.position.set(steer * 1.4, 0.05, -14);
  }

  function poseCamera() {
    const camShake = crashT >= 0 ? Math.max(0, 1.2 - crashT / 1.35) * 0.4 : shake;
    const followZ = crashT >= 0 ? car.position.z * 0.55 : 0;
    const followY = crashT < 0 ? py * 0.65 : 0;
    camera.position.set(rnd(-camShake, camShake), 3.1 + followY + rnd(-camShake, camShake), 7.6 + followZ + rnd(-camShake, camShake));
    camera.lookAt(
      crashT >= 0 ? car.position.x * 0.45 : 0,
      crashT >= 0 ? Math.max(0.9, car.position.y * 0.5 + 0.8) : 1.0 + py * 0.72,
      crashT >= 0 ? car.position.z - 2.0 : -3
    );
  }

  /* ---------- HUD ---------- */
  function fmt(t) {
    const m = Math.floor(t / 60), s = Math.floor(t % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function drawHUD(label, night) {
    ctx.clearRect(0, 0, W, H);
    const cx = 148, cy = H - 102, r = 82, a0 = Math.PI * 0.78, a1 = Math.PI * 2.02;
    const f = Math.min(1, v / TOP[gear]), a = a0 + (a1 - a0) * f;

    const arc = (s, lw, from, to) => {
      ctx.strokeStyle = s; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(cx, cy, r, from, to); ctx.stroke();
    };
    ctx.lineCap = 'round';
    arc('rgba(255,255,255,0.16)', 13, a0, a1);
    arc(f > 0.82 ? '#ff4d3d' : '#ffd23f', 13, a0, a);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); ctx.stroke();

    const text = (s, x, y, color, size, align) => {
      ctx.font = 'bold ' + size + 'px "Courier New", monospace';
      ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(s, x, y);
    };
    text(Math.round(v * 3.6) + ' km/h', cx, cy + 38, '#fff', 30, 'center');
    text(gear ? 'HIGH' : 'LOW', cx, cy - 66, '#ffd23f', 21, 'center');
    text(label, cx, cy - 94, night > 0.2 ? '#8fb2ff' : '#c9d4e3', 21, 'center');
    text('TIME ' + fmt(elapsed), W - 28, 42, '#ffd23f', 28, 'right');
    text('SCORE ' + Math.floor(score), W - 28, 80, '#7ee8ff', 28, 'right');
    text('DIST ' + Math.floor(pz) + ' m', W - 28, 118, '#9dff9d', 28, 'right');

    // Shield pips (0..2)
    text('SHIELD', W - 110, 158, shields > 0 ? '#66f0ff' : '#6c7785', 22, 'right');
    for (let i = 0; i < MAX_SHIELDS; i++) {
      const sx = W - 82 + i * 36, sy = 150;
      ctx.beginPath();
      ctx.arc(sx, sy, 11, 0, Math.PI * 2);
      ctx.fillStyle = i < shields ? (shields >= 2 ? '#ffe066' : '#4ce6ff') : 'rgba(255,255,255,0.12)';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = i < shields ? '#ffffff' : 'rgba(255,255,255,0.28)';
      ctx.stroke();
    }
    if (py > 0.1 && crashT < 0) {
      text('AIR +' + Math.round(airBonus), W / 2, 134, '#66f0ff', 26, 'center');
    }
    if (noticeT > 0) {
      ctx.globalAlpha = Math.min(1, noticeT * 1.4);
      text(noticeText, W / 2, 92, '#ffe066', 28, 'center');
      ctx.globalAlpha = 1;
    }

    if (flash > 0) { ctx.fillStyle = 'rgba(255,240,200,' + (flash * 0.6) + ')'; ctx.fillRect(0, 0, W, H); }
    if (crashT >= 2.15) {
      ctx.fillStyle = 'rgba(0,0,0,0.68)'; ctx.fillRect(0, 140, W, 400);
      text('CRASHED - GAME OVER', W / 2, 236, '#ff4d3d', 52, 'center');
      text('SCORE ' + Math.floor(score), W / 2, 310, '#ffd23f', 30, 'center');
      text('DIST ' + Math.floor(pz) + ' m', W / 2, 354, '#ffd23f', 30, 'center');
      text('TIME ' + fmt(elapsed), W / 2, 398, '#ffd23f', 30, 'center');
      text('PRESS R / ENTER / SPACE OR CLICK TO RESTART', W / 2, 476, '#fff', 22, 'center');
    }
  }

  /* ---------- restart ---------- */
  function restart() {
    World3D.resetWorld(world);
    px = 0; pz = 0; py = 0; vy = 0; v = 0; score = 0; elapsed = 0; crashT = -1; flash = 0; boom = false;
    airTime = 0; airBonus = 0; maxAirY = 0; rampCooldown = 0;
    shields = 0; invulnT = 0; shieldFlash = 0; bounceX = 0; shake = 0; noticeT = 0;
    parts = []; balls = []; ring = null; playerBody = null; hitBodies = [];
    fx.children.slice().forEach((o) => fx.remove(o));
    car.position.set(0, 0, 0); car.rotation.set(0, 0, 0);
    for (const w of wheels) w.rotation.x = 0;
  }

  window.addEventListener('keydown', function (e) {
    const k = e.key;
    if (crashT >= 2.15 && (k === 'r' || k === 'R' || k === 'Enter' || k === ' ')) { restart(); return; }
    if (k === ' ') gear = gear ? 0 : 1; else if (k === 'Shift') gear = 1;
    if (k === 'r' || k === 'R') restart();
    if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].indexOf(k) >= 0) e.preventDefault();
    keys[k.toLowerCase()] = true;
  });
  window.addEventListener('keyup', function (e) { keys[e.key.toLowerCase()] = false; });
  stage.addEventListener('click', function () { if (crashT >= 2.15) restart(); });

  /* ---------- main loop ---------- */
  let prev = performance.now();
  function frame(now) {
    const dt = Math.max(0, Math.min(0.05, (now - prev) / 1000)); prev = now;
    clock += dt;

    let brake = false;
    invulnT = Math.max(0, invulnT - dt);
    rampCooldown = Math.max(0, rampCooldown - dt);
    shieldFlash = Math.max(0, shieldFlash - dt * 1.8);
    shake = Math.max(0, shake - dt * 1.1);
    noticeT = Math.max(0, noticeT - dt);
    if (crashT < 0) {
      elapsed += dt;
      brake = drive(dt);
      if (parts.length > 0) updateFX(dt);
    } else crashT += dt;
    if (crashT >= 0) {
      if (!boom && crashT >= 1.35) boomFX();
      v = Math.max(0, v - 25 * dt);
      updateFX(dt);
    }

    dayPhase = (dayPhase + dt / 25) % 4;
    const skyInfo = Sky3D.updateSky(sky, dayPhase, px / ROADW, clock);
    World3D.updateWorld(world, dt, pz, px);
    poseCar(dt, World3D.getRoadInfo(world, pz), brake, skyInfo.nightAmount);
    poseCamera();
    drawHUD(skyInfo.label.toUpperCase(), skyInfo.nightAmount);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
