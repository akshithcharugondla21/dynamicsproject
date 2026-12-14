import * as THREE from 'three';

export function createDrone() {
  const root = new THREE.Group();
  root.name = 'Drone';
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x243b49, metalness: 0.72, roughness: 0.26 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x09141c, metalness: 0.55, roughness: 0.36 });
  const cyanMat = new THREE.MeshStandardMaterial({ color: 0x34d7e6, emissive: 0x0b5661, emissiveIntensity: 0.7 });
  const batteryMat = new THREE.MeshStandardMaterial({ color: 0x111a20, roughness: 0.5 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.48), frameMat);
  body.position.y = 0.15;
  body.castShadow = true;
  root.add(body);

  const topPlate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.38), darkMat);
  topPlate.position.y = 0.27;
  root.add(topPlate);

  const battery = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.15, 0.27), batteryMat);
  battery.position.set(0, 0.08, 0);
  root.add(battery);

  const fc = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.16), cyanMat);
  fc.position.set(0, 0.31, 0);
  root.add(fc);

  const motors = [];
  const propellers = [];
  const arms = [];
  const positions = [
    [-0.48, 0.18, -0.48], [0.48, 0.18, -0.48],
    [-0.48, 0.18, 0.48], [0.48, 0.18, 0.48],
  ];

  positions.forEach((position, index) => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.72, 12), frameMat);
    arm.rotation.z = Math.PI / 2;
    arm.rotation.y = Math.atan2(position.z, position.x);
    arm.position.set(position[0] * 0.58, 0.16, position[2] * 0.58);
    arm.scale.x = 1;
    arm.castShadow = true;
    root.add(arm);
    arms.push(arm);

    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.15, 20), darkMat);
    motor.position.set(...position);
    motor.castShadow = true;
    root.add(motor);
    motors.push(motor);

    const propeller = new THREE.Group();
    propeller.position.set(position[0], position[1] + 0.12, position[2]);
    const bladeMat = new THREE.MeshStandardMaterial({
      color: index % 2 ? 0x4c7183 : 0x7195a5,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    [-1, 1].forEach((direction) => {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.012, 0.055), bladeMat);
      blade.position.x = direction * 0.19;
      blade.rotation.y = direction * 0.12;
      propeller.add(blade);
    });
    root.add(propeller);
    propellers.push(propeller);

    const esc = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.045, 0.07), cyanMat);
    esc.position.set(position[0] * 0.55, 0.12, position[2] * 0.55);
    root.add(esc);
  });

  const ledMat = new THREE.MeshBasicMaterial({ color: 0xff3f66 });
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.025), ledMat);
  led.position.set(-0.2, 0.33, 0.18);
  root.add(led);

  root.traverse((object) => {
    if (object.isMesh) object.castShadow = true;
  });

  root.userData = { motors, propellers, arms, battery, body, led };
  return root;
}

export function updateDroneVisual(drone, state, motorRpms, damage = 0) {
  drone.position.set(state.position.x, state.position.y, state.position.z);
  drone.quaternion.set(state.quaternion.x, state.quaternion.y, state.quaternion.z, state.quaternion.w);
  drone.userData.propellers.forEach((propeller, index) => {
    propeller.rotation.y += (motorRpms[index] / 60) * 0.035 * (index % 2 ? -1 : 1);
    propeller.children.forEach((blade, bladeIndex) => {
      const damageScale = bladeIndex === 0 ? Math.max(0.18, 1 - damage * 1.2) : 1;
      blade.scale.x = damageScale;
    });
  });
  drone.userData.battery.scale.set(1, Math.max(0.15, 1 - damage * 0.55), 1);
  drone.userData.body.rotation.z = damage * 0.08;
  drone.userData.arms.forEach((arm, index) => {
    arm.rotation.x = index % 2 ? damage * 0.05 : -damage * 0.04;
  });
}
