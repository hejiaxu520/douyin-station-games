import { defineConfig } from 'vite';

const appTitles: Record<string, string> = {
  bubble: '怨气气泡膜 · 解压诊疗所',
  slice: '一刀切准 · 强迫症甜品师',
  pool: '一杆解压局 · 迷你台球馆',
  portal: '抖音小站作品集 · 预览台',
};

export default defineConfig(({ mode }) => {
  const target =
    process.env.VITE_APP ||
    (mode === 'bubble' || mode === 'slice' || mode === 'pool' ? mode : 'portal');
  const outDir = target === 'portal' ? 'dist' : `dist-${target}`;
  const title = appTitles[target] ?? appTitles.portal;

  return {
    base: './',
    define: {
      __STATION_APP__: JSON.stringify(target),
    },
    build: {
      outDir,
      emptyOutDir: true,
      target: 'es2020',
      assetsInlineLimit: 100000,
    },
    plugins: [
      {
        name: 'inject-station-title',
        transformIndexHtml(html) {
          return html.replace(/<title>.*?<\/title>/, `<title>${title}</title>`);
        },
      },
    ],
    server: {
      host: true,
      port: 5173,
    },
  };
});
