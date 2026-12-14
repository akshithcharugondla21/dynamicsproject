import * as CANNON from 'cannon-es';

export const DEFAULTS = {
  mass: 1.45,
  gravity: 9.81,
  airDensity: 1.225,
  dragCoefficient: 0.72,
  referenceArea: 0.09,
  thrustCoefficient: 0.00000013,
  rpm: 5200,
  inertia: { x: 0.018, y: 0.018, z: 0.032 },
};

export const MATERIALS = {
  concrete: { restitution: 0.18, friction: 0.72, stiffness: 0.96, label: 'Concrete wall' },
  wood: { restitution: 0.32, friction: 0.58, stiffness: 0.62, label: 'Wooden obstacle' },
  metal: { restitution: 0.42, friction: 0.38, stiffness: 0.88, label: 'Metal obstacle' },
  ground: { restitution: 0.12, friction: 0.82, stiffness: 0.90, label: 'Ground' },
  drone: { restitution: 0.28, friction: 0.50, stiffness: 0.74, label: 'Stationary drone' },
};

export function thrustFromRpm(rpm, coefficient = DEFAULTS.thrustCoefficient) {
  return coefficient * rpm * rpm;
}

export function dragForce(speed, density, coefficient, area) {
  return 0.5 * density * coefficient * area * speed * speed;
}

export function calculateForces(state) {
  const totalThrust = state.motorRpms.reduce((sum, rpm) => sum + thrustFromRpm(rpm, state.thrustCoefficient), 0);
  const weight = state.mass * state.gravity;
  const speed = Math.hypot(state.velocity.x, state.velocity.y, state.velocity.z);
  const drag = dragForce(speed, state.airDensity, state.dragCoefficient, state.referenceArea);
  const verticalDrag = state.velocity.y === 0 ? 0 : Math.sign(state.velocity.y) * drag;
  const net = totalThrust - weight - verticalDrag;
  return { totalThrust, weight, drag, net, acceleration: net / state.mass, speed };
}

export function collisionAnalysis(mass, velocity, restitution, duration) {
  const preMomentum = mass * velocity;
  const postVelocity = -velocity * restitution;
  const impulse = mass * (postVelocity - velocity);
  const averageForce = impulse / duration;
  const kineticEnergy = 0.5 * mass * velocity * velocity;
  const reboundEnergy = 0.5 * mass * postVelocity * postVelocity;
  return {
    preMomentum,
    postVelocity,
    impulse,
    averageForce,
    kineticEnergy,
    reboundVelocity: postVelocity,
    energyAbsorbed: kineticEnergy - reboundEnergy,
  };
}

