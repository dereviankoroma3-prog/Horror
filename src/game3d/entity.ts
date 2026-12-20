import * as THREE from 'three';

export interface JumpscareFaceModel {
  group: THREE.Group;
  jaw: THREE.Group;
  eyesMat: THREE.MeshBasicMaterial;
  faceMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

/**
 * Procedural pale, hollow, screaming Granny/Backrooms horror FACE only (no body, no limbs).
 * Used for the 30-second close-up lunge directly into the camera lens.
 */
export function buildJumpscareFace(): JumpscareFaceModel {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  // Procedural corpse-pale cracked skin canvas texture
  const skinCanvas = document.createElement('canvas');
  skinCanvas.width = 256;
  skinCanvas.height = 256;
  const sctx = skinCanvas.getContext('2d')!;
  sctx.fillStyle = '#c4bab0';
  sctx.fillRect(0, 0, 256, 256);
  // Bruised hollow grime patches
  for (let i = 0; i < 42; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 14 + Math.random() * 34;
    const g = sctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, i % 3 === 0 ? 'rgba(38, 28, 26, 0.36)' : 'rgba(65, 58, 52, 0.25)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    sctx.fillStyle = g;
    sctx.beginPath();
    sctx.arc(x, y, r, 0, Math.PI * 2);
    sctx.fill();
  }
  // Fine cracked veins / wrinkles
  sctx.strokeStyle = 'rgba(28, 18, 18, 0.45)';
  sctx.lineWidth = 1.2;
  for (let v = 0; v < 24; v++) {
    let vx = Math.random() * 256;
    let vy = Math.random() * 256;
    sctx.beginPath();
    sctx.moveTo(vx, vy);
    for (let s = 0; s < 4; s++) {
      vx += (Math.random() - 0.5) * 28;
      vy += (Math.random() - 0.5) * 28;
      sctx.lineTo(vx, vy);
    }
    sctx.stroke();
  }
  const skinTex = track(new THREE.CanvasTexture(skinCanvas));
  skinTex.colorSpace = THREE.SRGBColorSpace;

  const faceMat = track(
    new THREE.MeshStandardMaterial({
      map: skinTex,
      color: 0xd0c6bc,
      roughness: 0.72,
      metalness: 0.04,
      emissive: 0x160707,
      emissiveIntensity: 0.35,
    })
  );
  const matVoid = track(new THREE.MeshBasicMaterial({ color: 0x020102 }));
  const matTeeth = track(
    new THREE.MeshStandardMaterial({ color: 0xa89f86, roughness: 0.6, metalness: 0.05 })
  );
  const matHair = track(
    new THREE.MeshStandardMaterial({ color: 0x5c5752, roughness: 0.96, metalness: 0.0 })
  );
  const eyesMat = track(new THREE.MeshBasicMaterial({ color: 0xff2b2b }));

  // Elongated gaunt cranium & face mask
  const skull = new THREE.Mesh(track(new THREE.SphereGeometry(0.32, 24, 22)), faceMat);
  skull.scale.set(0.84, 1.18, 0.78);
  skull.position.set(0, 0.04, 0);
  group.add(skull);

  // Prominent gaunt cheekbones
  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(track(new THREE.SphereGeometry(0.11, 12, 10)), faceMat);
    cheek.scale.set(1.15, 0.72, 0.75);
    cheek.position.set(side * 0.145, -0.02, 0.19);
    group.add(cheek);
  }

  // Heavy furrowed brow ridge casting shadows over sockets
  const brow = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.075, 0.14)), faceMat);
  brow.position.set(0, 0.185, 0.21);
  brow.rotation.x = 0.22;
  group.add(brow);

  // Deep cavernous pitch-black eye sockets + tiny piercing glinting pupils
  for (const side of [-1, 1]) {
    const socket = new THREE.Mesh(track(new THREE.SphereGeometry(0.088, 16, 14)), matVoid);
    socket.scale.set(0.95, 1.18, 0.55);
    socket.position.set(side * 0.105, 0.095, 0.225);
    socket.rotation.z = side * -0.14;
    group.add(socket);

    // Pinprick terrifying glowing eyes deep inside the voids
    const pupil = new THREE.Mesh(track(new THREE.SphereGeometry(0.022, 10, 10)), eyesMat);
    pupil.position.set(side * 0.102, 0.098, 0.268);
    group.add(pupil);
  }

  // Sunken skeletal nose cavity
  const nose = new THREE.Mesh(track(new THREE.ConeGeometry(0.042, 0.11, 3)), matVoid);
  nose.rotation.x = Math.PI * 0.5;
  nose.rotation.z = Math.PI;
  nose.position.set(0, -0.03, 0.248);
  group.add(nose);

  // Stretched gaping screaming jaw + crooked teeth
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.17, 0.08);

  const lowerJaw = new THREE.Mesh(track(new THREE.SphereGeometry(0.22, 18, 14)), faceMat);
  lowerJaw.scale.set(0.76, 0.92, 0.72);
  lowerJaw.position.set(0, -0.14, 0.04);
  jaw.add(lowerJaw);

  // Abyssal wide-open screaming mouth void
  const mouthVoid = new THREE.Mesh(track(new THREE.SphereGeometry(0.14, 16, 14)), matVoid);
  mouthVoid.scale.set(0.84, 1.38, 0.52);
  mouthVoid.position.set(0, 0.01, 0.145);
  jaw.add(mouthVoid);

  // Upper & lower jagged yellowed teeth
  for (let i = -3; i <= 3; i++) {
    const upTooth = new THREE.Mesh(track(new THREE.BoxGeometry(0.026, 0.046, 0.022)), matTeeth);
    upTooth.position.set(i * 0.029, 0.125, 0.188 - Math.abs(i) * 0.008);
    upTooth.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.08;
    jaw.add(upTooth);

    const lowTooth = new THREE.Mesh(track(new THREE.BoxGeometry(0.024, 0.04, 0.022)), matTeeth);
    lowTooth.position.set(i * 0.027, -0.12, 0.184 - Math.abs(i) * 0.008);
    lowTooth.rotation.z = (i % 2 === 0 ? -1 : 1) * 0.1;
    jaw.add(lowTooth);
  }
  group.add(jaw);

  // Messy wispy pale hair strands framing both sides of the face
  for (let i = 0; i < 14; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const strand = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.018, 0.006, 0.58 + (i % 3) * 0.12, 6)),
      matHair
    );
    const angle = 0.08 + Math.floor(i / 2) * 0.06;
    strand.position.set(
      side * (0.24 + (i % 3) * 0.025),
      0.08 - (i % 3) * 0.05,
      -0.02 - (i % 4) * 0.045
    );
    strand.rotation.z = side * -angle;
    strand.rotation.x = 0.06;
    group.add(strand);
  }

  return {
    group,
    jaw,
    eyesMat,
    faceMat,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
