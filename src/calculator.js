const calculators = {
  thrust: {
    title: 'Thrust',
    formula: 'T = kT × RPM²',
    unit: 'N',
    inputs: [
      ['kT', 'Thrust coefficient', 0.000000016],
      ['RPM', 'Motor RPM', 5200],
    ],
    calculate: ([kT, rpm]) => kT * rpm * rpm,
  },
  weight: {
    title: 'Weight',
    formula: 'W = m × g',
    unit: 'N',
    inputs: [['m', 'Mass (kg)', 1.45], ['g', 'Gravity (m/s²)', 9.81]],
    calculate: ([m, g]) => m * g,
  },
  drag: {
    title: 'Drag',
    formula: 'Fd = ½ × ρ × Cd × A × v²',
    unit: 'N',
    inputs: [['ρ', 'Air density (kg/m³)', 1.225], ['Cd', 'Drag coefficient', 0.72], ['A', 'Reference area (m²)', 0.09], ['v', 'Velocity (m/s)', 4]],
    calculate: ([rho, cd, area, speed]) => 0.5 * rho * cd * area * speed * speed,
  },
  acceleration: {
    title: 'Acceleration',
    formula: 'a = Fnet / m',
    unit: 'm/s²',
    inputs: [['Fnet', 'Net force (N)', 2], ['m', 'Mass (kg)', 1.45]],
    calculate: ([force, mass]) => force / mass,
  },
  momentum: {
    title: 'Momentum',
    formula: 'p = m × v',
    unit: 'kg·m/s',
    inputs: [['m', 'Mass (kg)', 1.45], ['v', 'Velocity (m/s)', 10]],
    calculate: ([mass, velocity]) => mass * velocity,
  },
  impulse: {
    title: 'Impulse',
    formula: 'J = m × (v₂ − v₁)',
    unit: 'N·s',
    inputs: [['m', 'Mass (kg)', 1.45], ['v₁', 'Initial velocity (m/s)', 10], ['v₂', 'Final velocity (m/s)', -2]],
    calculate: ([mass, v1, v2]) => mass * (v2 - v1),
  },
  collisionForce: {
    title: 'Average collision force',
    formula: 'Favg = Δp / Δt',
    unit: 'N',
    inputs: [['Δp', 'Momentum change (kg·m/s)', -17.4], ['Δt', 'Contact duration (s)', 0.08]],
    calculate: ([deltaP, duration]) => deltaP / duration,
  },
  kineticEnergy: {
    title: 'Kinetic energy',
    formula: 'KE = ½ × m × v²',
    unit: 'J',
    inputs: [['m', 'Mass (kg)', 1.45], ['v', 'Velocity (m/s)', 10]],
    calculate: ([mass, velocity]) => 0.5 * mass * velocity * velocity,
  },
  torque: {
    title: 'Torque',
    formula: 'τ = I × α',
    unit: 'N·m',
    inputs: [['I', 'Moment of inertia (kg·m²)', 0.018], ['α', 'Angular acceleration (rad/s²)', 2]],
    calculate: ([inertia, alpha]) => inertia * alpha,
  },
  angularAcceleration: {
    title: 'Angular acceleration',
    formula: 'α = τ / I',
    unit: 'rad/s²',
    inputs: [['τ', 'Torque (N·m)', 0.036], ['I', 'Moment of inertia (kg·m²)', 0.018]],
    calculate: ([torque, inertia]) => torque / inertia,
  },
};

export function initCalculator() {
  const typeSelect = document.getElementById('calcType');
  const inputRoot = document.getElementById('calcInputs');
  const formula = document.getElementById('calcFormula');
  const substitution = document.getElementById('calcSubstitution');
  const answer = document.getElementById('calcAnswer');
  const unit = document.getElementById('calcUnit');

  function renderInputs() {
    const calculator = calculators[typeSelect.value];
    formula.textContent = calculator.formula;
    unit.textContent = calculator.unit;
    substitution.textContent = 'Enter values and calculate.';
    answer.textContent = '—';
    inputRoot.innerHTML = calculator.inputs.map(([symbol, label, value]) => `
      <label>${label}<input type="number" step="any" data-symbol="${symbol}" value="${value}" /></label>
    `).join('');
  }

  function calculate() {
    const calculator = calculators[typeSelect.value];
    const values = [...inputRoot.querySelectorAll('input')].map((input) => Number(input.value));
    if (values.some((value) => !Number.isFinite(value))) {
      substitution.textContent = 'All inputs must be finite numbers.';
      answer.textContent = 'INVALID';
      return;
    }
    if (typeSelect.value === 'collisionForce' && values[1] <= 0) {
      substitution.textContent = 'Contact duration must be greater than zero.';
      answer.textContent = 'INVALID';
      return;
    }
    const result = calculator.calculate(values);
    const substitutions = calculator.inputs.map(([symbol], index) => `${symbol} = ${values[index]}`).join(', ');
    substitution.textContent = `${calculator.formula} | ${substitutions}`;
    answer.textContent = Number.isFinite(result) ? result.toFixed(4) : 'UNDEFINED';
  }

  typeSelect.addEventListener('change', renderInputs);
  document.getElementById('calculate').addEventListener('click', calculate);
  renderInputs();
}