export class DronePhysics {
  constructor({ gravity = DEFAULTS.gravity } = {}) {
    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, -gravity, 0),
    });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.solver.iterations = 12;
    this.world.allowSleep = true;
    this.world.defaultContactMaterial.friction = 0.55;
    this.world.defaultContactMaterial.restitution = 0.05;
    this.flightForce = new CANNON.Vec3();
    this.flightTorque = new CANNON.Vec3();
    this.zeroVector = new CANNON.Vec3();
    this.world.addEventListener('preStep', () => {
      this.droneBody.applyForce(this.flightForce, this.zeroVector);
      this.droneBody.torque.x += this.flightTorque.x;
      this.droneBody.torque.y += this.flightTorque.y;
      this.droneBody.torque.z += this.flightTorque.z;
    });

    this.droneMaterial = new CANNON.Material('drone');
    this.droneMaterial.friction = 0.5;
    this.droneMaterial.restitution = 0.24;
    this.droneBody = new CANNON.Body({
      mass: DEFAULTS.mass,
      material: this.droneMaterial,
      shape: new CANNON.Box(new CANNON.Vec3(0.34, 0.08, 0.34)),
      position: new CANNON.Vec3(0, 0.45, 0),
      linearDamping: 0.12,
      angularDamping: 0.24,
    });
    this.droneBody.sleepSpeedLimit = 0.1;
    this.world.addBody(this.droneBody);

    this.groundBody = new CANNON.Body({
      mass: 0,
      shape: new CANNON.Plane(),
      position: new CANNON.Vec3(0, 0, 0),
    });
    this.groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(this.groundBody);

    this.obstacles = [];
    this.contactHistory = [];
    this.world.addEventListener('beginContact', (event) => this.onBeginContact(event));
    this.world.addEventListener('endContact', (event) => this.onEndContact(event));
  }

  setGravity(gravity) {
    this.world.gravity.set(0, -gravity, 0);
  }

  setMass(mass) {
    this.droneBody.mass = mass;
    this.droneBody.updateMassProperties();
  }

  reset(position = new CANNON.Vec3(0, 0.45, 0)) {
    this.flightForce.setZero();
    this.flightTorque.setZero();
    this.droneBody.position.copy(position);
    this.droneBody.velocity.setZero();
    this.droneBody.angularVelocity.setZero();
    this.droneBody.force.setZero();
    this.droneBody.torque.setZero();
    this.droneBody.quaternion.set(0, 0, 0, 1);
    this.droneBody.wakeUp();
  }

  applyFlightForce(force, torque = { x: 0, y: 0, z: 0 }) {
    this.droneBody.wakeUp();
    this.flightForce.set(force.x, force.y, force.z);
    this.flightTorque.set(torque.x, torque.y, torque.z);
  }

  addObstacle(type, position, size = { x: 1.1, y: 1.5, z: 0.28 }) {
    const material = MATERIALS[type] || MATERIALS.concrete;
    const physicsMaterial = new CANNON.Material(type);
    physicsMaterial.friction = material.friction;
    physicsMaterial.restitution = material.restitution;
    const shape = type === 'ground'
      ? new CANNON.Plane()
      : new CANNON.Box(new CANNON.Vec3(size.x, size.y, size.z));
    const body = new CANNON.Body({ mass: 0, material: physicsMaterial, shape, position });
    if (type === 'ground') body.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(body);
    this.obstacles.push(body);
    const contact = new CANNON.ContactMaterial(this.droneMaterial, physicsMaterial, {
      friction: material.friction,
      restitution: material.restitution,
      contactEquationStiffness: 1e7 * material.stiffness,
      contactEquationRelaxation: 3,
    });
    this.world.addContactMaterial(contact);
    return body;
  }

  clearObstacles() {
    for (const body of this.obstacles) this.world.removeBody(body);
    this.obstacles.length = 0;
  }

  onBeginContact(event) {
    if (event.bodyA !== this.droneBody && event.bodyB !== this.droneBody) return;
    const other = event.bodyA === this.droneBody ? event.bodyB : event.bodyA;
    const relativeSpeed = this.droneBody.velocity.length();
    const now = performance.now();
    this.contactHistory.push({ other, startedAt: now, speed: relativeSpeed, impact: false });
  }

  onEndContact(event) {
    if (event.bodyA !== this.droneBody && event.bodyB !== this.droneBody) return;
    const other = event.bodyA === this.droneBody ? event.bodyB : event.bodyA;
    const contact = this.contactHistory.find((entry) => entry.other === other && !entry.impact);
    if (contact) {
      contact.endedAt = performance.now();
      contact.duration = (contact.endedAt - contact.startedAt) / 1000;
      contact.impact = true;
    }
  }

  step(delta) {
    this.world.step(1 / 120, delta, 4);
  }

  getState() {
    const p = this.droneBody.position;
    const v = this.droneBody.velocity;
    const a = this.droneBody.angularVelocity;
    return {
      position: { x: p.x, y: p.y, z: p.z },
      velocity: { x: v.x, y: v.y, z: v.z },
      angularVelocity: { x: a.x, y: a.y, z: a.z },
      quaternion: { x: this.droneBody.quaternion.x, y: this.droneBody.quaternion.y, z: this.droneBody.quaternion.z, w: this.droneBody.quaternion.w },
    };
  }
}
