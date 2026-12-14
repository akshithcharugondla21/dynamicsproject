# AeroDyn Lab

An interactive, educational drone dynamics and collision physics simulator built with Three.js, Cannon-es, Chart.js, GSAP, and Vite.

## Features

- Real-time quadcopter rigid-body flight with thrust, gravity, drag, torque, and angular dynamics
- A 3D flight-test range with textured runway, launch pad, hangars, beacon lights, and perimeter forest
- Four motor/ESC/propeller controls with live thrust and RPM telemetry
- Collision testing against concrete, wood, metal, ground, and a stationary drone
- Analytical force, momentum, energy, torque, and impulse calculations
- Live Chart.js telemetry and collision graphs
- Printable/PDF engineering report using the browser print dialog
- Responsive aerospace engineering dashboard

## Run locally

1. Install Node.js 18 or newer.
2. From this folder, run:

   ```bash
   npm install
   npm run dev
   ```

3. Open the local URL printed by Vite (normally `http://localhost:5173`).

For a production build:

```bash
npm run build
npm run preview
```

## Controls

- Use the left navigation to open each engineering module.
- Flight commands apply thrust and mixer commands to the Cannon-es rigid body.
- Individual motor sliders adjust motor RPM; the mixer can be rebalanced.
- Collision tests use the selected velocity, surface, restitution, and contact duration.
- The calculator operates independently from the live simulation.
- Reports can be refreshed and downloaded through the browser print/save-to-PDF dialog.

## Units and model assumptions

All calculations use SI units. Thrust uses `T = kT * RPM²`, drag uses `0.5 * rho * Cd * A * v²`, and rotational torque uses `tau = I * alpha`. The collision force is an average force calculated from momentum change over contact duration; it is not a peak force. Damage is illustrative and does not represent certified structural failure analysis.

## Project structure

- `index.html` - dashboard layout and module views
- `src/styles.css` - responsive aerospace interface
- `src/main.js` - application controller and simulation loop
- `src/physics.js` - Cannon-es world and analytical calculations
- `src/drone.js` - procedural quadcopter model
- `src/scene.js` - Three.js flight and collision scenes
- `src/charts.js` - Chart.js telemetry configuration
- `src/calculator.js` - independent engineering calculator
- `src/report.js` - report generation and print/PDF export

## Safety and validity

This project is an educational simulator. It is not a certified flight dynamics, collision, or structural engineering tool. Real aerodynamic coefficients, motor behavior, deformation, and impact loads require validated experimental or higher-fidelity models.
