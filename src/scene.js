import * as THREE from 'three';
import { createDrone, updateDroneVisual } from './drone.js';

function createSurfaceTexture(baseColor, detailColors, repeatX, repeatY, seed) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  context.fillStyle = baseColor;
  context.fillRect(0, 0, canvas.width, canvas.height);

  let value = seed;
  const random = () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
  for (let index = 0; index < 9000; index += 1) {
    context.globalAlpha = 0.12 + random() * 0.18;
    context.fillStyle = detailColors[Math.floor(random() * detailColors.length)];
    const size = 1 + Math.floor(random() * 3);
    context.fillRect(random() * 256, random() * 256, size, size);
  }
  context.globalAlpha = 1;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  return texture;
}

export class FlightScene {
  constructor(canvas, container) {
    this.canvas = canvas;
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x91b4c5);
    this.scene.fog = new THREE.FogExp2(0x91b4c5, 0.009);
    this.camera = new THREE.PerspectiveCamera(52, 1, 0.1, 400);
    this.camera.position.set(5.5, 4.2, 6.5);
    this.camera.lookAt(0, 1, 0);
    this.drone = createDrone();
    this.scene.add(this.drone);
    this.forceVectors = new THREE.Group();
    this.scene.add(this.forceVectors);
    this.followCamera = false;
    this.setupLights();
    this.setupEnvironment();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  setupLights() {
    this.scene.add(new THREE.HemisphereLight(0x8fdfff, 0x10202b, 1.25));
    const key = new THREE.DirectionalLight(0xffedcf, 2.8);
    key.position.set(5, 9, 4);
    key.castShadow = true;
    const shadowSize = window.innerWidth < 1100 ? 1024 : 2048;
    key.shadow.mapSize.set(shadowSize, shadowSize);
    key.shadow.camera.left = -24;
    key.shadow.camera.right = 24;
    key.shadow.camera.top = 24;
    key.shadow.camera.bottom = -24;
    key.shadow.bias = -0.00012;
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x34d7e6, 1.1);
    rim.position.set(-5, 3, -7);
    this.scene.add(rim);
  }

  setupEnvironment() {
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(240, 48, 32),
      new THREE.ShaderMaterial({
        uniforms: {
          horizonColor: { value: new THREE.Color(0xc3dce5) },
          zenithColor: { value: new THREE.Color(0x4e83a6) },
        },
        vertexShader: `
          varying vec3 skyDirection;
          void main() {
            skyDirection = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 horizonColor;
          uniform vec3 zenithColor;
          varying vec3 skyDirection;
          void main() {
            float height = clamp(normalize(skyDirection).y, 0.0, 1.0);
            float blend = smoothstep(0.0, 0.82, height);
            gl_FragColor = vec4(mix(horizonColor, zenithColor, blend), 1.0);
          }
        `,
        side: THREE.BackSide,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    sky.frustumCulled = false;
    this.scene.add(sky);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(120, 120),
      new THREE.MeshStandardMaterial({
        map: createSurfaceTexture('#34442f', ['#293a2b', '#40503a', '#536044', '#202f26'], 30, 30, 19),
        roughness: 0.96,
        metalness: 0.02,
      }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const grid = new THREE.GridHelper(40, 40, 0x2c6372, 0x17313e);
    grid.position.y = 0.005;
    this.scene.add(grid);

    const runwayMat = new THREE.MeshStandardMaterial({
      map: createSurfaceTexture('#515b5e', ['#596367', '#4b5559', '#697275', '#414d51'], 8, 28, 73),
      roughness: 0.92,
    });
    const markingMat = new THREE.MeshStandardMaterial({ color: 0xa9c2c7, emissive: 0x10232a, roughness: 0.72 });
    const runway = new THREE.Mesh(new THREE.BoxGeometry(8, 0.035, 28), runwayMat);
    runway.position.set(0, 0.018, -2);
    runway.receiveShadow = true;
    this.scene.add(runway);

    const addMarking = (width, length, x, z, material = markingMat) => {
      const marking = new THREE.Mesh(new THREE.BoxGeometry(width, 0.008, length), material);
      marking.position.set(x, 0.041, z);
      this.scene.add(marking);
    };
    for (const x of [-3.65, 3.65]) addMarking(0.08, 26, x, -2);
    for (let z = -13; z <= 9; z += 3) addMarking(0.12, 1.5, 0, z);

    const pad = new THREE.Mesh(
      new THREE.CircleGeometry(1.65, 48),
      new THREE.MeshStandardMaterial({ color: 0x344c55, roughness: 0.82 }),
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(0, 0.043, 0);
    this.scene.add(pad);
    const padRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.35, 0.035, 8, 48),
      new THREE.MeshStandardMaterial({ color: 0x57e39a, emissive: 0x123a29 }),
    );
    padRing.rotation.x = Math.PI / 2;
    padRing.position.set(0, 0.06, 0);
    this.scene.add(padRing);
    addMarking(0.12, 1.3, 0, 0);
    addMarking(1.3, 0.12, 0, 0);

    const structureMat = new THREE.MeshStandardMaterial({ color: 0x263c48, roughness: 0.78 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x3c5965, roughness: 0.6, metalness: 0.22 });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x10232d, roughness: 0.7 });
    for (const x of [-12, 12]) {
      const hangar = new THREE.Mesh(new THREE.BoxGeometry(5.5, 3.2, 5), structureMat);
      hangar.position.set(x, 1.6, -8);
      hangar.castShadow = true;
      hangar.receiveShadow = true;
      this.scene.add(hangar);

      const roof = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.18, 5.3), roofMat);
      roof.position.set(x, 3.28, -8);
      roof.castShadow = true;
      this.scene.add(roof);

      const door = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.15, 0.08), doorMat);
      door.position.set(x, 1.15, -5.46);
      this.scene.add(door);
      for (let y = 0.45; y <= 1.8; y += 0.45) {
        const seam = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.025, 0.1), roofMat);
        seam.position.set(x, y, -5.4);
        this.scene.add(seam);
      }
    }

    const poleMat = new THREE.MeshStandardMaterial({ color: 0x526d78, metalness: 0.5, roughness: 0.4 });
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0x34d7e6 });
    for (const x of [-5, 5]) {
      for (const z of [-11, -6, 4, 9]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.055, 1.25, 8), poleMat);
        pole.position.set(x, 0.625, z);
        pole.castShadow = true;
        this.scene.add(pole);
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), beaconMat);
        beacon.position.set(x, 1.28, z);
        this.scene.add(beacon);
      }
    }

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x503b2b, roughness: 0.95 });
    const foliageMats = [
      new THREE.MeshStandardMaterial({ color: 0x1d4939, roughness: 0.94 }),
      new THREE.MeshStandardMaterial({ color: 0x286047, roughness: 0.94 }),
      new THREE.MeshStandardMaterial({ color: 0x34704c, roughness: 0.94 }),
    ];
    const trunkGeometry = new THREE.CylinderGeometry(0.14, 0.21, 1.55, 8);
    const foliageGeometry = [
      new THREE.ConeGeometry(1.08, 1.9, 10),
      new THREE.ConeGeometry(0.88, 1.7, 10),
      new THREE.ConeGeometry(0.68, 1.45, 10),
      new THREE.ConeGeometry(0.46, 1.15, 10),
    ];
    const forestPositions = [];
    for (const side of [-1, 1]) {
      for (let index = 0; index < 7; index += 1) {
        forestPositions.push([side * (16 + (index % 2) * 1.5), -17 + index * 5.5]);
      }
    }
    for (let index = 0; index < 6; index += 1) {
      forestPositions.push([-12 + index * 4.8, -19], [-12 + index * 4.8, 19]);
    }
    forestPositions.forEach(([x, z], index) => {
      const tree = new THREE.Group();
      const height = 0.9 + (index % 5) * 0.08;
      const trunk = new THREE.Mesh(trunkGeometry, trunkMat);
      trunk.position.y = 0.68;
      trunk.castShadow = true;
      tree.add(trunk);
      foliageGeometry.forEach((geometry, tier) => {
        const foliage = new THREE.Mesh(geometry, foliageMats[(index + tier) % foliageMats.length]);
        foliage.position.y = 1.35 + tier * 0.66;
        foliage.castShadow = true;
        tree.add(foliage);
      });
      tree.position.set(x + ((index % 3) - 1) * 0.35, 0, z + (((index * 7) % 5) - 2) * 0.3);
      tree.rotation.y = (index % 6) * 0.31;
      tree.scale.setScalar(height);
      this.scene.add(tree);
    });

    const obstacleMat = new THREE.MeshStandardMaterial({ color: 0x6a7d84, roughness: 0.76 });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 0.25), obstacleMat);
    wall.position.set(8.5, 1.1, -3);
    wall.castShadow = true;
    wall.receiveShadow = true;
    this.scene.add(wall);

    const tower = new THREE.Mesh(new THREE.BoxGeometry(1.2, 3.6, 1.2), new THREE.MeshStandardMaterial({ color: 0x425862, roughness: 0.62 }));
    tower.position.set(-9.5, 1.8, -4);
    tower.castShadow = true;
    this.scene.add(tower);
  }

  resize() {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  setForceVectorsVisible(visible) {
    this.forceVectors.visible = visible;
  }

  setCameraMode(follow) {
    this.followCamera = follow;
  }

  updateVectors(forces, state) {
    this.forceVectors.clear();
    const origin = new THREE.Vector3(state.position.x, state.position.y, state.position.z);
    const vectorData = [
      { value: forces.totalThrust, color: 0x57e39a, dir: new THREE.Vector3(0, 1, 0) },
      { value: forces.weight, color: 0xff667a, dir: new THREE.Vector3(0, -1, 0) },
      { value: forces.drag, color: 0x5a9cff, dir: new THREE.Vector3(-state.velocity.x, -state.velocity.y, -state.velocity.z).normalize() },
      { value: forces.net, color: 0xffc857, dir: new THREE.Vector3(0, Math.sign(forces.net || 1), 0) },
    ];
    for (const item of vectorData) {
      if (!Number.isFinite(item.value) || item.value === 0) continue;
      const scale = Math.min(2.2, 0.25 + Math.abs(item.value) / 18);
      const arrow = new THREE.ArrowHelper(item.dir, origin, scale, item.color, 0.18, 0.09);
      arrow.line.material.transparent = true;
      arrow.line.material.opacity = 0.88;
      this.forceVectors.add(arrow);
    }
  }

  update(state, motorRpms, forces, damage = 0) {
    updateDroneVisual(this.drone, state, motorRpms, damage);
    this.updateVectors(forces, state);
    if (this.followCamera) {
      const target = new THREE.Vector3(state.position.x, state.position.y, state.position.z);
      const desired = target.clone().add(new THREE.Vector3(4.5, 3.2, 5));
      this.camera.position.lerp(desired, 0.045);
      this.camera.lookAt(target);
    } else {
      const elapsed = performance.now() * 0.00003;
      const radius = 8.2;
      const target = new THREE.Vector3(state.position.x, state.position.y, state.position.z);
      this.camera.position.x += (target.x + Math.cos(elapsed) * radius - this.camera.position.x) * 0.045;
      this.camera.position.y += (target.y + 3.2 - this.camera.position.y) * 0.045;
      this.camera.position.z += (target.z + Math.sin(elapsed) * radius - this.camera.position.z) * 0.045;
      this.camera.lookAt(target);
    }
    this.renderer.render(this.scene, this.camera);
  }
}

