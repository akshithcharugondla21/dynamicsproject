import gsap from 'gsap';
import { DronePhysics, DEFAULTS, MATERIALS, calculateForces, collisionAnalysis, thrustFromRpm } from './physics.js';
import { FlightScene, CollisionScene } from './scene.js';
import { appendChartData, createCharts, resetChart } from './charts.js';
import { initCalculator } from './calculator.js';
import { buildReport, downloadPdf } from './report.js';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const format = (value, digits = 2) => Number.isFinite(value) ? value.toFixed(digits) : '0.00';
const hoverRpm = () => Math.ceil(Math.sqrt((state.mass * state.gravity) / (4 * state.thrustCoefficient)));

const state = {
  mass: DEFAULTS.mass,
  gravity: DEFAULTS.gravity,
  airDensity: DEFAULTS.airDensity,
  dragCoefficient: DEFAULTS.dragCoefficient,
  referenceArea: DEFAULTS.referenceArea,
  thrustCoefficient: DEFAULTS.thrustCoefficient,
  motorRpms: [5200, 5200, 5200, 5200],
  targetRpms: [5200, 5200, 5200, 5200],
  flightState: 'STANDBY',
  mode: 'standby',
  controls: { x: 0, y: 0, z: 0, yaw: 0 },
  holdAltitude: null,
  forces: { totalThrust: 0, weight: 0, drag: 0, net: 0, acceleration: 0, speed: 0 },
  lastVelocity: { x: 0, y: 0, z: 0 },
  elapsed: 0,
  battery: 100,
  damage: 0,
  collision: {
    status: 'READY',
    material: 'concrete',
    preVelocity: 0,
    postVelocity: 0,
    impulse: 0,
    averageForce: 0,
    kineticEnergy: 0,
    energyAbsorbed: 0,
    reboundVelocity: 0,
    duration: 0.08,
    angle: 0,
    restitution: MATERIALS.concrete.restitution,
    severity: 'LOW',
  },
  collisionRun: null,
};

const physics = new DronePhysics({ gravity: state.gravity });
const flightScene = new FlightScene($('#sceneCanvas'), $('#sceneContainer'));
const collisionScene = new CollisionScene($('#collisionCanvas'), $('#collisionScene'));
const charts = createCharts();

const forceInputConfig = [
  ['mass', 'Drone mass (kg)', 0.25, 8, 0.01],
  ['gravity', 'Gravity (m/s²)', 1.62, 20, 0.01],
  ['airDensity', 'Air density (kg/m³)', 0.2, 2, 0.001],
  ['dragCoefficient', 'Drag coefficient', 0.1, 2, 0.01],
  ['referenceArea', 'Reference area (m²)', 0.01, 0.5, 0.001],
  ['thrustCoefficient', 'Thrust coefficient', 0.000000001, 0.000001, 0.000000001],
];

const collisionInputConfig = [
  ['mass', 'Drone mass (kg)', 0.25, 8, 0.01],
  ['velocity', 'Collision velocity (m/s)', 2, 25, 0.5],
  ['angle', 'Impact angle (degrees)', 0, 90, 1],
  ['material', 'Surface material', null, null, null],
  ['restitution', 'Coefficient of restitution', 0, 1, 0.01],
  ['duration', 'Contact duration (s)', 0.005, 1, 0.005],
];

