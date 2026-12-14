function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

export function buildReport(state) {
  const now = new Date();
  const reportId = `ADL-${now.getTime().toString().slice(-6)}`;
  const rows = (entries) => entries.map(([label, value]) => `<tr><td>${escapeHtml(label)}</td><td>${escapeHtml(value)}</td></tr>`).join('');
  const content = `
    <h3>1. Drone Specifications</h3><table>${rows([
      ['Configuration', 'Quadcopter / X-frame'],
      ['Mass', `${state.mass.toFixed(3)} kg`],
      ['Gravity', `${state.gravity.toFixed(2)} m/s²`],
      ['Air density', `${state.airDensity.toFixed(3)} kg/m³`],
      ['Reference area', `${state.referenceArea.toFixed(3)} m²`],
      ['Drag coefficient', state.dragCoefficient.toFixed(3)],
    ])}</table>
    <h3>2. Flight &amp; Force Analysis</h3><table>${rows([
      ['Flight state', state.flightState],
      ['Altitude', `${state.position.y.toFixed(3)} m`],
      ['Velocity magnitude', `${state.speed.toFixed(3)} m/s`],
      ['Total thrust', `${state.forces.totalThrust.toFixed(3)} N`],
      ['Weight', `${state.forces.weight.toFixed(3)} N`],
      ['Aerodynamic drag', `${state.forces.drag.toFixed(3)} N`],
      ['Net force', `${state.forces.net.toFixed(3)} N`],
      ['Calculated acceleration', `${state.forces.acceleration.toFixed(3)} m/s²`],
    ])}</table>
    <h3>3. Collision Analysis</h3><table>${rows([
      ['Test status', state.collision.status],
      ['Surface', state.collision.material],
      ['Impact speed', `${state.collision.preVelocity.toFixed(3)} m/s`],
      ['Post-impact velocity', `${state.collision.postVelocity.toFixed(3)} m/s`],
      ['Momentum change', `${state.collision.impulse.toFixed(3)} kg·m/s`],
      ['Average impact force', `${state.collision.averageForce.toFixed(3)} N`],
      ['Contact duration', `${state.collision.duration.toFixed(4)} s`],
      ['Kinetic energy', `${state.collision.kineticEnergy.toFixed(3)} J`],
      ['Energy absorbed', `${state.collision.energyAbsorbed.toFixed(3)} J`],
      ['Severity', state.collision.severity],
    ])}</table>
    <h3>4. Assumptions &amp; Limitations</h3>
    <p>Thrust follows T = kT × RPM²; drag follows the quadratic aerodynamic model; collision force is an average derived from momentum change over configured contact duration. The displayed damage is illustrative and not a structural failure prediction. No certification claim is made.</p>
    <h3>5. Telemetry Graphs</h3>
    ${state.chartImages?.velocity ? `<img alt="Velocity and acceleration graph" src="${state.chartImages.velocity}" />` : ''}
    ${state.chartImages?.force ? `<img alt="Force history graph" src="${state.chartImages.force}" />` : ''}
    ${state.chartImages?.collision ? `<img alt="Collision graph" src="${state.chartImages.collision}" />` : ''}
  `;
  document.getElementById('reportId').textContent = reportId;
  document.getElementById('reportDate').textContent = now.toLocaleString();
  document.getElementById('reportContent').innerHTML = content;
  return { reportId, content, now };
}

export function downloadPdf() {
  const originalTitle = document.title;
  document.title = `AeroDyn-${document.getElementById('reportId').textContent}`;
  window.print();
  document.title = originalTitle;
}
