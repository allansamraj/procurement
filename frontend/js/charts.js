/**
 * ProcureMind AI — Chart Factory
 * Chart.js wrapper with consistent dark-theme configs
 */

const ChartFactory = (() => {
  const COLORS = {
    primary:  'hsl(220,90%,56%)',
    secondary:'hsl(262,83%,58%)',
    accent:   'hsl(175,84%,45%)',
    warning:  'hsl(38,92%,55%)',
    danger:   'hsl(350,80%,60%)',
    success:  'hsl(152,68%,46%)',
    palette: [
      'hsl(220,90%,56%)',
      'hsl(262,83%,58%)',
      'hsl(175,84%,45%)',
      'hsl(38,92%,55%)',
      'hsl(350,80%,60%)',
      'hsl(152,68%,46%)',
      'hsl(310,70%,58%)',
      'hsl(190,80%,50%)',
    ],
  };

  const BASE_DEFAULTS = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 800, easing: 'easeOutQuart' },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: 'hsl(232,16%,16%)',
        borderColor: 'rgba(255,255,255,0.08)',
        borderWidth: 1,
        titleColor: 'hsl(220,20%,96%)',
        bodyColor: 'hsl(220,12%,65%)',
        padding: 12,
        cornerRadius: 8,
        displayColors: true,
        boxPadding: 4,
      },
    },
    scales: {
      x: {
        grid: { color: 'rgba(255,255,255,0.05)', drawBorder: false },
        ticks: { color: 'hsl(220,10%,45%)', font: { size: 11, family: 'Inter' } },
        border: { display: false },
      },
      y: {
        grid: { color: 'rgba(255,255,255,0.05)', drawBorder: false },
        ticks: { color: 'hsl(220,10%,45%)', font: { size: 11, family: 'Inter' } },
        border: { display: false },
      },
    },
  };

  function mkGradient(ctx, colorTop, colorBot) {
    const g = ctx.createLinearGradient(0, 0, 0, ctx.canvas.height);
    g.addColorStop(0, colorTop);
    g.addColorStop(1, colorBot);
    return g;
  }

  const charts = {};

  function destroy(id) {
    if (charts[id]) { charts[id].destroy(); delete charts[id]; }
  }

  function bar(id, labels, datasets, opts = {}) {
    destroy(id);
    const canvas = document.getElementById(id);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    charts[id] = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: datasets.map((ds, i) => ({
          backgroundColor: ds.color || COLORS.palette[i % COLORS.palette.length],
          borderRadius: 6,
          borderSkipped: false,
          ...ds,
        })),
      },
      options: { ...BASE_DEFAULTS, ...opts, plugins: { ...BASE_DEFAULTS.plugins, ...(opts.plugins || {}) } },
    });
    return charts[id];
  }

  function line(id, labels, datasets, opts = {}) {
    destroy(id);
    const canvas = document.getElementById(id);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    charts[id] = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: datasets.map((ds, i) => {
          const color = ds.color || COLORS.palette[i % COLORS.palette.length];
          const grad = mkGradient(ctx, color.replace(')', ',0.25)').replace('hsl', 'hsla'), 'transparent');
          return {
            borderColor: color,
            backgroundColor: grad,
            fill: ds.fill !== undefined ? ds.fill : true,
            tension: 0.4,
            pointRadius: 4,
            pointBackgroundColor: color,
            pointBorderColor: 'hsl(228,20%,10%)',
            pointBorderWidth: 2,
            pointHoverRadius: 6,
            ...ds,
          };
        }),
      },
      options: { ...BASE_DEFAULTS, ...opts, plugins: { ...BASE_DEFAULTS.plugins, ...(opts.plugins || {}) } },
    });
    return charts[id];
  }

  function doughnut(id, labels, data, colors, opts = {}) {
    destroy(id);
    const canvas = document.getElementById(id);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    charts[id] = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [{ data, backgroundColor: colors || COLORS.palette, borderWidth: 2, borderColor: 'hsl(228,20%,10%)', hoverOffset: 8 }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '72%',
        animation: { duration: 800, easing: 'easeOutQuart' },
        plugins: {
          legend: { display: false },
          tooltip: BASE_DEFAULTS.plugins.tooltip,
        },
        ...opts,
      },
    });
    return charts[id];
  }

  function radar(id, labels, datasets, opts = {}) {
    destroy(id);
    const canvas = document.getElementById(id);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    charts[id] = new Chart(ctx, {
      type: 'radar',
      data: {
        labels,
        datasets: datasets.map((ds, i) => {
          const color = ds.color || COLORS.palette[i];
          return {
            borderColor: color,
            backgroundColor: color.replace(')', ',0.12)').replace('hsl', 'hsla'),
            pointBackgroundColor: color,
            pointRadius: 4,
            ...ds,
          };
        }),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 800 },
        plugins: { legend: { display: false }, tooltip: BASE_DEFAULTS.plugins.tooltip },
        scales: {
          r: {
            grid: { color: 'rgba(255,255,255,0.06)' },
            angleLines: { color: 'rgba(255,255,255,0.06)' },
            ticks: { color: 'hsl(220,10%,45%)', font: { size: 10 }, backdropColor: 'transparent' },
            pointLabels: { color: 'hsl(220,12%,65%)', font: { size: 11 } },
          },
        },
        ...opts,
      },
    });
    return charts[id];
  }

  function horizontalBar(id, labels, data, opts = {}) {
    destroy(id);
    const canvas = document.getElementById(id);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    charts[id] = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          data,
          backgroundColor: COLORS.palette.slice(0, labels.length),
          borderRadius: 5,
          borderSkipped: false,
        }],
      },
      options: {
        indexAxis: 'y',
        ...BASE_DEFAULTS,
        ...opts,
        plugins: { ...BASE_DEFAULTS.plugins, ...(opts.plugins || {}) },
      },
    });
    return charts[id];
  }

  return { bar, line, doughnut, radar, horizontalBar, COLORS, destroy, charts };
})();

window.ChartFactory = ChartFactory;