function makeInputs(rootId, config, values) {
  const root = document.getElementById(rootId);
  root.innerHTML = config.map(([key, label, min, max, step]) => {
    if (key === 'material') {
      return `<label>${label}<select data-key="${key}">
        ${Object.entries(MATERIALS).map(([value, item]) => `<option value="${value}">${item.label}</option>`).join('')}
      </select></label>`;
    }
    return `<label>${label}<input type="number" data-key="${key}" value="${values[key] ?? min}" min="${min}" max="${max}" step="${step}" /></label>`;
  }).join('');
  root.querySelectorAll('input, select').forEach((input) => {
    input.addEventListener('change', () => {
      const key = input.dataset.key;
      if (key === 'material') {
        state.collision.material = input.value;
        state.collision.restitution = MATERIALS[input.value].restitution;
        const restitutionInput = root.querySelector('[data-key="restitution"]');
        if (restitutionInput) restitutionInput.value = state.collision.restitution;
        collisionScene.setObstacle(input.value, state.collision.angle);
        return;
      }
      const value = Number(input.value);
      if (!Number.isFinite(value)) return;
      if (rootId === 'forceInputs') {
        state[key] = value;
        if (key === 'mass') physics.setMass(value);
        if (key === 'gravity') physics.setGravity(value);
      } else if (rootId === 'collisionInputs') {
        if (key === 'mass') state.mass = value;
        if (key === 'velocity') state.collision.preVelocity = value;
        if (key === 'angle') state.collision.angle = value;
        if (key === 'duration') state.collision.duration = value;
        if (key === 'restitution') state.collision.restitution = value;
      }
    });
  });
}

function createMotorControls() {
  const dynamicsRoot = $('#dynamicsMotors');
  const motorCards = $('#motorCards');
  dynamicsRoot.innerHTML = state.motorRpms.map((rpm, index) => `
    <div class="motor-slider"><div><span>MOTOR ${index + 1}</span><b data-rpm="${index}">${rpm} RPM</b></div>
    <input type="range" min="0" max="9000" step="50" value="${rpm}" data-motor="${index}" /></div>
  `).join('');
  motorCards.innerHTML = state.motorRpms.map((rpm, index) => `
    <article class="panel motor-card">
      <div class="motor-card-top"><h3>BLDC MOTOR ${index + 1}</h3><span class="motor-number">M0${index + 1}</span></div>
      <div class="motor-diagram"><div class="propeller"><i></i></div></div>
      <div class="motor-stat"><span>RPM</span><b data-card-rpm="${index}">${rpm}</b></div>
      <div class="motor-stat"><span>THRUST</span><b data-card-thrust="${index}">${format(thrustFromRpm(rpm, state.thrustCoefficient))} N</b></div>
      <input type="range" min="0" max="9000" step="50" value="${rpm}" data-motor="${index}" />
    </article>
  `).join('');

  $$('[data-motor]').forEach((slider) => {
    slider.addEventListener('input', () => {
      const index = Number(slider.dataset.motor);
      const rpm = Number(slider.value);
      state.targetRpms[index] = rpm;
      state.motorRpms[index] = rpm;
      $$(`[data-motor="${index}"]`).forEach((paired) => { paired.value = rpm; });
      $(`[data-rpm="${index}"]`).textContent = `${rpm} RPM`;
      $(`[data-card-rpm="${index}"]`).textContent = rpm;
      $(`[data-card-thrust="${index}"]`).textContent = `${format(thrustFromRpm(rpm, state.thrustCoefficient))} N`;
    });
  });
}