export class CollisionScene {
  constructor(canvas, container) {
    this.canvas = canvas;
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x07131d);
    this.camera = new THREE.PerspectiveCamera(48, 1, 0.1, 80);
    this.camera.position.set(5.4, 3.5, 7);
    this.camera.lookAt(0, 1, 0);
    this.drone = createDrone();
    this.scene.add(this.drone);
    this.scene.add(new THREE.HemisphereLight(0x91dded, 0x10202a, 1.4));
    const light = new THREE.DirectionalLight(0xffffff, 2);
    light.position.set(4, 7, 5);
    light.castShadow = true;
    this.scene.add(light);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 20), new THREE.MeshStandardMaterial({ color: 0x0b1b24 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.grid = new THREE.GridHelper(30, 30, 0x315866, 0x162e39);
    this.grid.position.y = 0.005;
    this.scene.add(this.grid);
    this.obstacle = null;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  setObstacle(material, angle = 0) {
    if (this.obstacle) this.scene.remove(this.obstacle);
    const colors = { concrete: 0x718086, wood: 0x8a5c32, metal: 0x83969d, ground: 0x4b6169, drone: 0x344f61 };
    const geometry = material === 'ground'
      ? new THREE.BoxGeometry(8, 0.18, 8)
      : material === 'drone'
        ? new THREE.BoxGeometry(1.1, 0.45, 1.1)
        : new THREE.BoxGeometry(0.45, 2.7, 3.2);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: colors[material], roughness: material === 'metal' ? 0.28 : 0.76, metalness: material === 'metal' ? 0.72 : 0.05 }));
    const radians = angle * Math.PI / 180;
    mesh.position.set(
      material === 'ground' ? 0 : 3.2 * Math.cos(radians),
      material === 'ground' ? -0.09 : 1.35,
      material === 'ground' ? 0 : 3.2 * Math.sin(radians),
    );
    if (material !== 'ground') mesh.rotation.y = radians;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.obstacle = mesh;
  }

  update(position, quaternion, rpm, damage = 0) {
    this.drone.position.set(position.x, position.y, position.z);
    this.drone.quaternion.set(quaternion.x, quaternion.y, quaternion.z, quaternion.w);
    this.drone.userData.propellers.forEach((propeller, index) => {
      propeller.rotation.y += rpm[index] * 0.0001 * (index % 2 ? -1 : 1);
    });
    this.drone.userData.body.rotation.z = damage * 0.09;
    this.drone.userData.battery.scale.set(1, Math.max(0.2, 1 - damage * 0.6), 1);
    this.renderer.render(this.scene, this.camera);
  }
}
