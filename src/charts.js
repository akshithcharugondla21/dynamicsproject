import Chart from 'chart.js/auto';

Chart.defaults.color = '#647e8e';
Chart.defaults.borderColor = '#1a3040';
Chart.defaults.font.family = '"IBM Plex Mono", monospace';
Chart.defaults.font.size = 9;

const baseOptions = {
  responsive: true,
  maintainAspectRatio: false,
  animation: false,
  interaction: { intersect: false, mode: 'index' },
  plugins: {
    legend: { display: false },
    tooltip: { backgroundColor: '#091720', borderColor: '#2d4b5d', borderWidth: 1 },
  },
  scales: {
    x: { grid: { color: '#142936' }, ticks: { maxTicksLimit: 6 } },
    y: { grid: { color: '#142936' }, ticks: { maxTicksLimit: 5 } },
  },
};

function makeChart(id, datasets, options = {}) {
  const canvas = document.getElementById(id);
  if (!canvas) return null;
  return new Chart(canvas, {
    type: 'line',
    data: {
      labels: [],
      datasets: datasets.map((dataset) => ({
        borderWidth: 1.6,
        pointRadius: 0,
        tension: 0.28,
        fill: false,
        ...dataset,
      })),
    },
    options: { ...baseOptions, ...options },
  });
}

export function createCharts() {
  const charts = {
    velocity: makeChart('velocityChart', [
      { label: 'Velocity', data: [], borderColor: '#34d7e6' },
      { label: 'Acceleration', data: [], borderColor: '#ffc857' },
    ]),
    force: makeChart('forceChart', [
      { label: 'Thrust', data: [], borderColor: '#57e39a' },
      { label: 'Gravity', data: [], borderColor: '#ff667a' },
      { label: 'Drag', data: [], borderColor: '#5a9cff' },
      { label: 'Net', data: [], borderColor: '#ffc857' },
    ]),
    dynamics: makeChart('dynamicsChart', [
      { label: 'Roll ω', data: [], borderColor: '#ff667a' },
      { label: 'Pitch ω', data: [], borderColor: '#57e39a' },
      { label: 'Yaw ω', data: [], borderColor: '#5a9cff' },
    ]),
    collision: makeChart('collisionChart', [
      { label: 'Impact force', data: [], borderColor: '#ff667a', yAxisID: 'y' },
      { label: 'Kinetic energy', data: [], borderColor: '#34d7e6', yAxisID: 'y1' },
    ], {
      scales: {
        x: baseOptions.scales.x,
        y: { ...baseOptions.scales.y, title: { display: true, text: 'Force (N)' } },
        y1: { ...baseOptions.scales.y, position: 'right', title: { display: true, text: 'Energy (J)' }, grid: { drawOnChartArea: false } },
      },
    }),
    rpm: makeChart('rpmChart', [0, 1, 2, 3].map((index) => ({
      label: `Motor ${index + 1}`,
      data: [],
      borderColor: ['#34d7e6', '#57e39a', '#ffc857', '#5a9cff'][index],
    }))),
  };

  for (const chart of Object.values(charts)) {
    if (chart) chart._maxPoints = 140;
  }
  return charts;
}

export function appendChartData(chart, label, values) {
  if (!chart) return;
  chart.data.labels.push(label);
  chart.data.datasets.forEach((dataset, index) => {
    dataset.data.push(values[index]);
  });
  if (chart.data.labels.length > chart._maxPoints) {
    chart.data.labels.shift();
    chart.data.datasets.forEach((dataset) => dataset.data.shift());
  }
  chart.update('none');
}

export function resetChart(chart) {
  if (!chart) return;
  chart.data.labels = [];
  chart.data.datasets.forEach((dataset) => { dataset.data = []; });
  chart.update();
}