function setFlightMode(mode) {
  const altitudeHoldModes = ['hover', 'forward', 'backward', 'left', 'right', 'yaw-left', 'yaw-right'];
  state.holdAltitude = altitudeHoldModes.includes(mode) ? physics.getState().position.y : null;
  state.mode = mode;
  state.controls = { x: 0, y: 0, z: 0, yaw: 0 };
  const base = hoverRpm();
  const labels = {
    standby: 'STANDBY',
    takeoff: 'TAKEOFF',
    hover: 'HOVER',
    forward: 'FORWARD',
    backward: 'BACKWARD',
    left: 'LEFT',
    right: 'RIGHT',
    ascend: 'ASCENDING',
    descend: 'DESCENDING',
    'yaw-left': 'YAW LEFT',
    'yaw-right': 'YAW RIGHT',
    land: 'LANDING',
    stop: 'EMERGENCY STOP',
  };
  state.flightState = labels[mode] || mode.toUpperCase();
  $('#flightState').textContent = state.flightState;
  $('#sceneNotice').textContent = `${state.flightState} / CONTROL ACTIVE`;

  if (mode === 'takeoff') {
    state.controls.y = 1;
    state.targetRpms = [7600, 7600, 7600, 7600];
  } else if (mode === 'hover') {
    state.targetRpms = [base, base, base, base];
  } else if (mode === 'forward') {
    state.controls.x = 1;
    state.targetRpms = [base + 200, base + 200, base - 200, base - 200];
  } else if (mode === 'backward') {
    state.controls.x = -1;
    state.targetRpms = [base - 200, base - 200, base + 200, base + 200];
  } else if (mode === 'left') {
    state.controls.z = -1;
    state.targetRpms = [base - 200, base + 200, base - 200, base + 200];
  } else if (mode === 'right') {
    state.controls.z = 1;
    state.targetRpms = [base + 200, base - 200, base + 200, base - 200];
  } else if (mode === 'ascend') {
    state.controls.y = 1;
    state.targetRpms = [6500, 6500, 6500, 6500];
  } else if (mode === 'descend') {
    state.controls.y = -1;
    state.targetRpms = [4500, 4500, 4500, 4500];
  } else if (mode === 'yaw-left') {
    state.controls.yaw = -1;
    state.targetRpms = [base + 300, base - 300, base - 300, base + 300];
  } else if (mode === 'yaw-right') {
    state.controls.yaw = 1;
    state.targetRpms = [base - 300, base + 300, base + 300, base - 300];
  } else if (mode === 'land') {
    state.controls.y = -1;
    state.targetRpms = [4400, 4400, 4400, 4400];
  } else if (mode === 'stop') {
    state.targetRpms = [0, 0, 0, 0];
  } else {
    state.targetRpms = [base, base, base, base];
  }
  showToast(`${state.flightState} command applied`);
}

function applyFlightControl(delta) {
  const stateInfo = physics.getState();
  const speed = Math.hypot(stateInfo.velocity.x, stateInfo.velocity.y, stateInfo.velocity.z);
  const drag = 0.5 * state.airDensity * state.dragCoefficient * state.referenceArea * speed * speed;
  const dragVector = {
    x: -stateInfo.velocity.x * drag,
    y: -stateInfo.velocity.y * drag,
    z: -stateInfo.velocity.z * drag,
  };
  const totalThrust = state.motorRpms.reduce((sum, rpm) => sum + thrustFromRpm(rpm, state.thrustCoefficient), 0);
  const verticalThrust = totalThrust;
  const force = {
    x: dragVector.x + state.controls.x * 4.5,
    y: verticalThrust - state.mass * state.gravity + dragVector.y + state.controls.y * 2.4
      + (state.holdAltitude === null ? 0 : clamp(
        (state.holdAltitude - stateInfo.position.y) * 6 - stateInfo.velocity.y * 4,
        -4,
        4,
      ) * state.mass),
    z: dragVector.z + state.controls.z * 4.5,
  };
  const torque = {
    x: (state.motorRpms[1] + state.motorRpms[3] - state.motorRpms[0] - state.motorRpms[2]) * 0.000000004,
    y: state.controls.yaw * 0.024,
    z: (state.motorRpms[2] + state.motorRpms[3] - state.motorRpms[0] - state.motorRpms[1]) * 0.000000004,
  };
  physics.applyFlightForce(force, torque);
  if (state.mode === 'land' && stateInfo.position.y < 0.42) {
    physics.reset(new (physics.droneBody.position.constructor)(0, 0.45, 0));
    state.mode = 'standby';
    state.controls = { x: 0, y: 0, z: 0, yaw: 0 };
    state.holdAltitude = null;
    state.flightState = 'LANDED';
    state.targetRpms = [0, 0, 0, 0];
    $('#flightState').textContent = state.flightState;
  }
  state.motorRpms = state.motorRpms.map((rpm, index) => rpm + (state.targetRpms[index] - rpm) * Math.min(1, delta * 3.2));
}

function calculateDynamics() {
  const stateInfo = physics.getState();
  const inertia = DEFAULTS.inertia;
  const torque = {
    x: (state.motorRpms[1] + state.motorRpms[3] - state.motorRpms[0] - state.motorRpms[2]) * 0.000000004,
    y: state.controls.yaw * 0.024,
    z: (state.motorRpms[2] + state.motorRpms[3] - state.motorRpms[0] - state.motorRpms[1]) * 0.000000004,
  };
  const angularAcceleration = {
    x: torque.x / inertia.x,
    y: torque.y / inertia.y,
    z: torque.z / inertia.z,
  };
  return { torque, angularAcceleration, stateInfo };
}

function updateTelemetry(dynamics) {
  const { stateInfo, torque, angularAcceleration } = dynamics;
  const speed = Math.hypot(stateInfo.velocity.x, stateInfo.velocity.y, stateInfo.velocity.z);
  const acceleration = {
    x: (stateInfo.velocity.x - state.lastVelocity.x) / Math.max(0.001, state.elapsed - (state.lastSampleTime || 0)),
    y: (stateInfo.velocity.y - state.lastVelocity.y) / Math.max(0.001, state.elapsed - (state.lastSampleTime || 0)),
    z: (stateInfo.velocity.z - state.lastVelocity.z) / Math.max(0.001, state.elapsed - (state.lastSampleTime || 0)),
  };
  const accelerationMagnitude = Math.hypot(acceleration.x, acceleration.y, acceleration.z);
  state.lastVelocity = stateInfo.velocity;
  state.lastSampleTime = state.elapsed;
  state.forces = calculateForces({ ...state, velocity: stateInfo.velocity });

  const q = stateInfo.quaternion;
  const euler = {
    roll: Math.atan2(2 * (q.w * q.x + q.y * q.z), 1 - 2 * (q.x * q.x + q.y * q.y)),
    pitch: Math.asin(clamp(2 * (q.w * q.y - q.z * q.x), -1, 1)),
    yaw: Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z)),
  };
  const degrees = Object.fromEntries(Object.entries(euler).map(([key, value]) => [key, value * 180 / Math.PI]));

  $('#velocityValue').textContent = format(speed);
  $('#altitudeValue').textContent = format(stateInfo.position.y);
  $('#hudAltitude').textContent = format(stateInfo.position.y);
  $('#thrustValue').textContent = format(state.forces.totalThrust);
  $('#accelValue').textContent = format(accelerationMagnitude);
  $('#hudX').textContent = format(stateInfo.position.x);
  $('#hudY').textContent = format(stateInfo.position.y);
  $('#hudZ').textContent = format(stateInfo.position.z);
  $('#rollValue').textContent = `${format(degrees.roll, 1)}°`;
  $('#pitchValue').textContent = `${format(degrees.pitch, 1)}°`;
  $('#yawValue').textContent = `${format(degrees.yaw, 1)}°`;
  $('#rollBar').style.width = `${clamp(50 + degrees.roll * 1.5, 5, 95)}%`;
  $('#pitchBar').style.width = `${clamp(50 + degrees.pitch * 1.5, 5, 95)}%`;
  $('#yawBar').style.width = `${clamp(50 + degrees.yaw * 1.5, 5, 95)}%`;
  $('#simTime').textContent = `${String(Math.floor(state.elapsed / 60)).padStart(2, '0')}:${(state.elapsed % 60).toFixed(1).padStart(4, '0')}`;
  $('#batteryValue').textContent = `${Math.max(0, Math.round(state.battery))}%`;
  $('#batteryBar').style.width = `${state.battery}%`;

  $('#forceThrust').textContent = `${format(state.forces.totalThrust)} N`;
  $('#forceGravity').textContent = `${format(state.forces.weight)} N`;
  $('#forceDrag').textContent = `${format(state.forces.drag)} N`;
  $('#forceNet').textContent = `${format(state.forces.net)} N`;
  $('#forceEquation').textContent = `A net force of ${format(state.forces.net)} N produces ${format(state.forces.acceleration)} m/s² acceleration.`;
  $('#rollTorque').textContent = `${format(torque.x, 4)} N·m`;
  $('#pitchTorque').textContent = `${format(torque.z, 4)} N·m`;
  $('#yawTorque').textContent = `${format(torque.y, 4)} N·m`;
  $('#motorTotalThrust').textContent = `${format(state.forces.totalThrust)} N`;
  $('#motorPower').textContent = `${format(state.motorRpms.reduce((sum, rpm) => sum + rpm * 0.0016, 0), 1)} W`;
  $('#motorResponse').textContent = `${format(state.motorRpms.reduce((sum, rpm, index) => sum + Math.abs(state.targetRpms[index] - rpm), 0) / 36, 1)} %/s`;

  return { speed, accelerationMagnitude, degrees, angularAcceleration };
}

function updateCharts(telemetry) {
  const label = state.elapsed.toFixed(1);
  appendChartData(charts.velocity, label, [telemetry.speed, telemetry.accelerationMagnitude]);
  appendChartData(charts.force, label, [state.forces.totalThrust, state.forces.weight, state.forces.drag, state.forces.net]);
  appendChartData(charts.dynamics, label, [
    physics.getState().angularVelocity.x,
    physics.getState().angularVelocity.y,
    physics.getState().angularVelocity.z,
  ]);
  appendChartData(charts.rpm, label, state.motorRpms);
}

function resetSimulation() {
  physics.clearObstacles();
  physics.reset();
  state.mode = 'standby';
  state.controls = { x: 0, y: 0, z: 0, yaw: 0 };
  state.holdAltitude = null;
  state.flightState = 'STANDBY';
  state.motorRpms = [0, 0, 0, 0];
  state.targetRpms = [0, 0, 0, 0];
  state.damage = 0;
  state.battery = 100;
  state.elapsed = 0;
  state.collisionRun = null;
  $('#flightState').textContent = 'STANDBY';
  $('#sceneNotice').textContent = 'SIMULATION RESET';
  Object.values(charts).forEach(resetChart);
  showToast('Simulation reset');
}

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('toast-show');
  gsap.fromTo(toast, { y: 12, opacity: 0 }, { y: 0, opacity: 1, duration: 0.25, ease: 'power2.out' });
  clearTimeout(showToast.timeout);
  showToast.timeout = setTimeout(() => {
    gsap.to(toast, { y: 12, opacity: 0, duration: 0.2, onComplete: () => toast.classList.remove('toast-show') });
  }, 2200);
}

function setupNavigation() {
  const titles = {
    overview: 'Flight Simulation <em>/ Live Environment</em>',
    forces: 'Force Analysis <em>/ Real-Time Balance</em>',
    dynamics: 'Drone Dynamics <em>/ Rotational Model</em>',
    collision: 'Collision Testing <em>/ Impact Laboratory</em>',
    motors: 'Motor Analysis <em>/ BLDC Performance</em>',
    calculator: 'Engineering Calculator <em>/ Unit-Aware Models</em>',
    reports: 'Simulation Reports <em>/ Engineering Export</em>',
  };
  $$('.nav-item').forEach((button) => {
    button.addEventListener('click', () => {
      $$('.nav-item').forEach((item) => item.classList.remove('active'));
      $$('.page-section').forEach((section) => section.classList.remove('active'));
      button.classList.add('active');
      document.getElementById(button.dataset.section).classList.add('active');
      $('#pageTitle').innerHTML = titles[button.dataset.section];
      if (button.dataset.section === 'reports') refreshReport();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });
}

function setupFlightControls() {
  $$('[data-action]').forEach((button) => {
    button.addEventListener('click', () => setFlightMode(button.dataset.action));
  });
  $('#cameraOrbit').addEventListener('click', () => {
    flightScene.setCameraMode(false);
    $('#cameraOrbit').classList.add('active');
    $('#cameraFollow').classList.remove('active');
  });
  $('#cameraFollow').addEventListener('click', () => {
    flightScene.setCameraMode(true);
    $('#cameraFollow').classList.add('active');
    $('#cameraOrbit').classList.remove('active');
  });
  $('#toggleVectors').addEventListener('click', () => {
    const active = $('#toggleVectors').classList.toggle('active');
    flightScene.setForceVectorsVisible(active);
  });
  $('#resetAll').addEventListener('click', resetSimulation);
  $('#balanceMotors').addEventListener('click', () => {
    state.targetRpms = [5200, 5200, 5200, 5200];
    showToast('Motor mixer balanced');
  });
  $('#reportTop').addEventListener('click', () => {
    $('.nav-item[data-section="reports"]').click();
  });
}

function setupCollision() {
  collisionScene.setObstacle('concrete', state.collision.angle);
  $('#runCollision').addEventListener('click', runCollision);
  $('#slowMotion').addEventListener('click', () => {
    const active = $('#slowMotion').classList.toggle('active');
    state.collisionSlowMotion = active;
    $('#slowMotion').textContent = `SLOW-MOTION: ${active ? 'ON' : 'OFF'}`;
  });
}

function runCollision() {
  if (state.collisionRun) return;
  const mass = state.mass;
  const velocity = state.collision.preVelocity || 5;
  const duration = state.collision.duration;
  const restitution = state.collision.restitution;
  const material = state.collision.material;
  const angle = state.collision.angle;
  const analysis = collisionAnalysis(mass, velocity, restitution, duration);
  state.collision = {
    ...state.collision,
    status: 'IN PROGRESS',
    preVelocity: velocity,
    postVelocity: analysis.postVelocity,
    impulse: analysis.impulse,
    averageForce: analysis.averageForce,
    kineticEnergy: analysis.kineticEnergy,
    energyAbsorbed: analysis.energyAbsorbed,
    reboundVelocity: analysis.reboundVelocity,
    duration,
    angle,
    restitution,
    severity: analysis.averageForce < 220 ? 'LOW' : analysis.averageForce < 620 ? 'MODERATE' : 'HIGH',
  };
  state.damage = state.collision.severity === 'HIGH' ? 0.9 : state.collision.severity === 'MODERATE' ? 0.55 : 0.22;
  state.mode = 'collision';
  state.controls = { x: 0, y: 0, z: 0, yaw: 0 };
  state.holdAltitude = null;
  state.flightState = 'COLLISION TEST';
  state.targetRpms = [0, 0, 0, 0];
  physics.clearObstacles();
  physics.setMass(mass);
  const radians = angle * Math.PI / 180;
  const obstaclePosition = new (physics.droneBody.position.constructor)(
    material === 'ground' ? 0 : 3.2 * Math.cos(radians),
    material === 'ground' ? 0.08 : 1.35,
    material === 'ground' ? 0 : 3.2 * Math.sin(radians),
  );
  const obstacleBody = physics.addObstacle(material, obstaclePosition, {
    x: material === 'ground' ? 7 : 0.22,
    y: material === 'ground' ? 0.08 : 1.35,
    z: material === 'ground' ? 7 : 1.6,
  });
  if (material !== 'ground') obstacleBody.quaternion.setFromEuler(0, radians, 0);
  physics.reset(new (physics.droneBody.position.constructor)(
    -3.2 * Math.cos(radians),
    material === 'ground' ? 0.55 : 1.35,
    -3.2 * Math.sin(radians),
  ));
  physics.droneBody.velocity.set(velocity * Math.cos(radians), 0, velocity * Math.sin(radians));
  state.collisionRun = {
    startTime: performance.now(),
    duration: state.collisionSlowMotion ? 4.2 : 2.1,
    impactOccurred: false,
    initialVelocity: velocity,
  };
  resetChart(charts.collision);
  $('#collisionStatus').textContent = 'IMPACT IN PROGRESS';
  $('#runCollision').disabled = true;
  updateCollisionReadout();
  showToast('Collision test started');
}

function updateCollisionTest(now) {
  if (!state.collisionRun) return;
  const run = state.collisionRun;
  const elapsed = (now - run.startTime) / 1000;
  const physical = physics.getState();
  const speed = Math.hypot(physical.velocity.x, physical.velocity.y, physical.velocity.z);
  if (!run.impactOccurred && physical.position.x > 2.35) {
    run.impactOccurred = true;
    const impactForce = Math.abs(state.collision.averageForce);
    const peakEstimate = impactForce * 1.55;
    appendChartData(charts.collision, elapsed.toFixed(2), [peakEstimate, state.collision.kineticEnergy]);
    $('#collisionStatus').textContent = 'CONTACT / DAMAGE MODEL ACTIVE';
  } else {
    appendChartData(charts.collision, elapsed.toFixed(2), [0, 0.5 * state.mass * speed * speed]);
  }
  collisionScene.update(physical.position, physical.quaternion, state.motorRpms, state.damage);
  if (elapsed > run.duration) {
    state.collision.status = 'COMPLETE';
    state.collision.postVelocity = physical.velocity.x;
    state.collisionRun = null;
    $('#collisionStatus').textContent = 'TEST COMPLETE';
    $('#runCollision').disabled = false;
    updateCollisionReadout();
    showToast('Collision test complete');
  }
}

function updateCollisionReadout() {
  const collision = state.collision;
  $('#preVelocity').textContent = format(collision.preVelocity);
  $('#postVelocity').textContent = format(collision.postVelocity);
  $('#impulseValue').textContent = format(collision.impulse);
  $('#impactForce').textContent = format(collision.averageForce);
  $('#kineticEnergy').textContent = format(collision.kineticEnergy);
  $('#energyAbsorbed').textContent = format(collision.energyAbsorbed);
  $('#reboundVelocity').textContent = format(collision.reboundVelocity);
  $('#contactTime').textContent = format(collision.duration, 3);
  const badge = $('#severityBadge');
  badge.textContent = `${collision.severity} IMPACT`;
  badge.className = `severity ${collision.severity.toLowerCase()}`;
}

function refreshReport() {
  const chartImages = {
    velocity: charts.velocity?.toBase64Image(),
    force: charts.force?.toBase64Image(),
    collision: charts.collision?.toBase64Image(),
  };
  buildReport({
    ...state,
    position: physics.getState().position,
    speed: state.forces.speed,
    collision: state.collision,
    chartImages,
  });
}

function setupReports() {
  $('#refreshReport').addEventListener('click', () => {
    refreshReport();
    showToast('Report refreshed');
  });
  $('#downloadPdf').addEventListener('click', () => {
    refreshReport();
    downloadPdf();
  });
}

let lastFrame = performance.now();
let chartTimer = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const delta = Math.min(0.033, (now - lastFrame) / 1000);
  lastFrame = now;
  state.elapsed += delta;
  if (state.collisionRun) {
    physics.step(delta);
    updateCollisionTest(now);
  } else {
    applyFlightControl(delta);
    physics.step(delta);
  }
  const dynamics = calculateDynamics();
  const telemetry = updateTelemetry(dynamics);
  flightScene.update(physics.getState(), state.motorRpms, state.forces, state.damage);
  chartTimer += delta;
  if (chartTimer > 0.12) {
    updateCharts(telemetry);
    chartTimer = 0;
  }
  if (state.mode !== 'collision') {
    state.battery = Math.max(0, state.battery - delta * 0.016);
  }
}

function init() {
  makeInputs('forceInputs', forceInputConfig, state);
  makeInputs('collisionInputs', collisionInputConfig, {
    mass: state.mass,
    velocity: state.collision.preVelocity || 5,
    angle: 0,
    material: state.collision.material,
    restitution: state.collision.restitution,
    duration: state.collision.duration,
  });
  createMotorControls();
  initCalculator();
  setupNavigation();
  setupFlightControls();
  setupCollision();
  setupReports();
  refreshReport();
  setInterval(() => {
    $('#sidebarClock').textContent = `SYSTEM ${new Date().toLocaleTimeString([], { hour12: false })}`;
  }, 1000);
  requestAnimationFrame(animate);
}

init();
